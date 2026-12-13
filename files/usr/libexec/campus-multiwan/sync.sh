#!/bin/sh
# Campus Multi-WAN Orchestrator: syncs UCI campus_multiwan -> network, firewall, mwan3, cron
# Supports zero-flicker per-account Elastic Standby macvlan slots (wane1, vwan1e1, ...).

set -e

. /lib/functions.sh

MODE_INIT="${1:-apply}"
STATE_DIR="/tmp/campus-multiwan"
ELASTIC_MAP="$STATE_DIR/elastic.map"
LOG() { logger -t campus-multiwan "sync: $*"; }

mkdir -p "$STATE_DIR"
config_load campus_multiwan

GLOBAL_ENABLED="1"
LB_MODE="aggregate"
STICKY_TIMEOUT="600"
AUTO_OFFLOAD="1"
CHECK_INTERVAL="2"
TRACK_IPS=""

ELASTIC_EN="0"
ELASTIC_EXTRA="1"

config_get GLOBAL_ENABLED main enabled "1"
config_get LB_MODE main mode "aggregate"
config_get STICKY_TIMEOUT main sticky_timeout "600"
config_get AUTO_OFFLOAD main auto_offload "1"
config_get CHECK_INTERVAL main check_interval "2"
config_get ELASTIC_EN elastic enabled "0"
config_get ELASTIC_EXTRA elastic extra_slots "1"
add_track_ip() { TRACK_IPS="${TRACK_IPS} $1"; }
config_list_foreach main track_ip add_track_ip
[ -z "$TRACK_IPS" ] && TRACK_IPS="223.5.5.5 119.29.29.29"

# If elastic mode is being disabled during live apply, gracefully log out active elastic slots first
if [ "$MODE_INIT" != "init" ] && [ "$ELASTIC_EN" != "1" ] && [ -f "$ELASTIC_MAP" ]; then
	while read -r e_if _rest; do
		[ -n "$e_if" ] || continue
		if [ "$(cat "$STATE_DIR/${e_if}.desired" 2>/dev/null || echo STANDBY)" = "ACTIVE" ]; then
			printf 'STANDBY\n' > "$STATE_DIR/${e_if}.desired"
			/usr/libexec/campus-multiwan/auth.sh logout "$e_if" >/dev/null 2>&1 || true
		fi
		rm -f "$STATE_DIR/${e_if}.desired" "$STATE_DIR/${e_if}.state"
	done < "$ELASTIC_MAP"
fi

# 1. Clean previously managed vwan* and elastic (*e[1-9]) devices/interfaces from network
for sec in $(uci -q show network | sed -En 's/^network\.((vwan[0-9a-zA-Z_]*)|(wane[0-9]+))=interface/\1/p'); do
	uci -q delete "network.$sec" || true
done
for sec in $(uci -q show network | sed -En 's/^network\.(dev_(vwan[0-9a-zA-Z_]*|wane[0-9]+))=device/\1/p'); do
	uci -q delete "network.$sec" || true
done

ACTIVE_LINES=""
ACTIVE_COUNT=0
METRIC=10
: > "$ELASTIC_MAP.tmp"

# Find wan firewall zone section index
WAN_ZONE=""
for z in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='wan'/\1/p"); do
	WAN_ZONE="$z"
	break
done

# Reset wan zone network list to base wan + wan6 before adding active vwan* / elastic slots
if [ -n "$WAN_ZONE" ]; then
	uci -q delete "firewall.$WAN_ZONE.network" || true
	uci add_list "firewall.$WAN_ZONE.network=wan"
	uci add_list "firewall.$WAN_ZONE.network=wan6"
fi

# Deterministic collision-free LAA unicast MAC for elastic slot s (1..2) derived from parent/wan MAC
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

