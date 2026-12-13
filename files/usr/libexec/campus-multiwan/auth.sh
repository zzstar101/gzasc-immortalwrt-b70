#!/bin/sh
# Campus Multi-WAN Ruijie ePortal Auth & Keepalive Engine (Zero-bloat POSIX sh)
# Usage: auth.sh <check|login|logout|probe|keepalive> [iface]

# Note: avoid set -u because OpenWrt /lib/functions.sh references unset vars like IPKG_INSTROOT

BASE_DIR="/usr/libexec/campus-multiwan"
STATE_DIR="/tmp/campus-multiwan"
LOG_FILE="$STATE_DIR/campus.log"
MAX_LOG_LINES=200

mkdir -p "$STATE_DIR"

log() {
	local msg="$(date '+%m-%d %H:%M:%S') $*"
	logger -t campus-multiwan "$*"
	printf '%s\n' "$msg" >> "$LOG_FILE"
	if [ -f "$LOG_FILE" ]; then
		local lines=$(wc -l < "$LOG_FILE" 2>/dev/null || echo 0)
		if [ "$lines" -gt "$MAX_LOG_LINES" ]; then
			tail -n 120 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
		fi
	fi
}

# RFC3986 encodeURIComponent (UTF-8 / ASCII safe, BusyBox awk)
urlencode() {
	printf '%s' "$1" | awk '
	BEGIN {
		for (i = 0; i < 256; i++) ord[sprintf("%c", i)] = i
	}
	{
		s = (NR > 1 ? "\n" : "") $0
		for (i = 1; i <= length(s); i++) {
			c = substr(s, i, 1)
			if (c ~ /[A-Za-z0-9_.!~*\x27()-]/) {
				printf "%s", c
			} else {
				printf "%%%02X", ord[c]
			}
		}
	}'
}

dbl_urlencode() {
	urlencode "$(urlencode "$1")"
}

# Run curl strictly bound to a specific logical OpenWrt interface
iface_curl() {
	local iface="$1"
	shift
	local src_ip
	src_ip=$(ifstatus "$iface" 2>/dev/null | jsonfilter -e '@["ipv4-address"][0].address' 2>/dev/null)
	[ -n "$src_ip" ] || return 1

	# If mwan3 is installed and interface is tracked, mwan3 use forces SO_BINDTODEVICE + src_ip + bypass mark
	if [ -x /usr/sbin/mwan3 ] && [ -f /lib/mwan3/libwrap_mwan3_sockopt.so.1.0 ]; then
		local dev
		dev=$(ifstatus "$iface" 2>/dev/null | jsonfilter -e '@.l3_device' 2>/dev/null)
		if [ -n "$dev" ]; then
			FAMILY=ipv4 DEVICE="$dev" SRCIP="$src_ip" FWMARK=0x3F00 \
				LD_PRELOAD=/lib/mwan3/libwrap_mwan3_sockopt.so.1.0 \
				curl --interface "$src_ip" "$@"
			return $?
		fi
	fi

	curl --interface "$src_ip" "$@"
}

# Pre-resolve a hostname via local dnsmasq so LD_PRELOAD SO_BINDTODEVICE never blocks loopback DNS
resolve_host() {
	local host="$1"
	nslookup "$host" 127.0.0.1 2>/dev/null | awk '/^Address/ { ip=$NF; if (ip ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && ip != "127.0.0.1") { print ip; exit } }'
}

# Atomic lock per interface
acquire_lock() {
	local iface="$1"
	local lock="$STATE_DIR/.lock.$iface"
	local i=0
	while ! mkdir "$lock" 2>/dev/null; do
		i=$((i + 1))
		[ "$i" -ge 15 ] && return 1
		sleep 1
	done
	return 0
}

release_lock() {
	rmdir "$STATE_DIR/.lock.$1" 2>/dev/null || true
}

