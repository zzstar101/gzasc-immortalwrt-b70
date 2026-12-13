#!/bin/sh
# Campus Multi-WAN Account Telemetry & Seamless Auth (MAB) Engine
# Talks to Ruijie ePortal (10.228.9.7) & SelfService SSO (10.224.5.5:8080)
# Usage:
#   account_info.sh detail <iface> [force]
#   account_info.sh mab_toggle <iface> <1|0>
#   account_info.sh mab_unbind <iface> <mac>
#   account_info.sh kick <iface> <ip>

. /usr/share/libubox/jshn.sh

STATE_DIR="/tmp/campus-multiwan"
SESS_FILE="/etc/campus-multiwan.sessions"
PORTAL_BASE="http://10.228.9.7/eportal"
SELF_BASE="http://10.224.5.5:8080/selfservice"
CACHE_TTL=15

mkdir -p "$STATE_DIR"

# Run curl bound to a specific logical OpenWrt interface
iface_curl() {
	local iface="$1"
	shift
	local src_ip
	src_ip=$(ifstatus "$iface" 2>/dev/null | jsonfilter -e '@["ipv4-address"][0].address' 2>/dev/null)
	[ -n "$src_ip" ] || return 1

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

get_user_index() {
	local iface="$1"
	local uidx=""
	if [ -f "$STATE_DIR/$iface.state" ]; then
		uidx=$(sed -n 's/^USER_INDEX=//p' "$STATE_DIR/$iface.state" | head -n 1)
	fi
	if [ -z "$uidx" ] && [ -f "$SESS_FILE" ]; then
		uidx=$(awk -F= -v k="$iface" '$1 == k { print $2; exit }' "$SESS_FILE" 2>/dev/null || true)
		if [ -n "$uidx" ] && [ -f "$STATE_DIR/$iface.state" ]; then
			# Restore into /tmp state if missing
			sed -i "s/^USER_INDEX=$/USER_INDEX=${uidx}/" "$STATE_DIR/$iface.state" 2>/dev/null || true
		fi
	fi
	printf '%s' "$uidx"
}

norm_mac_raw() {
	printf '%s' "$1" | tr -d ':-' | tr 'a-f' 'A-F'
}

fmt_mac_colon() {
	local raw
	raw=$(norm_mac_raw "$1")
	if [ "${#raw}" -eq 12 ]; then
		printf '%s:%s:%s:%s:%s:%s' \
			"$(printf '%s' "$raw" | cut -c1-2)" \
			"$(printf '%s' "$raw" | cut -c3-4)" \
			"$(printf '%s' "$raw" | cut -c5-6)" \
			"$(printf '%s' "$raw" | cut -c7-8)" \
			"$(printf '%s' "$raw" | cut -c9-10)" \
			"$(printf '%s' "$raw" | cut -c11-12)"
	else
		printf '%s' "$1"
	fi
}

get_self_mac_raw() {
	local iface="$1"
	local dev mac
	dev=$(ifstatus "$iface" 2>/dev/null | jsonfilter -e '@.l3_device' 2>/dev/null || true)
	[ -z "$dev" ] && dev="$iface"
	if [ -f "/sys/class/net/$dev/address" ]; then
		mac=$(cat "/sys/class/net/$dev/address" 2>/dev/null || true)
	else
		mac=$(uci -q get "campus_multiwan.${iface}.macaddr" || true)
	fi
	norm_mac_raw "$mac"
}

fetch_portal_info() {
	local iface="$1"
	local uidx="$2"
	local info res pkg
	info=$(iface_curl "$iface" -s -m 6 -X POST "${PORTAL_BASE}/InterFace.do?method=freshOnlineUserInfo" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "userIndex=${uidx}" 2>/dev/null || true)
	res=$(printf '%s' "$info" | jsonfilter -e '@.result' 2>/dev/null || true)
	pkg=$(printf '%s' "$info" | jsonfilter -e '@.userPackage' 2>/dev/null || true)
	if [ "$res" != "success" ] || [ -z "$pkg" ]; then
		local tries=0
		while [ "$tries" -lt 2 ]; do
			sleep 1
			local info2 res2
			info2=$(iface_curl "$iface" -s -m 6 -X POST "${PORTAL_BASE}/InterFace.do?method=getOnlineUserInfo" \
				-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
				--data "userIndex=${uidx}" 2>/dev/null || true)
			[ -n "$info2" ] && info="$info2"
			res2=$(printf '%s' "$info" | jsonfilter -e '@.result' 2>/dev/null || true)
			[ "$res2" = "success" ] && break
			tries=$((tries + 1))
		done
	fi
	printf '%s' "$info"
}

# Parse portal_onlinedevice_list.jsf HTML (GBK) into clean UTF-8 TAB rows:
# name\tip\tmac\tos\tlogin_time\tuuid
parse_online_devices_html() {
	awk '
	function get_val(s,   m) {
		if (match(s, /value="[^"]*"/)) {
			m = substr(s, RSTART + 7, RLENGTH - 8)
			return m
		}
		return ""
	}
	function get_id_suffix(s, prefix,   r) {
		if (match(s, "id=\"" prefix "[^\"]+\"")) {
			r = substr(s, RSTART + 4 + length(prefix), RLENGTH - 5 - length(prefix))
			return r
		}
		return ""
	}
	function clean_gbk(s, dtype) {
		if (s == "") {
			if (dtype == "2") return "我的手机"
			if (dtype == "3") return "我的平板"
			if (dtype == "1") return "我的电脑"
			return "终端设备"
		}
		# Pure printable ASCII stays intact (e.g. Openwrt, Windows 8.1, MacOS, iPhone)
		if (s ~ /^[ -~]+$/) return s
		# Map common GBK strings from Ruijie SelfService
		if (dtype == "2") return "我的手机"
		if (dtype == "3") return "我的平板"
		if (dtype == "1") return "我的电脑"
		return "其他设备"
	}
	/id="inputId/ {
		k = get_id_suffix($0, "inputId")
		if (k != "") { seen[k] = 1; name[k] = get_val($0) }
	}
	/id="userIp4/ {
		k = get_id_suffix($0, "userIp4")
		if (k != "") { seen[k] = 1; ip[k] = get_val($0) }
	}
	/id="usermac/ {
		k = get_id_suffix($0, "usermac")
		if (k != "") { seen[k] = 1; mac[k] = get_val($0) }
	}
	/id="systemtype/ {
		k = get_id_suffix($0, "systemtype")
		if (k != "") { seen[k] = 1; os[k] = get_val($0) }
	}
	/id="devicetype/ {
		k = get_id_suffix($0, "devicetype")
		if (k != "") { seen[k] = 1; dt[k] = get_val($0) }
	}
	/id="createTimeStr/ {
		k = get_id_suffix($0, "createTimeStr")
		if (k != "") { seen[k] = 1; tm[k] = get_val($0) }
	}
	END {
		for (k in seen) {
			# Only devices with userIp4 are currently online!
			if (ip[k] != "") {
				n = clean_gbk(name[k], dt[k])
				o = os[k]
				if (o !~ /^[ -~]+$/) o = "其他"
				printf "%s\t%s\t%s\t%s\t%s\t%s\n", n, ip[k], mac[k], o, tm[k], k
			}
		}
	}'
}

