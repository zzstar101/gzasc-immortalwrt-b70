#!/bin/sh
# Campus Multi-WAN Elastic Auto-Scaler (Zero-flicker standby login/logout engine)
# Usage: elastic.sh <daemon|status|scale_up <iface>|scale_down <iface>>

. /usr/share/libubox/jshn.sh
. /lib/functions.sh

STATE_DIR="/tmp/campus-multiwan"
ELASTIC_MAP="$STATE_DIR/elastic.map"
ELASTIC_STATE="$STATE_DIR/elastic.state"
AUTH_SH="/usr/libexec/campus-multiwan/auth.sh"
ACCT_SH="/usr/libexec/campus-multiwan/account_info.sh"
LOG_FILE="$STATE_DIR/campus.log"

mkdir -p "$STATE_DIR"

log_event() {
	local msg="$*"
	printf '%s [弹性多拨] %s\n' "$(date '+%m-%d %H:%M:%S')" "$msg" >> "$LOG_FILE"
	logger -t campus-elastic "$msg"
	LAST_EVENT="$msg"
}

derive_elastic_mac() {
	local base_mac="$1"
	local slot="$2"
	local ref_mac="$base_mac"
	if ! printf '%s' "$ref_mac" | grep -qiE '^([0-9a-f]{2}:){5}[0-9a-f]{2}$'; then
		ref_mac=$(cat /sys/class/net/wan/address 2>/dev/null || echo "02:47:5a:53:43:10")
	fi
	ref_mac=$(printf '%s' "$ref_mac" | tr 'A-F' 'a-f')
	local b1 b234 last_oct
	b1=$(printf '%s' "$ref_mac" | cut -d: -f1)
	b1=$(printf '%02x' $(( (0x$b1 | 2) & 254 )))
	b234=$(printf '%s' "$ref_mac" | cut -d: -f2-4)
	last_oct=$(printf '%s' "$ref_mac" | cut -d: -f6)
	printf '%s:%s:e%s:%s' "$b1" "$b234" "$slot" "$last_oct"
}

ensure_elastic_map() {
	[ -f "$ELASTIC_MAP" ] && return 0
	local g_en e_en extra
	g_en=$(uci -q get campus_multiwan.main.enabled || echo "0")
	e_en=$(uci -q get campus_multiwan.elastic.enabled || echo "0")
	extra=$(uci -q get campus_multiwan.elastic.extra_slots || echo "1")
	: > "$ELASTIC_MAP.tmp"
	if [ "$g_en" = "1" ] && [ "$e_en" = "1" ] && [ "${extra:-0}" -ge 1 ] 2>/dev/null; then
		[ "$extra" -gt 2 ] && extra=2
		build_map_line() {
			local sec="$1"
			local en mac w
			config_get en "$sec" enabled "0"
			config_get mac "$sec" macaddr ""
			config_get w "$sec" weight "1"
			[ "$en" = "1" ] || return 0
			local s=1
			while [ "$s" -le "$extra" ]; do
				local child="${sec}e${s}"
				local cmac
				cmac=$(derive_elastic_mac "$mac" "$s")
				printf '%s %s %s %s %s\n' "$child" "$sec" "$s" "${w:-1}" "$cmac" >> "$ELASTIC_MAP.tmp"
				[ -f "$STATE_DIR/${child}.desired" ] || printf 'STANDBY\n' > "$STATE_DIR/${child}.desired"
				s=$((s + 1))
			done
		}
		config_load campus_multiwan
		config_foreach build_map_line line
	fi
	mv "$ELASTIC_MAP.tmp" "$ELASTIC_MAP"
}

count_active_lan_devs() {
	local net_wifi r dev
	net_wifi=$(ubus call network.wireless status '{}' 2>/dev/null || true)
	{
		for r in radio0 radio1; do
			dev=$(printf '%s' "$net_wifi" | jsonfilter -e "@.${r}.interfaces[0].ifname" 2>/dev/null || true)
			[ -n "$dev" ] && iw dev "$dev" station dump 2>/dev/null | awk '/^Station /{print tolower($2)}'
		done
		ip -4 neigh show dev br-lan 2>/dev/null | awk '$2=="lladdr" && ($4=="REACHABLE" || $4=="DELAY" || $4=="PROBE"){print tolower($3)}'
	} | sort -u | wc -l | awk '{print $1+0}'
}

get_sorted_slots() {
	ensure_elastic_map
	[ -s "$ELASTIC_MAP" ] || return 0
	# Sort by slot_idx ASC, parent_weight DESC (scale up Telecom before Unicom)
	sort -k3,3n -k4,4nr "$ELASTIC_MAP"
}