add_macvlan_iface() {
	local iface="$1"
	local mac="$2"
	local dev_sec="dev_${iface}"
	uci set "network.${dev_sec}=device"
	uci set "network.${dev_sec}.name=$iface"
	uci set "network.${dev_sec}.type=macvlan"
	uci set "network.${dev_sec}.ifname=wan"
	uci set "network.${dev_sec}.mode=bridge"
	[ -n "$mac" ] && uci set "network.${dev_sec}.macaddr=$mac"

	uci set "network.${iface}=interface"
	uci set "network.${iface}.device=$iface"
	uci set "network.${iface}.proto=dhcp"
	uci set "network.${iface}.peerdns=0"
	uci set "network.${iface}.defaultroute=1"
	uci set "network.${iface}.metric=$METRIC"

	if [ -n "$WAN_ZONE" ]; then
		uci add_list "firewall.${WAN_ZONE}.network=$iface"
	fi

	ACTIVE_LINES="${ACTIVE_LINES} $iface"
	ACTIVE_COUNT=$((ACTIVE_COUNT + 1))
	METRIC=$((METRIC + 10))
}

setup_elastic_children() {
	local parent="$1"
	local parent_mac="$2"
	local parent_weight="$3"
	[ "$GLOBAL_ENABLED" = "1" ] || return 0
	[ "$ELASTIC_EN" = "1" ] || return 0
	local max_s="${ELASTIC_EXTRA:-1}"
	[ "$max_s" -gt 2 ] 2>/dev/null && max_s=2
	[ "$max_s" -lt 1 ] 2>/dev/null && return 0

	local s=1
	while [ "$s" -le "$max_s" ]; do
		local child="${parent}e${s}"
		local cmac
		cmac=$(derive_elastic_mac "$parent_mac" "$s")
		add_macvlan_iface "$child" "$cmac"
		printf '%s %s %s %s %s\n' "$child" "$parent" "$s" "${parent_weight:-1}" "$cmac" >> "$ELASTIC_MAP.tmp"
		# Default newly created elastic slot to STANDBY (never consume campus quota on boot)
		if [ ! -f "$STATE_DIR/${child}.desired" ]; then
			printf 'STANDBY\n' > "$STATE_DIR/${child}.desired"
		fi
		s=$((s + 1))
	done
}

setup_line() {
	local sec="$1"
	local en is_pri mac weight
	config_get en "$sec" enabled "0"
	config_get is_pri "$sec" is_primary "0"
	config_get mac "$sec" macaddr ""
	config_get weight "$sec" weight "1"

	[ "$GLOBAL_ENABLED" = "1" ] || {
		[ "$is_pri" = "1" ] && {
			ACTIVE_LINES="wan"
			ACTIVE_COUNT=1
		}
		return 0
	}

	[ "$en" = "1" ] || return 0

	if [ "$is_pri" = "1" ] || [ "$sec" = "wan" ]; then
		uci set "network.wan.metric=$METRIC"
		if [ -n "$mac" ]; then
			local wan_dev_sec=""
			for d in $(uci -q show network | sed -n "s/^network\.\([^.]*\)\.name='wan'/\1/p"); do
				wan_dev_sec="$d"
				break
			done
			if [ -n "$wan_dev_sec" ]; then
				uci set "network.$wan_dev_sec.macaddr=$mac"
			fi
		fi
		ACTIVE_LINES="${ACTIVE_LINES} wan"
		ACTIVE_COUNT=$((ACTIVE_COUNT + 1))
		METRIC=$((METRIC + 10))
		setup_elastic_children "wan" "$mac" "$weight"
		return 0
	fi

	add_macvlan_iface "$sec" "$mac"
	setup_elastic_children "$sec" "$mac" "$weight"
}

config_foreach setup_line line
mv "$ELASTIC_MAP.tmp" "$ELASTIC_MAP"

# Always ensure primary wan has a metric & all-CPU RPS packet steering is enabled
uci -q get network.wan.metric >/dev/null || uci set network.wan.metric='10'
uci set network.globals.packet_steering='2'
uci set network.globals.steering_flows='512'
uci commit network

