#!/bin/sh
# /usr/bin/5g-watchdog.sh
# 5GHz (mt76x2e) 驱动异常自愈看门狗

STATE=/tmp/5g-watchdog.state
LOG_TAG="5g-watchdog"
MAX_STALE=3          # 连续多少轮无增长判定异常（3 轮 × 60s = 3 分钟）

log() {
	logger -t "$LOG_TAG" "$*"
	echo "$(date '+%F %T') $*" >> /tmp/5g-watchdog.log
	if [ -f /tmp/5g-watchdog.log ]; then
		local n
		n=$(wc -l < /tmp/5g-watchdog.log 2>/dev/null || echo 0)
		if [ "$n" -gt 150 ]; then
			tail -n 100 /tmp/5g-watchdog.log > /tmp/5g-watchdog.log.tmp && mv /tmp/5g-watchdog.log.tmp /tmp/5g-watchdog.log
		fi
	fi
}

# 如果用户手动关闭了 5G，直接跳过不误触发
R1_DIS=$(uci -q get wireless.radio1.disabled || echo "0")
I1_DIS=$(uci -q get wireless.default_radio1.disabled || echo "0")
if [ "$R1_DIS" = "1" ] || [ "$I1_DIS" = "1" ]; then
	rm -f "$STATE"
	exit 0
fi

# 动态查找 5G 无线接口（按频率 >= 5000MHz 匹配，改名 SSID 也能正常工作）
find_5g_iface() {
	local d freq ssid target_ssid
	target_ssid=$(uci -q get wireless.default_radio1.ssid || echo "GZASC-Router-5G")
	for d in $(iw dev 2>/dev/null | awk '/Interface/{print $2}'); do
		freq=$(ubus call iwinfo info "{\"device\":\"$d\"}" 2>/dev/null | jsonfilter -e '@.frequency' 2>/dev/null || echo 0)
		if [ "${freq:-0}" -ge 5000 ] 2>/dev/null; then
			echo "$d"
			return 0
		fi
		ssid=$(ubus call iwinfo info "{\"device\":\"$d\"}" 2>/dev/null | jsonfilter -e '@.ssid' 2>/dev/null || true)
		if [ -n "$target_ssid" ] && [ "$ssid" = "$target_ssid" ]; then
			echo "$d"
			return 0
		fi
	done
	return 1
}

count_clients() {
	iwinfo "$1" assoclist 2>/dev/null | grep -c '^[0-9A-Fa-f][0-9A-Fa-f]:'
}

recover() {
	log "RECOVER: 检测到 5G 驱动异常，开始重载驱动"
	wifi down >/dev/null 2>&1
	sleep 3
	rmmod mt76x2e >/dev/null 2>&1
	sleep 2
	modprobe mt76x2e >/dev/null 2>&1
	sleep 4
	wifi up >/dev/null 2>&1
	sleep 12
	wifi reload radio0 >/dev/null 2>&1
	sleep 5

	IF=$(find_5g_iface)
	if [ -n "$IF" ]; then
		log "RECOVER: 完成，5G 接口=$IF 客户端=$(count_clients "$IF")"
	else
		log "RECOVER: 警告 — 重载后仍未找到 5G 接口"
	fi
	rm -f "$STATE"
}

IF=$(find_5g_iface)
if [ -z "$IF" ]; then
	log "ERROR: 找不到 5G 无线接口，跳过本轮"
	exit 0
fi

CLIENTS=$(count_clients "$IF")
RX=$(cat "/sys/class/net/$IF/statistics/rx_packets" 2>/dev/null)

if [ -z "$RX" ]; then
	log "ERROR: 读不到 $IF 的 rx_packets，跳过本轮"
	exit 0
fi

if [ "$CLIENTS" -eq 0 ]; then
	rm -f "$STATE"
	exit 0
fi

PREV_RX=$(cut -d' ' -f1 "$STATE" 2>/dev/null)
PREV_STALE=$(cut -d' ' -f2 "$STATE" 2>/dev/null)
[ -z "$PREV_STALE" ] && PREV_STALE=0

if [ "$RX" = "$PREV_RX" ]; then
	STALE=$((PREV_STALE + 1))
	log "WARN: $IF 有 $CLIENTS 个客户端但 rx_packets 未增长（$STALE/$MAX_STALE）"
else
	STALE=0
fi

if [ "$STALE" -ge "$MAX_STALE" ]; then
	recover
	exit 0
fi

echo "$RX $STALE" > "$STATE"
