#!/bin/sh
# HiWiFi B70 SmartDNS + Anti-AD Orchestrator (reboot-safe persistent rules + RAM metadata)
# Usage: dns_sync.sh <apply|init|boot|update_rules>

. /lib/functions.sh

MODE="${1:-apply}"
TMP_DIR="/tmp/b70-dns"
ETC_DIR="/etc/b70-dns"
AD_CONF="$ETC_DIR/anti-ad.conf"
AD_GZ="$ETC_DIR/anti-ad.conf.gz"
CUSTOM_RULES="$ETC_DIR/custom-rules.conf"
EMPTY_RESOLV="$ETC_DIR/empty.resolv"
META_FILE="$TMP_DIR/meta"
SMART_CUSTOM="/etc/smartdns/custom.conf"

mkdir -p "$TMP_DIR" "$ETC_DIR" /etc/smartdns

LOG() {
	logger -t b70-dns "$*"
}

update_meta() {
	local cnt=0 ts=0
	if [ -f "$AD_CONF" ]; then
		cnt=$(grep -c '^address /' "$AD_CONF" 2>/dev/null || echo 0)
		ts=$(date -r "$AD_CONF" +%s 2>/dev/null || date +%s)
	elif [ -f "$AD_GZ" ]; then
		cnt=$(zcat "$AD_GZ" 2>/dev/null | grep -c '^address /' || echo 0)
		ts=$(date -r "$AD_GZ" +%s 2>/dev/null || date +%s)
	fi
	{
		printf 'RULES=%s\n' "$cnt"
		printf 'UPDATED=%s\n' "$ts"
	} > "$META_FILE.tmp" && mv "$META_FILE.tmp" "$META_FILE"
}

restore_cached_adblock() {
	if [ ! -f "$AD_CONF" ] && [ -f "$AD_GZ" ]; then
		zcat "$AD_GZ" > "$AD_CONF.tmp" 2>/dev/null && mv "$AD_CONF.tmp" "$AD_CONF" || rm -f "$AD_CONF.tmp"
	fi
	[ -f "$AD_CONF" ] || : > "$AD_CONF"
	[ -f "$EMPTY_RESOLV" ] || : > "$EMPTY_RESOLV"
	[ -f "$CUSTOM_RULES" ] || : > "$CUSTOM_RULES"
	update_meta
}

do_boot() {
	restore_cached_adblock
	build_custom_rules
	return 0
}

do_update_rules() {
	local primary_url
	primary_url=$(uci -q get b70_dns.main.adblock_url || echo "https://anti-ad.net/anti-ad-for-smartdns.conf")
	local urls="$primary_url https://adrules.top/smart-dns.conf"
	local raw="$TMP_DIR/anti-ad.raw"
	local clean="$TMP_DIR/anti-ad.clean"
	local ok=0

	for u in $urls; do
		rm -f "$raw" "$clean"
		if curl -fsSL --connect-timeout 8 -m 35 --retry 1 "$u" -o "$raw" 2>/dev/null; then
			# Strip comments/blanks and keep only valid SmartDNS address rules
			grep -E '^address /[A-Za-z0-9._-]+/#' "$raw" > "$clean" 2>/dev/null || true
			local lines
			lines=$(wc -l < "$clean" 2>/dev/null || echo 0)
			if [ "${lines:-0}" -ge 1000 ]; then
				mv "$clean" "$AD_CONF"
				gzip -c "$AD_CONF" > "$AD_GZ.tmp" 2>/dev/null && mv "$AD_GZ.tmp" "$AD_GZ" || rm -f "$AD_GZ.tmp"
				rm -f "$raw"
				update_meta
				LOG "Updated Anti-AD rules from $u ($lines entries)"
				ok=1
				break
			fi
		fi
	done
	rm -f "$raw" "$clean"
	if [ "$ok" = "1" ]; then
		do_apply "apply"
		return 0
	fi
	return 1
}

build_custom_rules() {
	: > "$CUSTOM_RULES.tmp"
	emit_bl() {
		local d
		d=$(printf '%s' "$1" | tr -d ' \t\r\n')
		[ -n "$d" ] && printf 'address /%s/#\n' "$d" >> "$CUSTOM_RULES.tmp"
	}
	emit_wl() {
		local d
		d=$(printf '%s' "$1" | tr -d ' \t\r\n')
		[ -n "$d" ] && printf 'address /%s/-\n' "$d" >> "$CUSTOM_RULES.tmp"
	}
	config_load b70_dns
	config_list_foreach main blacklist emit_bl
	config_list_foreach main whitelist emit_wl
	mv "$CUSTOM_RULES.tmp" "$CUSTOM_RULES"
}