check_parent_quota() {
	local child="$1"
	local parent="$2"
	local reserve="$3"

	rm -f "$STATE_DIR/${child}.block"
	local user pass
	user=$(uci -q get "campus_multiwan.${parent}.username" || true)
	pass=$(uci -q get "campus_multiwan.${parent}.password" || true)
	if [ -z "$user" ] || [ -z "$pass" ]; then
		printf '父账号未配置密码\n' > "$STATE_DIR/${child}.block"
		return 1
	fi

	[ "${reserve:-0}" -le 0 ] 2>/dev/null && return 0

	# Refresh parent account telemetry if older than 60s and session exists
	local mf="$STATE_DIR/${parent}.acct.meta"
	local now m_ts
	now=$(date +%s)
	m_ts=0
	[ -f "$mf" ] && m_ts=$(sed -n 's/^UPDATED=//p' "$mf" | head -n 1)
	if [ $((now - ${m_ts:-0})) -gt 60 ] && [ -x "$ACCT_SH" ]; then
		"$ACCT_SH" detail "$parent" 0 >/dev/null 2>&1 || true
	fi

	if [ -f "$mf" ]; then
		local onl max_allowed
		onl=$(sed -n 's/^ONLINE_COUNT=//p' "$mf" | head -n 1)
		max_allowed=$((3 - reserve))
		[ "$max_allowed" -lt 1 ] && max_allowed=1
		if [ -n "$onl" ] && [ "$onl" -ge "$max_allowed" ] 2>/dev/null; then
			printf '外部预留名额保护 (当前在线 %s/3)\n' "$onl" > "$STATE_DIR/${child}.block"
			return 1
		fi
	fi
	return 0
}

do_scale_up_one() {
	local child="$1"
	local manual="${2:-0}"
	local reason="${3:-手动扩容}"

	local up
	up=$(ifstatus "$child" 2>/dev/null | jsonfilter -e '@.up' 2>/dev/null || echo "false")
	if [ "$up" != "true" ]; then
		return 1
	fi

	printf 'ACTIVE\n' > "$STATE_DIR/${child}.desired"
	rm -f "$STATE_DIR/${child}.block"
	if [ "$manual" = "1" ]; then
		printf '%s\n' "$(($(date +%s) + 300))" > "$STATE_DIR/${child}.hold"
	fi
	log_event "${reason}，正在上线弹性槽位 ${child}"
	if "$AUTH_SH" login "$child" >/dev/null 2>&1; then
		log_event "弹性槽位 ${child} 认证上线成功，即将并入多拨聚合"
		return 0
	else
		printf 'STANDBY\n' > "$STATE_DIR/${child}.desired"
		log_event "弹性槽位 ${child} 登录未成功，已退回待命"
		return 1
	fi
}

do_scale_down_one() {
	local child="$1"
	local reason="${2:-手动释放}"

	printf 'STANDBY\n' > "$STATE_DIR/${child}.desired"
	rm -f "$STATE_DIR/${child}.hold" "$STATE_DIR/${child}.block"
	log_event "${reason}，正在注销弹性槽位 ${child}"
	"$AUTH_SH" logout "$child" >/dev/null 2>&1 || true
	return 0
}

write_runtime_state() {
	{
		printf 'ACTIVE_DEVS=%s\n' "${ACTIVE_DEVS:-0}"
		printf 'RX_MBPS=%s\n' "${RX_MBPS:-0}"
		printf 'CUR_ACTIVE=%s\n' "${CUR_ACTIVE:-0}"
		printf 'TARGET=%s\n' "${TARGET:-0}"
		printf 'COOLDOWN_REMAIN=%s\n' "${COOLDOWN_REMAIN:-0}"
		printf 'LAST_EVENT=%s\n' "${LAST_EVENT:-}"
		printf 'UPDATED=%s\n' "$(date +%s)"
	} > "$ELASTIC_STATE.tmp" && mv "$ELASTIC_STATE.tmp" "$ELASTIC_STATE"
}

