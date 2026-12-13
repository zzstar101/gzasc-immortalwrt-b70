#!/bin/sh
# Zero-friction WireGuard Hub Client Orchestrator for HiWiFi B70
# Syncs UCI wg_easy -> /etc/config/network (wg0) + /etc/config/firewall (wg zone & forwarding)

set -e
. /lib/functions.sh

MODE_INIT="${1:-apply}"

config_load wg_easy

WG_EN="0"
WG_IF="wg0"
WG_IP="10.66.0.2/24"
WG_PRIV=""
WG_PEER_PUB=""
WG_HOST=""
WG_PORT="51820"
WG_ALLOWED="10.66.0.0/24"
WG_KEEPALIVE="25"
WG_MTU="1420"
WG_ALLOW_LAN="1"
WG_ALLOW_CAMPUS="1"

config_get WG_EN main enabled "0"
config_get WG_IF main interface "wg0"
config_get WG_IP main local_ip "10.66.0.2/24"
config_get WG_PRIV main private_key ""
config_get WG_PEER_PUB main peer_public_key ""
config_get WG_HOST main endpoint_host ""
config_get WG_PORT main endpoint_port "51820"
config_get WG_ALLOWED main allowed_ips "10.66.0.0/24"
config_get WG_KEEPALIVE main keepalive "25"
config_get WG_MTU main mtu "1420"
config_get WG_ALLOW_LAN main allow_lan "1"
config_get WG_ALLOW_CAMPUS main allow_campus "1"

# Clean previous managed wg0 interface & peer
uci -q delete "network.${WG_IF}" || true
uci -q delete "network.${WG_IF}_hub" || true

# Clean previous managed firewall zone & forwarding
uci -q delete firewall.wg_zone || true
uci -q delete firewall.wg_to_lan || true
uci -q delete firewall.lan_to_wg || true
uci -q delete firewall.wg_to_wan || true

if [ "$WG_EN" = "1" ] && [ -n "$WG_PRIV" ] && [ -n "$WG_PEER_PUB" ] && [ -n "$WG_HOST" ]; then
	# Derive public key and store back in wg_easy for UI display
	if command -v wg >/dev/null 2>&1; then
		WG_PUB=$(printf '%s' "$WG_PRIV" | wg pubkey 2>/dev/null || true)
		[ -n "$WG_PUB" ] && uci set "wg_easy.main.public_key=$WG_PUB" && uci commit wg_easy
	fi

	uci set "network.${WG_IF}=interface"
	uci set "network.${WG_IF}.proto=wireguard"
	uci set "network.${WG_IF}.private_key=$WG_PRIV"
	uci set "network.${WG_IF}.mtu=$WG_MTU"
	uci add_list "network.${WG_IF}.addresses=$WG_IP"

	uci set "network.${WG_IF}_hub=wireguard_${WG_IF}"
	uci set "network.${WG_IF}_hub.description=VPS_Hub"
	uci set "network.${WG_IF}_hub.public_key=$WG_PEER_PUB"
	uci set "network.${WG_IF}_hub.endpoint_host=$WG_HOST"
	uci set "network.${WG_IF}_hub.endpoint_port=$WG_PORT"
	uci set "network.${WG_IF}_hub.persistent_keepalive=$WG_KEEPALIVE"
	uci set "network.${WG_IF}_hub.route_allowed_ips=1"

	for cidr in $(printf '%s' "$WG_ALLOWED" | tr ',' ' '); do
		[ -n "$cidr" ] && uci add_list "network.${WG_IF}_hub.allowed_ips=$cidr"
	done

	# Firewall zone for WireGuard
	uci set firewall.wg_zone=zone
	uci set firewall.wg_zone.name='wg'
	uci set firewall.wg_zone.input='ACCEPT'
	uci set firewall.wg_zone.output='ACCEPT'
	uci set firewall.wg_zone.forward='ACCEPT'
	uci add_list "firewall.wg_zone.network=$WG_IF"

	if [ "$WG_ALLOW_LAN" = "1" ]; then
		uci set firewall.wg_to_lan=forwarding
		uci set firewall.wg_to_lan.src='wg'
		uci set firewall.wg_to_lan.dest='lan'

		uci set firewall.lan_to_wg=forwarding
		uci set firewall.lan_to_wg.src='lan'
		uci set firewall.lan_to_wg.dest='wg'
	fi

	if [ "$WG_ALLOW_CAMPUS" = "1" ]; then
		uci set firewall.wg_to_wan=forwarding
		uci set firewall.wg_to_wan.src='wg'
		uci set firewall.wg_to_wan.dest='wan'
	fi
fi

uci commit network
uci commit firewall

if [ "$MODE_INIT" != "init" ]; then
	ubus call network reload >/dev/null 2>&1 || /etc/init.d/network reload >/dev/null 2>&1 || true
	/etc/init.d/firewall reload >/dev/null 2>&1 || true
	if [ "$WG_EN" = "1" ]; then
		ifup "$WG_IF" >/dev/null 2>&1 || true
	fi
fi