do_detail() {
	local iface="$1"
	local force="${2:-0}"
	local cache="$STATE_DIR/${iface}.acct.json"
	local meta="$STATE_DIR/${iface}.acct.meta"

	if [ "$force" != "1" ] && [ -f "$cache" ]; then
		local now mtime age
		now=$(date +%s)
		mtime=$(date -r "$cache" +%s 2>/dev/null || echo 0)
		age=$((now - mtime))
		if [ "$age" -ge 0 ] && [ "$age" -lt "$CACHE_TTL" ]; then
			cat "$cache"
			return 0
		fi
	fi

	local uidx self_mac
	uidx=$(get_user_index "$iface")
	self_mac=$(get_self_mac_raw "$iface")

	if [ -z "$uidx" ]; then
		json_init
		json_add_boolean "ok" 1
		json_add_string "iface" "$iface"
		json_add_boolean "has_session" 0
		json_add_string "message" "暂未缓存 ePortal 会话凭证（线路在启动前已在线或经无感认证自动上线）"
		json_dump
		return 0
	fi

	local info
	info=$(fetch_portal_info "$iface" "$uidx")
	local user_id user_name user_ip user_mac pkg fee leave_tm allow_mab has_mab mab_max
	user_id=$(printf '%s' "$info" | jsonfilter -e '@.userId' 2>/dev/null || true)
	if [ -z "$user_id" ]; then
		json_init
		json_add_boolean "ok" 0
		json_add_string "iface" "$iface"
		json_add_boolean "has_session" 0
		json_add_string "message" "校园网会话已失效或暂无法连接认证服务器"
		json_dump
		return 0
	fi

	user_name=$(printf '%s' "$info" | jsonfilter -e '@.userName' 2>/dev/null || true)
	user_ip=$(printf '%s' "$info" | jsonfilter -e '@.userIp' 2>/dev/null || true)
	user_mac=$(printf '%s' "$info" | jsonfilter -e '@.userMac' 2>/dev/null || true)
	pkg=$(printf '%s' "$info" | jsonfilter -e '@.userPackage' 2>/dev/null || true)
	fee=$(printf '%s' "$info" | jsonfilter -e '@.accountFee' 2>/dev/null || true)
	leave_tm=$(printf '%s' "$info" | jsonfilter -e '@.maxLeavingTime' 2>/dev/null || true)
	allow_mab=0
	[ "$(printf '%s' "$info" | jsonfilter -e '@.isAlowMab' 2>/dev/null)" = "true" ] && allow_mab=1
	has_mab=0
	[ "$(printf '%s' "$info" | jsonfilter -e '@.hasMabInfo' 2>/dev/null)" = "true" ] && has_mab=1
	mab_max=$(printf '%s' "$info" | jsonfilter -e '@.mabInfoMaxCount' 2>/dev/null || echo 3)

	# Extract ballInfo -> online device count & businessdetail SSO URL
	local ball online_cnt biz_url
	ball=$(printf '%s' "$info" | jsonfilter -e '@.ballInfo' 2>/dev/null || true)
	online_cnt=$(printf '%s' "$ball" | jsonfilter -e '@[@.id="onlinedevice"].value' 2>/dev/null | head -n 1 || true)
	biz_url=$(printf '%s' "$ball" | jsonfilter -e '@[@.id="businessdetail"].url' 2>/dev/null | head -n 1 || true)

	# Fetch real-time online device list via SelfService SSO
	local dev_rows=""
	if [ -n "$biz_url" ]; then
		local cj="$STATE_DIR/.ss_cj.${iface}.$$"
		rm -f "$cj"
		iface_curl "$iface" -s -m 7 -L -c "$cj" -b "$cj" \
			-e "${PORTAL_BASE}/success.jsp" "$biz_url" >/dev/null 2>&1 || true
		local html
		html=$(iface_curl "$iface" -s -m 7 -b "$cj" \
			-e "${SELF_BASE}/module/userself/web/portal_business_detail.jsf" \
			"${SELF_BASE}/module/webcontent/web/portal_onlinedevice_list.jsf" 2>/dev/null || true)
		rm -f "$cj"
		if [ -n "$html" ]; then
			dev_rows=$(printf '%s' "$html" | parse_online_devices_html)
		fi
	fi

	# Parse mabInfo JSON array & check if self MAC is bound
	local mab_raw mab_cnt=0
	mab_raw=$(printf '%s' "$info" | jsonfilter -e '@.mabInfo' 2>/dev/null || true)
	if [ -n "$mab_raw" ] && [ -n "$self_mac" ]; then
		printf '%s' "$mab_raw" | tr 'a-f' 'A-F' | grep -q "$self_mac" && has_mab=1
	fi

	# Build final clean JSON
	json_init
	json_add_boolean "ok" 1
	json_add_string "iface" "$iface"
	json_add_boolean "has_session" 1
	json_add_string "user_id" "$user_id"
	json_add_string "user_name" "$user_name"
	json_add_string "user_ip" "$user_ip"
	json_add_string "user_mac" "$(fmt_mac_colon "$user_mac")"
	json_add_string "package" "$pkg"
	json_add_string "fee" "$fee"
	json_add_string "leaving_time" "$leave_tm"
	json_add_boolean "allow_mab" "$allow_mab"
	json_add_boolean "has_mab" "$has_mab"
	json_add_int "mab_max" "${mab_max:-3}"

	local parsed_onl_cnt=0
	json_add_array "online_devices"
	if [ -n "$dev_rows" ]; then
		local old_ifs="$IFS"
		IFS='
'
		for row in $dev_rows; do
			[ -n "$row" ] || continue
			local d_name d_ip d_mac d_os d_tm d_raw_mac d_self
			d_name=$(printf '%s' "$row" | cut -f1)
			d_ip=$(printf '%s' "$row" | cut -f2)
			d_mac=$(printf '%s' "$row" | cut -f3)
			d_os=$(printf '%s' "$row" | cut -f4)
			d_tm=$(printf '%s' "$row" | cut -f5)
			d_raw_mac=$(norm_mac_raw "$d_mac")
			d_self=0
			[ -n "$self_mac" ] && [ "$d_raw_mac" = "$self_mac" ] && d_self=1

			json_add_object ""
			json_add_string "name" "$d_name"
			json_add_string "ip" "$d_ip"
			json_add_string "mac" "$(fmt_mac_colon "$d_raw_mac")"
			json_add_string "raw_mac" "$d_raw_mac"
			json_add_string "os" "$d_os"
			json_add_string "login_time" "$d_tm"
			json_add_boolean "is_self" "$d_self"
			json_close_object
			parsed_onl_cnt=$((parsed_onl_cnt + 1))
		done
		IFS="$old_ifs"
	elif [ -n "$user_ip" ]; then
		# Fallback to current device from freshOnlineUserInfo if selfservice was unreachable
		local u_raw
		u_raw=$(norm_mac_raw "$user_mac")
		json_add_object ""
		json_add_string "name" "当前路由线路"
		json_add_string "ip" "$user_ip"
		json_add_string "mac" "$(fmt_mac_colon "$u_raw")"
		json_add_string "raw_mac" "$u_raw"
		json_add_string "os" "OpenWrt"
		json_add_string "login_time" ""
		json_add_boolean "is_self" 1
		json_close_object
		parsed_onl_cnt=1
	fi
	json_close_array

	# If SelfService returned exact rows, prefer parsed count or ballInfo count
	local final_cnt="$parsed_onl_cnt"
	if [ -n "$online_cnt" ] && [ "$online_cnt" -gt "$final_cnt" ] 2>/dev/null; then
		final_cnt="$online_cnt"
	fi
	json_add_int "online_count" "${final_cnt:-0}"

	# Emit mab_devices from mabInfo JSON array
	json_add_array "mab_devices"
	if [ -n "$mab_raw" ] && [ "$mab_raw" != "null" ] && [ "$mab_raw" != "[]" ]; then
		local idx=0
		while [ "$idx" -lt 16 ]; do
			local m_mac
			m_mac=$(printf '%s' "$mab_raw" | jsonfilter -e "@[$idx].userMac" 2>/dev/null || true)
			[ -n "$m_mac" ] || break
			local m_dt m_os m_ct m_exp m_raw m_self
			m_dt=$(printf '%s' "$mab_raw" | jsonfilter -e "@[$idx].deviceType" 2>/dev/null || true)
			m_os=$(printf '%s' "$mab_raw" | jsonfilter -e "@[$idx].systemType" 2>/dev/null || true)
			m_ct=$(printf '%s' "$mab_raw" | jsonfilter -e "@[$idx].createTime" 2>/dev/null || true)
			m_exp=$(printf '%s' "$mab_raw" | jsonfilter -e "@[$idx].showMacExpireTime" 2>/dev/null || true)
			m_raw=$(norm_mac_raw "$m_mac")
			m_self=0
			[ -n "$self_mac" ] && [ "$m_raw" = "$self_mac" ] && m_self=1
			[ "$m_self" = "1" ] && has_mab=1

			json_add_object ""
			json_add_string "mac" "$(fmt_mac_colon "$m_raw")"
			json_add_string "raw_mac" "$m_raw"
			json_add_string "device_type" "$m_dt"
			json_add_string "os" "$m_os"
			json_add_string "create_time" "$m_ct"
			json_add_string "expire_time" "$m_exp"
			json_add_boolean "is_self" "$m_self"
			json_close_object
			mab_cnt=$((mab_cnt + 1))
			idx=$((idx + 1))
		done
	fi
	json_close_array
	json_add_int "mab_count" "$mab_cnt"
	json_add_int "updated" "$(date +%s)"

	local out_json
	out_json=$(json_dump)
	printf '%s\n' "$out_json" > "$cache.tmp" && mv "$cache.tmp" "$cache"

	# Write lightweight meta file for instant display in rpcd status
	{
		printf 'USER_NAME=%s\n' "$user_name"
		printf 'ONLINE_COUNT=%s\n' "${final_cnt:-0}"
		printf 'ALLOW_MAB=%s\n' "$allow_mab"
		printf 'HAS_MAB=%s\n' "$has_mab"
		printf 'MAB_COUNT=%s\n' "$mab_cnt"
		printf 'MAB_MAX=%s\n' "${mab_max:-3}"
		printf 'UPDATED=%s\n' "$(date +%s)"
	} > "$meta.tmp" && mv "$meta.tmp" "$meta"

	printf '%s\n' "$out_json"
}