# Save state file cleanly in /tmp (RAM only, zero flash wear)
save_state() {
	local iface="$1"
	local status="$2"
	local msg="$3"
	local exit_ip="${4:-}"
	local isp="${5:-}"
	local user_idx="${6:-}"
	local f="$STATE_DIR/$iface.state"

	# Preserve previous exit_ip / isp / user_idx when caller passes '-'
	local prev_ip="" prev_isp="" prev_idx=""
	if [ -f "$f" ]; then
		prev_ip=$(sed -n 's/^EXIT_IP=//p' "$f" | head -n 1)
		prev_isp=$(sed -n 's/^ISP=//p' "$f" | head -n 1)
		prev_idx=$(sed -n 's/^USER_INDEX=//p' "$f" | head -n 1)
	fi
	[ "$exit_ip" = "-" ] && exit_ip="$prev_ip"
	[ "$isp" = "-" ] && isp="$prev_isp"
	[ "$user_idx" = "-" ] && user_idx="$prev_idx"

	{
		printf 'STATUS=%s\n' "$status"
		printf 'MSG=%s\n' "$(printf '%s' "$msg" | tr '\r\n' '  ')"
		printf 'EXIT_IP=%s\n' "$exit_ip"
		printf 'ISP=%s\n' "$isp"
		printf 'USER_INDEX=%s\n' "$user_idx"
		printf 'UPDATED=%s\n' "$(date +%s)"
	} > "$f.tmp" && mv "$f.tmp" "$f"
}

check_online() {
	local iface="$1"
	local check_url
	check_url=$(uci -q get campus_multiwan.main.check_url || echo "http://connect.rom.miui.com/generate_204")
	local host="${check_url#http://}"
	host="${host%%/*}"
	local ip=""
	ip=$(resolve_host "$host")

	local code=""
	if [ -n "$ip" ]; then
		code=$(iface_curl "$iface" -s -o /dev/null -m 4 --resolve "${host}:80:${ip}" -w '%{http_code}' "$check_url" 2>/dev/null || echo "000")
	else
		code=$(iface_curl "$iface" -s -o /dev/null -m 4 -w '%{http_code}' "$check_url" 2>/dev/null || echo "000")
	fi

	[ "$code" = "204" ] && return 0
	return 1
}

probe_exit_ip() {
	local iface="$1"
	local ip_host="myip.ipip.net"
	local dns_ip
	dns_ip=$(resolve_host "$ip_host")
	local raw=""
	if [ -n "$dns_ip" ]; then
		raw=$(iface_curl "$iface" -s -m 4 --resolve "${ip_host}:80:${dns_ip}" "http://${ip_host}" 2>/dev/null || true)
	else
		raw=$(iface_curl "$iface" -s -m 4 "http://${ip_host}" 2>/dev/null || true)
	fi

	local pub_ip="" isp=""
	pub_ip=$(printf '%s' "$raw" | grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}' | head -n 1 || true)
	if [ -n "$pub_ip" ]; then
		isp=$(printf '%s' "$raw" | sed -n 's/.*来自于：[[:space:]]*//p' | tr -d '\r\n' | sed 's/[[:space:]]\+/ /g')
		save_state "$iface" "online" "已联网" "$pub_ip" "$isp" "-"
		return 0
	fi
	return 1
}