run_daemon() {
	local prev_rx=0 prev_ts=0 up_ticks=0 cool_start=0
	LAST_EVENT="弹性调度器已启动"
	[ -f /sys/class/net/wan/statistics/rx_bytes ] && prev_rx=$(cat /sys/class/net/wan/statistics/rx_bytes 2>/dev/null || echo 0)
	prev_ts=$(date +%s)

	while true; do
		sleep 15
		ensure_elastic_map

		local g_en e_en mode reserve dev_start bw_up bw_down cooldown
		g_en=$(uci -q get campus_multiwan.main.enabled || echo "0")
		e_en=$(uci -q get campus_multiwan.elastic.enabled || echo "0")
		mode=$(uci -q get campus_multiwan.elastic.mode || echo "hybrid")
		reserve=$(uci -q get campus_multiwan.elastic.reserve_slots || echo "1")
		dev_start=$(uci -q get campus_multiwan.elastic.dev_start || echo "2")
		bw_up=$(uci -q get campus_multiwan.elastic.bw_up_mbps || echo "85")
		bw_down=$(uci -q get campus_multiwan.elastic.bw_down_mbps || echo "20")
		cooldown=$(uci -q get campus_multiwan.elastic.cooldown_sec || echo "300")

		local now cur_rx dt rx_mbps=0
		now=$(date +%s)
		cur_rx=$(cat /sys/class/net/wan/statistics/rx_bytes 2>/dev/null || echo 0)
		dt=$((now - prev_ts))
		if [ "$dt" -ge 5 ] && [ "$dt" -le 120 ]; then
			rx_mbps=$(awk -v c="$cur_rx" -v p="$prev_rx" -v d="$dt" 'BEGIN {
				diff = c - p; if (diff < 0) diff = 0;
				printf "%d", (diff * 8) / (d * 1000000)
			}')
		fi
		prev_rx="$cur_rx"
		prev_ts="$now"

		ACTIVE_DEVS=$(count_active_lan_devs)
		RX_MBPS="$rx_mbps"

		# Count total & currently ACTIVE elastic slots
		local total_slots=0 cur_active=0
		local sorted
		sorted=$(get_sorted_slots)
		local old_ifs="$IFS"
		IFS='
'
		for row in $sorted; do
			[ -n "$row" ] || continue
			local c_if
			c_if=$(printf '%s' "$row" | awk '{print $1}')
			total_slots=$((total_slots + 1))
			if [ "$(cat "$STATE_DIR/${c_if}.desired" 2>/dev/null || echo STANDBY)" = "ACTIVE" ]; then
				cur_active=$((cur_active + 1))
			fi
		done
		IFS="$old_ifs"

		CUR_ACTIVE="$cur_active"
		TARGET=0
		COOLDOWN_REMAIN=0

		if [ "$g_en" != "1" ] || [ "$e_en" != "1" ] || [ "$total_slots" -eq 0 ]; then
			up_ticks=0
			cool_start=0
			write_runtime_state
			continue
		fi

		# Calculate demand from devices & bandwidth
		local dev_need=0 bw_need=0
		if [ "$mode" = "devices" ] || [ "$mode" = "hybrid" ]; then
			if [ "$ACTIVE_DEVS" -ge "$dev_start" ]; then
				dev_need=$((ACTIVE_DEVS - dev_start + 1))
			fi
		fi
		if [ "$mode" = "bandwidth" ] || [ "$mode" = "hybrid" ]; then
			if [ "$RX_MBPS" -ge "$bw_up" ]; then
				bw_need=$((cur_active + 1))
			elif [ "$RX_MBPS" -ge "$bw_down" ]; then
				bw_need="$cur_active"
			fi
		fi

		TARGET="$dev_need"
		[ "$bw_need" -gt "$TARGET" ] && TARGET="$bw_need"
		[ "$TARGET" -gt "$total_slots" ] && TARGET="$total_slots"

		if [ "$TARGET" -gt "$cur_active" ]; then
			cool_start=0
			up_ticks=$((up_ticks + 1))
			# 2 ticks (~30s) sustained demand before scaling up
			if [ "$up_ticks" -ge 2 ]; then
				IFS='
'
				for row in $sorted; do
					[ -n "$row" ] || continue
					local c_if c_par
					c_if=$(printf '%s' "$row" | awk '{print $1}')
					c_par=$(printf '%s' "$row" | awk '{print $2}')
					[ "$(cat "$STATE_DIR/${c_if}.desired" 2>/dev/null || echo STANDBY)" = "STANDBY" ] || continue
					if check_parent_quota "$c_if" "$c_par" "$reserve"; then
						if do_scale_up_one "$c_if" 0 "触发扩容 (活跃设备 ${ACTIVE_DEVS} 台 / 下行 ${RX_MBPS} Mbps)"; then
							CUR_ACTIVE=$((cur_active + 1))
							up_ticks=0
							break
						fi
					fi
				done
				IFS="$old_ifs"
			fi
		elif [ "$TARGET" -lt "$cur_active" ] && [ "$RX_MBPS" -lt "$bw_down" ]; then
			up_ticks=0
			# Pick lowest-priority ACTIVE slot (reverse order) that is not manually held
			local drop_cand=""
			IFS='
'
			for row in $sorted; do
				[ -n "$row" ] || continue
				local c_if
				c_if=$(printf '%s' "$row" | awk '{print $1}')
				if [ "$(cat "$STATE_DIR/${c_if}.desired" 2>/dev/null || echo STANDBY)" = "ACTIVE" ]; then
					local hold_until=0
					[ -f "$STATE_DIR/${c_if}.hold" ] && hold_until=$(cat "$STATE_DIR/${c_if}.hold" 2>/dev/null || echo 0)
					if [ "$now" -ge "$hold_until" ]; then
						drop_cand="$c_if"
					fi
				fi
			done
			IFS="$old_ifs"

			if [ -n "$drop_cand" ]; then
				[ "$cool_start" -eq 0 ] && cool_start="$now"
				local elapsed=$((now - cool_start))
				if [ "$elapsed" -ge "$cooldown" ]; then
					do_scale_down_one "$drop_cand" "闲置满 $((cooldown / 60)) 分钟自动缩容"
					CUR_ACTIVE=$((cur_active - 1))
					cool_start=0
					COOLDOWN_REMAIN=0
				else
					COOLDOWN_REMAIN=$((cooldown - elapsed))
				fi
			else
				cool_start=0
			fi
		else
			up_ticks=0
			cool_start=0
		fi

		write_runtime_state
	done
}