manage_dns_hijack() {
	local hijack="$1"
	local changed=0
	if [ "$hijack" = "1" ]; then
		if [ "$(uci -q get firewall.b70_dns_hijack.enabled)" != "1" ]; then
			uci set firewall.b70_dns_hijack=redirect
			uci set firewall.b70_dns_hijack.name='B70-DNS-Redirect'
			uci set firewall.b70_dns_hijack.src='lan'
			uci set firewall.b70_dns_hijack.src_dport='53'
			uci set firewall.b70_dns_hijack.proto='tcp udp'
			uci set firewall.b70_dns_hijack.target='DNAT'
			uci set firewall.b70_dns_hijack.dest_port='53'
			uci set firewall.b70_dns_hijack.enabled='1'
			changed=1
		fi
	else
		if uci -q get firewall.b70_dns_hijack >/dev/null 2>&1; then
			uci -q delete firewall.b70_dns_hijack || true
			changed=1
		fi
	fi
	if [ "$changed" = "1" ]; then
		uci commit firewall
		[ "$MODE" != "init" ] && /etc/init.d/firewall reload >/dev/null 2>&1 || true
	fi
}

manage_cron() {
	local ad_en="$1"
	mkdir -p /etc/crontabs
	touch /etc/crontabs/root
	grep -v 'campus-multiwan/dns_sync.sh' /etc/crontabs/root > /tmp/crontab.dns.tmp 2>/dev/null || true
	if [ "$ad_en" = "1" ]; then
		printf '30 4 * * 0 /usr/libexec/campus-multiwan/dns_sync.sh update_rules >/dev/null 2>&1\n' >> /tmp/crontab.dns.tmp
	fi
	mv /tmp/crontab.dns.tmp /etc/crontabs/root
	[ "$MODE" != "init" ] && /etc/init.d/cron reload >/dev/null 2>&1 || true
}