do_login() {
	local iface="$1"
	local force="${2:-0}"

	local up
	up=$(ifstatus "$iface" 2>/dev/null | jsonfilter -e '@.up' 2>/dev/null || echo "false")
	if [ "$up" != "true" ]; then
		save_state "$iface" "down" "接口未就绪" "" "" "-"
		return 1
	fi

	acquire_lock "$iface" || return 0
	trap 'release_lock "$iface"' EXIT

	if [ "$force" != "1" ] && check_online "$iface"; then
		local prev_ip=""
		[ -f "$STATE_DIR/$iface.state" ] && prev_ip=$(sed -n 's/^EXIT_IP=//p' "$STATE_DIR/$iface.state" | head -n 1)
		if [ -z "$prev_ip" ]; then
			probe_exit_ip "$iface" || save_state "$iface" "online" "已联网" "-" "-" "-"
		else
			save_state "$iface" "online" "已联网" "-" "-" "-"
		fi
		release_lock "$iface"
		trap - EXIT
		return 0
	fi

	local user pass cred_sec
	cred_sec="$iface"
	if ! uci -q get "campus_multiwan.$iface" >/dev/null 2>&1; then
		if [ -f "$STATE_DIR/elastic.map" ]; then
			local parent_sec
			parent_sec=$(awk -v k="$iface" '$1 == k { print $2; exit }' "$STATE_DIR/elastic.map" 2>/dev/null || true)
			[ -n "$parent_sec" ] && cred_sec="$parent_sec"
		fi
	fi
	user=$(uci -q get "campus_multiwan.$cred_sec.username" || true)
	pass=$(uci -q get "campus_multiwan.$cred_sec.password" || true)

	if [ -z "$user" ] || [ -z "$pass" ]; then
		if check_online "$iface"; then
			probe_exit_ip "$iface" || save_state "$iface" "online" "无感知已在线" "-" "-" "-"
			release_lock "$iface"
			trap - EXIT
			return 0
		fi
		save_state "$iface" "portal" "未配置账号密码" "" "" "-"
		log "[$iface] 需要认证但未配置账号密码"
		release_lock "$iface"
		trap - EXIT
		return 1
	fi

	local probe_url
	probe_url=$(uci -q get campus_multiwan.main.portal_probe || echo "http://1.1.1.1/")

	local redir
	redir=$(iface_curl "$iface" -s -m 5 "$probe_url" 2>/dev/null || true)
	local portal_url
	portal_url=$(printf '%s' "$redir" | sed -n "s/.*href='\([^']*\)'.*/\1/p" | head -n 1)
	if [ -z "$portal_url" ]; then
		portal_url=$(printf '%s' "$redir" | sed -n 's/.*href="\([^"]*\)".*/\1/p' | head -n 1)
	fi

	if [ -z "$portal_url" ]; then
		# Maybe already online!
		if check_online "$iface"; then
			probe_exit_ip "$iface" || save_state "$iface" "online" "已联网" "-" "-" "-"
			release_lock "$iface"
			trap - EXIT
			return 0
		fi
		save_state "$iface" "error" "未获取到认证跳转地址" "" "" "-"
		log "[$iface] 探测未返回 ePortal 跳转地址"
		release_lock "$iface"
		trap - EXIT
		return 1
	fi

	local portal_base="${portal_url%%/index.jsp*}"
	local qs="${portal_url#*\?}"
	local mac_str
	mac_str=$(printf '%s' "$qs" | sed -n 's/.*[?&]mac=\([^&]*\).*/\1/p')
	[ -z "$mac_str" ] && mac_str=$(printf '%s' "$qs" | sed -n 's/^mac=\([^&]*\).*/\1/p')
	[ -z "$mac_str" ] && mac_str="111111111"

	local page_info
	page_info=$(iface_curl "$iface" -s -m 5 -X POST "${portal_base}/InterFace.do?method=pageInfo" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data-urlencode "queryString=${qs}" 2>/dev/null || true)

	local encrypt_flag exp_hex mod_hex
	encrypt_flag=$(printf '%s' "$page_info" | jsonfilter -e '@.passwordEncrypt' 2>/dev/null || echo "false")
	exp_hex=$(printf '%s' "$page_info" | jsonfilter -e '@.publicKeyExponent' 2>/dev/null || echo "10001")
	mod_hex=$(printf '%s' "$page_info" | jsonfilter -e '@.publicKeyModulus' 2>/dev/null || true)

	local pwd_payload="$pass"
	if [ "$encrypt_flag" = "true" ] && [ -n "$mod_hex" ]; then
		pwd_payload=$("$BASE_DIR/rsa_encrypt.sh" "${pass}>${mac_str}" "$exp_hex" "$mod_hex" 2>/dev/null || true)
		if [ -z "$pwd_payload" ]; then
			save_state "$iface" "error" "RSA 加密失败" "" "" "-"
			log "[$iface] OpenSSL RSA 加密失败"
			release_lock "$iface"
			trap - EXIT
			return 1
		fi
	fi

	local body
	body="userId=$(dbl_urlencode "$user")&password=$(dbl_urlencode "$pwd_payload")&service=&queryString=$(dbl_urlencode "$qs")&operatorPwd=&operatorUserId=&validcode=&passwordEncrypt=$(dbl_urlencode "$encrypt_flag")"

	local login_res
	login_res=$(iface_curl "$iface" -s -m 8 -X POST "${portal_base}/InterFace.do?method=login" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "$body" 2>/dev/null || true)

	local res_status res_msg user_idx
	res_status=$(printf '%s' "$login_res" | jsonfilter -e '@.result' 2>/dev/null || echo "fail")
	res_msg=$(printf '%s' "$login_res" | jsonfilter -e '@.message' 2>/dev/null || true)
	user_idx=$(printf '%s' "$login_res" | jsonfilter -e '@.userIndex' 2>/dev/null || true)

	if [ "$res_status" = "success" ]; then
		log "[$iface] 账号 $user 登录成功"
		sleep 1
		probe_exit_ip "$iface" || save_state "$iface" "online" "登录成功" "" "" "$user_idx"
		if [ -n "$user_idx" ]; then
			save_state "$iface" "online" "已联网" "-" "-" "$user_idx"
			# Persist userIndex for post-reboot account detail / MAB control (only on login)
			local sfile="/etc/campus-multiwan.sessions"
			local prev_s=""
			[ -f "$sfile" ] && prev_s=$(awk -F= -v k="$iface" '$1 == k { print $2; exit }' "$sfile" 2>/dev/null || true)
			if [ "$prev_s" != "$user_idx" ]; then
				{
					[ -f "$sfile" ] && grep -v "^${iface}=" "$sfile" 2>/dev/null || true
					printf '%s=%s\n' "$iface" "$user_idx"
				} > "$sfile.tmp" && chmod 600 "$sfile.tmp" && mv "$sfile.tmp" "$sfile"
			fi
			# Warm account online-device & MAB cache asynchronously
			[ -x "$BASE_DIR/account_info.sh" ] && ( "$BASE_DIR/account_info.sh" detail "$iface" 1 ) </dev/null >/dev/null 2>&1 &
		fi
		release_lock "$iface"
		trap - EXIT
		return 0
	else
		[ -z "$res_msg" ] && res_msg="认证请求失败"
		save_state "$iface" "error" "$res_msg" "" "" "-"
		log "[$iface] 账号 $user 登录失败: $res_msg"
		release_lock "$iface"
		trap - EXIT
		return 1
	fi
}