emit_status() {
	ensure_elastic_map
	local e_en mode extra reserve dev_start bw_up bw_down cooldown
	e_en=$(uci -q get campus_multiwan.elastic.enabled || echo "0")
	mode=$(uci -q get campus_multiwan.elastic.mode || echo "hybrid")
	extra=$(uci -q get campus_multiwan.elastic.extra_slots || echo "1")
	reserve=$(uci -q get campus_multiwan.elastic.reserve_slots || echo "1")
	dev_start=$(uci -q get campus_multiwan.elastic.dev_start || echo "2")
	bw_up=$(uci -q get campus_multiwan.elastic.bw_up_mbps || echo "85")
	bw_down=$(uci -q get campus_multiwan.elastic.bw_down_mbps || echo "20")
	cooldown=$(uci -q get campus_multiwan.elastic.cooldown_sec || echo "300")

	local a_devs=0 rx_m=0 cool_rem=0 last_ev="" running=0
	if [ -f "$ELASTIC_STATE" ]; then
		a_devs=$(sed -n 's/^ACTIVE_DEVS=//p' "$ELASTIC_STATE" | head -n 1)
		rx_m=$(sed -n 's/^RX_MBPS=//p' "$ELASTIC_STATE" | head -n 1)
		cool_rem=$(sed -n 's/^COOLDOWN_REMAIN=//p' "$ELASTIC_STATE" | head -n 1)
		last_ev=$(sed -n 's/^LAST_EVENT=//p' "$ELASTIC_STATE" | head -n 1)
	else
		a_devs=$(count_active_lan_devs)
	fi
	ps w | grep -q '[e]lastic.sh daemon' && running=1

	local mwan_json
	mwan_json=$(ubus call mwan3 status '{}' 2>/dev/null || true)

	json_init
	json_add_boolean "enabled" "$e_en"
	json_add_boolean "running" "$running"
	json_add_string "mode" "$mode"
	json_add_int "extra_slots" "${extra:-1}"
	json_add_int "reserve_slots" "${reserve:-1}"
	json_add_int "dev_start" "${dev_start:-2}"
	json_add_int "bw_up_mbps" "${bw_up:-85}"
	json_add_int "bw_down_mbps" "${bw_down:-20}"
	json_add_int "cooldown_sec" "${cooldown:-300}"
	json_add_int "active_lan_devs" "${a_devs:-0}"
	json_add_int "rx_mbps" "${rx_m:-0}"
	json_add_int "cooldown_remaining" "${cool_rem:-0}"
	json_add_string "last_event" "$last_ev"

	json_add_array "slots"
	local sorted
	sorted=$(get_sorted_slots)
	local old_ifs="$IFS"
	IFS='
'
	for row in $sorted; do
		[ -n "$row" ] || continue
		local c_if c_par c_s c_w c_mac
		c_if=$(printf '%s' "$row" | awk '{print $1}')
		c_par=$(printf '%s' "$row" | awk '{print $2}')
		c_s=$(printf '%s' "$row" | awk '{print $3}')
		c_w=$(printf '%s' "$row" | awk '{print $4}')
		c_mac=$(printf '%s' "$row" | awk '{print $5}')

		local par_rmk
		par_rmk=$(uci -q get "campus_multiwan.${c_par}.remark" || echo "$c_par")
		local des
		des=$(cat "$STATE_DIR/${c_if}.desired" 2>/dev/null || echo "STANDBY")
		local blk=""
		[ -f "$STATE_DIR/${c_if}.block" ] && blk=$(cat "$STATE_DIR/${c_if}.block" 2>/dev/null | head -n 1)

		local ifj="" if_up=0 ip="" dev="" rx=0 tx=0
		ifj=$(ifstatus "$c_if" 2>/dev/null || true)
		if [ -n "$ifj" ]; then
			[ "$(printf '%s' "$ifj" | jsonfilter -e '@.up' 2>/dev/null)" = "true" ] && if_up=1
			ip=$(printf '%s' "$ifj" | jsonfilter -e '@["ipv4-address"][0].address' 2>/dev/null || true)
			dev=$(printf '%s' "$ifj" | jsonfilter -e '@.l3_device' 2>/dev/null || true)
		fi
		[ -z "$dev" ] && dev="$c_if"
		if [ -d "/sys/class/net/$dev" ]; then
			rx=$(cat "/sys/class/net/$dev/statistics/rx_bytes" 2>/dev/null || echo 0)
			tx=$(cat "/sys/class/net/$dev/statistics/tx_bytes" 2>/dev/null || echo 0)
		fi

		local auth_st="standby" auth_msg="待命中 (不占名额)" exit_ip="" isp=""
		if [ -f "$STATE_DIR/${c_if}.state" ]; then
			auth_st=$(sed -n 's/^STATUS=//p' "$STATE_DIR/${c_if}.state" | head -n 1)
			auth_msg=$(sed -n 's/^MSG=//p' "$STATE_DIR/${c_if}.state" | head -n 1)
			exit_ip=$(sed -n 's/^EXIT_IP=//p' "$STATE_DIR/${c_if}.state" | head -n 1)
			isp=$(sed -n 's/^ISP=//p' "$STATE_DIR/${c_if}.state" | head -n 1)
		fi
		[ "$des" = "STANDBY" ] && [ "$auth_st" != "online" ] && { auth_st="standby"; auth_msg="待命中 (不占名额)"; }

		local mwan_st="offline"
		if [ -n "$mwan_json" ]; then
			mwan_st=$(printf '%s' "$mwan_json" | jsonfilter -e "@.interfaces.${c_if}.status" 2>/dev/null || echo "offline")
		fi

		json_add_object ""
		json_add_string "id" "$c_if"
		json_add_string "parent" "$c_par"
		json_add_string "parent_remark" "$par_rmk"
		json_add_int "slot_idx" "${c_s:-1}"
		json_add_int "weight" "${c_w:-1}"
		json_add_string "mac" "$c_mac"
		json_add_boolean "up" "$if_up"
		json_add_string "ip" "$ip"
		json_add_string "desired" "$des"
		json_add_string "auth_status" "${auth_st:-standby}"
		json_add_string "auth_msg" "$auth_msg"
		json_add_string "exit_ip" "$exit_ip"
		json_add_string "isp" "$isp"
		json_add_string "mwan_status" "$mwan_st"
		json_add_string "rx_bytes" "${rx:-0}"
		json_add_string "tx_bytes" "${tx:-0}"
		json_add_string "block_reason" "$blk"
		json_close_object
	done
	IFS="$old_ifs"
	json_close_array
	json_dump
}

CMD="${1:-status}"
ARG2="${2:-}"

case "$CMD" in
	daemon)
		run_daemon
		;;
	status)
		emit_status
		;;
	scale_up)
		ok=0
		msg="未指定弹性槽位"
		if [ -n "$ARG2" ]; then
			if do_scale_up_one "$ARG2" 1 "手动一键扩容"; then
				ok=1
				msg="弹性槽位 ${ARG2} 已认证上线，数秒内并入负载均衡"
			else
				msg="弹性槽位 ${ARG2} 上线失败（请确认接口已获取 IP 且账号密码正确）"
			fi
		fi
		json_init
		json_add_boolean "ok" "$ok"
		json_add_string "message" "$msg"
		json_dump
		;;
	scale_down)
		ok=0
		msg="未指定弹性槽位"
		if [ -n "$ARG2" ]; then
			do_scale_down_one "$ARG2" "手动释放名额"
			ok=1
			msg="弹性槽位 ${ARG2} 已注销下线并切回待命状态"
		fi
		json_init
		json_add_boolean "ok" "$ok"
		json_add_string "message" "$msg"
		json_dump
		;;
	*)
		echo '{"ok":false,"message":"invalid elastic command"}'
		exit 1
		;;
esac