do_apply() {
	local run_mode="${1:-apply}"
	local en ad spd exp pref csz ipv4 hijack
	en=$(uci -q get b70_dns.main.enabled || echo "1")
	ad=$(uci -q get b70_dns.main.adblock || echo "1")
	spd=$(uci -q get b70_dns.main.speed_mode || echo "none")
	exp=$(uci -q get b70_dns.main.serve_expired || echo "1")
	pref=$(uci -q get b70_dns.main.prefetch || echo "1")
	csz=$(uci -q get b70_dns.main.cache_size || echo "8192")
	ipv4=$(uci -q get b70_dns.main.force_ipv4 || echo "1")
	hijack=$(uci -q get b70_dns.main.dns_hijack || echo "0")

	restore_cached_adblock
	build_custom_rules
	manage_cron "$ad"
	manage_dns_hijack "$hijack"

	if [ "$en" != "1" ]; then
		uci set smartdns.@smartdns[0].enabled='0' 2>/dev/null || true
		uci commit smartdns 2>/dev/null || true
		uci set dhcp.@dnsmasq[0].cachesize='4096'
		uci set dhcp.@dnsmasq[0].noresolv='0'
		uci set dhcp.@dnsmasq[0].resolvfile='/tmp/resolv.conf.d/resolv.conf.auto'
		uci -q delete dhcp.@dnsmasq[0].server || true
		uci commit dhcp
		if [ "$run_mode" != "init" ]; then
			[ -x /etc/init.d/smartdns ] && /etc/init.d/smartdns stop >/dev/null 2>&1 || true
			[ -x /etc/init.d/smartdns ] && /etc/init.d/smartdns disable >/dev/null 2>&1 || true
			/etc/init.d/dnsmasq restart >/dev/null 2>&1 || true
		fi
		return 0
	fi

	# Create persistent empty resolv-file to block plaintext ISP UDP:53 injection
	: > "$EMPTY_RESOLV"

	local resp_mode="fastest-response"
	[ "$spd" != "none" ] && resp_mode="first-ping"

	# Generate clean /etc/smartdns/custom.conf (100% encrypted DoH/DoT, persistent paths, reboot-safe)
	{
		printf '# Auto-generated by HiWiFi B70 Control Center\n'
		printf 'resolv-file %s\n' "$EMPTY_RESOLV"
		printf 'server-https https://223.5.5.5/dns-query -host-name dns.alidns.com\n'
		printf 'server-https https://223.6.6.6/dns-query -host-name dns.alidns.com\n'
		printf 'server-https https://1.12.12.12/dns-query -host-name doh.pub\n'
		printf 'server-https https://120.53.53.53/dns-query -host-name doh.pub\n'
		printf 'server-tls 223.5.5.5 -host-name dns.alidns.com\n'
		printf 'server-tls 1.12.12.12 -host-name dot.pub\n'
		printf 'response-mode %s\n' "$resp_mode"
		printf 'rr-ttl-min 60\n'
		printf 'rr-ttl-max 86400\n'
		printf 'serve-expired-ttl 86400\n'
		printf 'max-query-limit 0\n'
		printf 'log-file /tmp/smartdns.log\n'
		printf 'log-level error\n'
		printf 'log-size 64k\n'
		printf 'log-num 1\n'
		if [ "$ad" = "1" ] && [ -f "$AD_CONF" ]; then
			printf 'conf-file %s\n' "$AD_CONF"
		fi
		if [ -f "$CUSTOM_RULES" ]; then
			printf 'conf-file %s\n' "$CUSTOM_RULES"
		fi
	} > "$SMART_CUSTOM"

	# Configure SmartDNS UCI cleanly
	uci -q get smartdns.@smartdns[0] >/dev/null 2>&1 || uci add smartdns smartdns >/dev/null
	uci set smartdns.@smartdns[0].enabled='1'
	uci set smartdns.@smartdns[0].server_name='HiWiFi-B70'
	uci set smartdns.@smartdns[0].port='6053'
	uci set smartdns.@smartdns[0].auto_set_dnsmasq='1'
	uci set smartdns.@smartdns[0].cache_size="${csz:-8192}"
	uci set smartdns.@smartdns[0].cache_persist='0'
	uci set smartdns.@smartdns[0].prefetch_domain="${pref:-1}"
	uci set smartdns.@smartdns[0].serve_expired="${exp:-1}"
	uci set smartdns.@smartdns[0].force_aaaa_soa="${ipv4:-1}"
	uci set smartdns.@smartdns[0].speed_check_mode="${spd:-none}"
	uci set smartdns.@smartdns[0].seconddns_enabled='0'
	uci set smartdns.@smartdns[0].coredump='0'
	uci commit smartdns

	# Disable dnsmasq double-cache & point resolvfile to empty.resolv so /etc/init.d/smartdns NEVER injects ISP UDP:53
	uci set dhcp.@dnsmasq[0].cachesize='0'
	uci set dhcp.@dnsmasq[0].resolvfile="$EMPTY_RESOLV"
	uci set dhcp.@dnsmasq[0].filter_aaaa="${ipv4:-1}"
	uci commit dhcp

	if [ "$run_mode" != "init" ] && [ -x /etc/init.d/smartdns ]; then
		[ -x /etc/init.d/b70-dns-prep ] && /etc/init.d/b70-dns-prep enable >/dev/null 2>&1 || true
		/etc/init.d/smartdns enable >/dev/null 2>&1 || true
		/etc/init.d/smartdns restart >/dev/null 2>&1 || true
		sleep 1
		# Safety check: verify smartdns is running; if not, restore dnsmasq fallback immediately
		if ! pidof smartdns >/dev/null 2>&1; then
			LOG "ERROR: smartdns failed to start, rolling back dnsmasq"
			uci set dhcp.@dnsmasq[0].noresolv='0'
			uci set dhcp.@dnsmasq[0].cachesize='4096'
			uci -q delete dhcp.@dnsmasq[0].server || true
			uci commit dhcp
			/etc/init.d/dnsmasq restart >/dev/null 2>&1 || true
			return 1
		fi
		/etc/init.d/dnsmasq restart >/dev/null 2>&1 || true
	fi
	return 0
}

case "$MODE" in
	init)
		do_apply "init"
		;;
	boot)
		do_boot
		;;
	update_rules)
		do_update_rules
		;;
	*)
		do_apply "apply"
		;;
esac