# 2. Smart Offloading:
#    - Multi-WAN (>=2 lines): Linux 6.12 Software Flow Offloading ON + HW PPE OFF (preserves mwan3/macvlan + cuts softirq)
#    - Single-WAN (1 line): Full Hardware Flow Offloading ON
if [ "$AUTO_OFFLOAD" = "1" ]; then
	if [ "$GLOBAL_ENABLED" = "1" ] && [ "$ACTIVE_COUNT" -ge 2 ]; then
		uci set firewall.@defaults[0].flow_offloading='1'
		uci set firewall.@defaults[0].flow_offloading_hw='0'
	else
		uci set firewall.@defaults[0].flow_offloading='1'
		uci set firewall.@defaults[0].flow_offloading_hw='1'
	fi
fi
uci commit firewall

# Helper to look up weight for base or elastic interface
get_iface_weight() {
	local iface="$1"
	local w
	w=$(uci -q get "campus_multiwan.$iface.weight" || true)
	if [ -z "$w" ] && [ -f "$ELASTIC_MAP" ]; then
		w=$(awk -v k="$iface" '$1 == k { print $4; exit }' "$ELASTIC_MAP" 2>/dev/null || true)
	fi
	[ "${w:-0}" -lt 1 ] 2>/dev/null && w=1
	printf '%s' "$w"
}

# 3. Generate clean, MT7621-optimized /etc/config/mwan3
if [ -x /usr/sbin/mwan3 ]; then
	cat > /etc/config/mwan3 << 'EOF'
config globals 'globals'
	option mmx_mask '0x3F00'
	option rtmon_interval '5'
EOF

	for iface in $ACTIVE_LINES; do
		w=$(get_iface_weight "$iface")
		{
			printf "\nconfig interface '%s'\n" "$iface"
			printf "\toption enabled '1'\n"
			if [ -f "$ELASTIC_MAP" ] && grep -q "^${iface} " "$ELASTIC_MAP" 2>/dev/null; then
				printf "\toption initial_state 'offline'\n"
			fi
			printf "\toption family 'ipv4'\n"
			printf "\toption track_method 'ping'\n"
			for tip in $TRACK_IPS; do
				printf "\tlist track_ip '%s'\n" "$tip"
			done
			printf "\toption reliability '1'\n"
			printf "\toption count '1'\n"
			printf "\toption size '56'\n"
			printf "\toption max_ttl '60'\n"
			printf "\toption timeout '3'\n"
			printf "\toption interval '10'\n"
			printf "\toption failure_interval '4'\n"
			printf "\toption recovery_interval '3'\n"
			printf "\toption down '3'\n"
			printf "\toption up '2'\n"

			printf "\nconfig member '%s_m1'\n" "$iface"
			printf "\toption interface '%s'\n" "$iface"
			printf "\toption metric '1'\n"
			printf "\toption weight '%s'\n" "$w"
		} >> /etc/config/mwan3
	done

	{
		printf "\nconfig policy 'balanced'\n"
		for iface in $ACTIVE_LINES; do
			printf "\tlist use_member '%s_m1'\n" "$iface"
		done
		printf "\toption last_resort 'default'\n"

		printf "\nconfig rule 'campus_intranet'\n"
		printf "\toption dest_ip '10.0.0.0/8'\n"
		printf "\toption family 'ipv4'\n"
		printf "\toption use_policy 'default'\n"

		printf "\nconfig rule 'vpn_cgnat'\n"
		printf "\toption dest_ip '100.64.0.0/10'\n"
		printf "\toption family 'ipv4'\n"
		printf "\toption use_policy 'default'\n"

		wg_host=$(uci -q get wg_easy.main.endpoint_host || true)
		case "$wg_host" in
			[0-9]*.[0-9]*.[0-9]*.[0-9]*)
				printf "\nconfig rule 'wg_endpoint_pin'\n"
				printf "\toption dest_ip '%s/32'\n" "$wg_host"
				printf "\toption family 'ipv4'\n"
				printf "\toption use_policy 'default'\n"
				;;
		esac

		if [ "$LB_MODE" = "sticky" ]; then
			printf "\nconfig rule 'default_rule_v4'\n"
			printf "\toption dest_ip '0.0.0.0/0'\n"
			printf "\toption family 'ipv4'\n"
			printf "\toption sticky '1'\n"
			printf "\toption timeout '%s'\n" "$STICKY_TIMEOUT"
			printf "\toption use_policy 'balanced'\n"
		else
			printf "\nconfig rule 'default_rule_v4'\n"
			printf "\toption dest_ip '0.0.0.0/0'\n"
			printf "\toption family 'ipv4'\n"
			printf "\toption sticky '0'\n"
			printf "\toption use_policy 'balanced'\n"
		fi
	} >> /etc/config/mwan3