do_logout() {
	local iface="$1"
	local f="$STATE_DIR/$iface.state"
	local user_idx=""
	[ -f "$f" ] && user_idx=$(sed -n 's/^USER_INDEX=//p' "$f" | head -n 1)

	if [ -z "$user_idx" ]; then
		save_state "$iface" "portal" "无在线会话索引" "" "" ""
		return 1
	fi

	local res
	res=$(iface_curl "$iface" -s -m 5 -X POST "http://10.228.9.7/eportal/InterFace.do?method=logout" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "userIndex=${user_idx}" 2>/dev/null || true)
	log "[$iface] 已请求下线: $res"
	local des
	des=$(cat "$STATE_DIR/$iface.desired" 2>/dev/null || true)
	if [ "$des" = "STANDBY" ]; then
		save_state "$iface" "standby" "待命中 (已释放名额)" "" "" ""
	else
		save_state "$iface" "portal" "已手动下线" "" "" ""
	fi
	return 0
}

do_keepalive() {
	local global_en
	global_en=$(uci -q get campus_multiwan.main.enabled || echo "0")
	[ "$global_en" = "1" ] || return 0

	. /lib/functions.sh
	config_load campus_multiwan

	handle_line() {
		local sec="$1"
		local en
		config_get en "$sec" enabled "0"
		[ "$en" = "1" ] || return 0
		do_login "$sec" 0 >/dev/null 2>&1 &
	}
	config_foreach handle_line line

	# Only keepalive elastic slots explicitly marked ACTIVE (never wake STANDBY slots)
	if [ -f "$STATE_DIR/elastic.map" ]; then
		while read -r e_if _rest; do
			[ -n "$e_if" ] || continue
			if [ "$(cat "$STATE_DIR/${e_if}.desired" 2>/dev/null || echo STANDBY)" = "ACTIVE" ]; then
				do_login "$e_if" 0 >/dev/null 2>&1 &
			fi
		done < "$STATE_DIR/elastic.map"
	fi
	wait
}

ACTION="${1:-keepalive}"
TARGET="${2:-}"

case "$ACTION" in
	check)
		[ -n "$TARGET" ] || exit 1
		if check_online "$TARGET"; then
			echo "online"
			exit 0
		else
			echo "offline"
			exit 1
		fi
		;;
	login)
		if [ -n "$TARGET" ]; then
			do_login "$TARGET" 1
		else
			do_keepalive
		fi
		;;
	logout)
		[ -n "$TARGET" ] || exit 1
		do_logout "$TARGET"
		;;
	probe)
		[ -n "$TARGET" ] || exit 1
		if check_online "$TARGET"; then
			probe_exit_ip "$TARGET"
		else
			save_state "$TARGET" "portal" "需要认证" "" "" "-"
		fi
		;;
	keepalive)
		do_keepalive
		;;
	*)
		echo "Usage: $0 {check|login|logout|probe|keepalive} [iface]" >&2
		exit 1
		;;
esac