do_mab_toggle() {
	local iface="$1"
	local enable="$2"
	local uidx
	uidx=$(get_user_index "$iface")
	if [ -z "$uidx" ]; then
		json_init
		json_add_boolean "ok" 0
		json_add_string "message" "未找到该线路的 ePortal 会话，请先完成一次登录认证"
		json_dump
		return 0
	fi

	local method="cancelMac"
	[ "$enable" = "1" ] && method="registerMac"

	local res st msg
	res=$(iface_curl "$iface" -s -m 6 -X POST "${PORTAL_BASE}/InterFace.do?method=${method}" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "mac=&userIndex=${uidx}" 2>/dev/null || true)
	st=$(printf '%s' "$res" | jsonfilter -e '@.result' 2>/dev/null || echo "fail")
	msg=$(printf '%s' "$res" | jsonfilter -e '@.message' 2>/dev/null || true)

	rm -f "$STATE_DIR/${iface}.acct.json"

	local ok=0
	if [ "$st" = "success" ]; then
		ok=1
		if [ "$enable" = "1" ]; then
			[ -z "$msg" ] && msg="已为该线路开启校园网无感认证"
		else
			[ -z "$msg" ] && msg="已为该线路关闭校园网无感认证"
		fi
		# Refresh cache in background/sync to update meta
		do_detail "$iface" 1 >/dev/null 2>&1 || true
	else
		[ -z "$msg" ] && msg="无感认证切换失败（请检查已绑定设备是否已达上限）"
	fi

	json_init
	json_add_boolean "ok" "$ok"
	json_add_string "message" "$msg"
	json_dump
}