fi

# 4. Update crontab cleanly (preserve 5g-watchdog.sh & dns_sync.sh, manage campus keepalive)
mkdir -p /etc/crontabs
touch /etc/crontabs/root
grep -v 'campus-multiwan/auth.sh' /etc/crontabs/root > /tmp/crontab.campus.tmp 2>/dev/null || true
if [ "$GLOBAL_ENABLED" = "1" ] && [ "${CHECK_INTERVAL:-0}" -ge 1 ] 2>/dev/null; then
	printf '*/%s * * * * /usr/libexec/campus-multiwan/auth.sh keepalive >/dev/null 2>&1\n' "$CHECK_INTERVAL" >> /tmp/crontab.campus.tmp
fi
mv /tmp/crontab.campus.tmp /etc/crontabs/root

# 5. Apply services (skip live reload during uci-defaults first-boot init)
if [ "$MODE_INIT" != "init" ]; then
	LOG "Applying network ($ACTIVE_COUNT total interfaces), firewall, mwan3, cron"
	ubus call network reload >/dev/null 2>&1 || /etc/init.d/network reload >/dev/null 2>&1 || true
	/etc/init.d/firewall reload >/dev/null 2>&1 || true
	if [ -x /etc/init.d/mwan3 ]; then
		if [ "$GLOBAL_ENABLED" = "1" ] && [ "$ACTIVE_COUNT" -ge 2 ]; then
			/etc/init.d/mwan3 enable >/dev/null 2>&1 || true
			/etc/init.d/mwan3 stop >/dev/null 2>&1 || true
			sleep 1
			killall mwan3rtmon mwan3track >/dev/null 2>&1 || true
			/etc/init.d/mwan3 start >/dev/null 2>&1 || true
		else
			/etc/init.d/mwan3 stop >/dev/null 2>&1 || true
			killall mwan3rtmon mwan3track >/dev/null 2>&1 || true
			/etc/init.d/mwan3 disable >/dev/null 2>&1 || true
		fi
	fi
	/etc/init.d/packet_steering reload >/dev/null 2>&1 || true
	/etc/init.d/cron reload >/dev/null 2>&1 || true
	if [ -x /etc/init.d/campus-elastic ]; then
		if [ "$GLOBAL_ENABLED" = "1" ] && [ "$ELASTIC_EN" = "1" ]; then
			/etc/init.d/campus-elastic enable >/dev/null 2>&1 || true
			/etc/init.d/campus-elastic restart >/dev/null 2>&1 || true
		else
			/etc/init.d/campus-elastic stop >/dev/null 2>&1 || true
			/etc/init.d/campus-elastic disable >/dev/null 2>&1 || true
		fi
	fi
	( sleep 4; /usr/libexec/campus-multiwan/auth.sh keepalive ) </dev/null >/dev/null 2>&1 &
else
	if [ -x /etc/init.d/mwan3 ]; then
		if [ "$GLOBAL_ENABLED" = "1" ] && [ "$ACTIVE_COUNT" -ge 2 ]; then
			/etc/init.d/mwan3 enable >/dev/null 2>&1 || true
		else
			/etc/init.d/mwan3 disable >/dev/null 2>&1 || true
		fi
	fi
	if [ -x /etc/init.d/campus-elastic ]; then
		if [ "$GLOBAL_ENABLED" = "1" ] && [ "$ELASTIC_EN" = "1" ]; then
			/etc/init.d/campus-elastic enable >/dev/null 2>&1 || true
		else
			/etc/init.d/campus-elastic disable >/dev/null 2>&1 || true
		fi
	fi
fi