do_mab_unbind() {
	local iface="$1"
	local target_mac="$2"
	local raw_mac
	raw_mac=$(norm_mac_raw "$target_mac")
	local user_id
	user_id=$(uci -q get "campus_multiwan.${iface}.username" || true)

	if [ -z "$raw_mac" ] || [ -z "$user_id" ]; then
		json_init
		json_add_boolean "ok" 0
		json_add_string "message" "参数不完整：缺少学号或目标 MAC"
		json_dump
		return 0
	fi

	local res st msg
	res=$(iface_curl "$iface" -s -m 6 -X POST "${PORTAL_BASE}/InterFace.do?method=cancelMacWithUserNameAndMac" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "userId=${user_id}&usermac=${raw_mac}" 2>/dev/null || true)
	st=$(printf '%s' "$res" | jsonfilter -e '@.result' 2>/dev/null || echo "fail")
	msg=$(printf '%s' "$res" | jsonfilter -e '@.message' 2>/dev/null || true)

	rm -f "$STATE_DIR/${iface}.acct.json"

	local ok=0
	if [ "$st" = "success" ]; then
		ok=1
		[ -z "$msg" ] && msg="已解绑设备 $(fmt_mac_colon "$raw_mac") 的无感认证"
		do_detail "$iface" 1 >/dev/null 2>&1 || true
	else
		[ -z "$msg" ] && msg="解绑失败，请稍后重试"
	fi

	json_init
	json_add_boolean "ok" "$ok"
	json_add_string "message" "$msg"
	json_dump
}

do_kick() {
	local iface="$1"
	local target_ip="$2"
	local uidx
	uidx=$(get_user_index "$iface")

	if [ -z "$uidx" ] || [ -z "$target_ip" ]; then
		json_init
		json_add_boolean "ok" 0
		json_add_string "message" "缺少会话或目标设备 IP"
		json_dump
		return 0
	fi

	local info user_id ball biz_url
	info=$(fetch_portal_info "$iface" "$uidx")
	user_id=$(printf '%s' "$info" | jsonfilter -e '@.userId' 2>/dev/null || true)
	ball=$(printf '%s' "$info" | jsonfilter -e '@.ballInfo' 2>/dev/null || true)
	biz_url=$(printf '%s' "$ball" | jsonfilter -e '@[@.id="businessdetail"].url' 2>/dev/null | head -n 1 || true)

	if [ -z "$user_id" ] || [ -z "$biz_url" ]; then
		json_init
		json_add_boolean "ok" 0
		json_add_string "message" "无法建立自助服务会话，请先刷新"
		json_dump
		return 0
	fi

	local cj="$STATE_DIR/.ss_kick.${iface}.$$"
	rm -f "$cj"
	iface_curl "$iface" -s -m 7 -L -c "$cj" -b "$cj" \
		-e "${PORTAL_BASE}/success.jsp" "$biz_url" >/dev/null 2>&1 || true

	local res
	res=$(iface_curl "$iface" -s -m 7 -b "$cj" \
		-e "${SELF_BASE}/module/webcontent/web/portal_onlinedevice_list.jsf" \
		-X POST "${SELF_BASE}/module/userself/web/userself_ajax.jsf?methodName=indexBean.kickUserBySelfForAjax" \
		-H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" \
		--data "key=${user_id}:${target_ip}" 2>/dev/null | tr -d '\r\n' || true)
	rm -f "$cj"
	rm -f "$STATE_DIR/${iface}.acct.json"

	local ok=0 msg=""
	case "$res" in
		true*|success*)
			ok=1
			msg="已将 ${target_ip} 强制下线"
			do_detail "$iface" 1 >/dev/null 2>&1 || true
			;;
		false*)
			ok=0
			msg="下线请求被拒绝，请确认设备仍在线"
			;;
		*)
			ok=0
			msg="强制下线请求未返回成功状态"
			;;
	esac

	json_init
	json_add_boolean "ok" "$ok"
	json_add_string "message" "$msg"
	json_dump
}

CMD="${1:-}"
IFACE="${2:-}"
ARG3="${3:-}"

case "$CMD" in
	detail)
		do_detail "$IFACE" "$ARG3"
		;;
	mab_toggle)
		do_mab_toggle "$IFACE" "$ARG3"
		;;
	mab_unbind)
		do_mab_unbind "$IFACE" "$ARG3"
		;;
	kick)
		do_kick "$IFACE" "$ARG3"
		;;
	*)
		echo '{"ok":false,"message":"invalid command"}'
		exit 1
		;;
esac
