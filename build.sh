#!/usr/bin/env bash
# Reproducible ImmortalWrt 25.12.2 ImageBuilder script for HiWiFi B70 (hiwifi_hc5962)
# Works on Linux, WSL2, and GitHub Actions.
# Usage:
#   ./build.sh                    # Uses cached $IB_DIR or auto-downloads ImageBuilder
#   IB_DIR=/root/ib ./build.sh    # Reuse an existing local ImageBuilder directory
set -euo pipefail
# Strip Windows/WSL2 PATH entries with spaces that break OpenWrt host find -execdir
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
IMMORTALWRT_VER="${IMMORTALWRT_VER:-25.12.2}"
IB_TAR="immortalwrt-imagebuilder-${IMMORTALWRT_VER}-ramips-mt7621.Linux-x86_64.tar.zst"
IB_URL="https://downloads.immortalwrt.org/releases/${IMMORTALWRT_VER}/targets/ramips/mt7621/${IB_TAR}"
IB_DIR="${IB_DIR:-$SCRIPT_DIR/.imagebuilder}"
STAGE_FILES="${STAGE_FILES:-/tmp/gzasc_b70_files_stage}"
OUT_DIR="${OUT_DIR:-$SCRIPT_DIR/output}"
PROFILE="${PROFILE:-hiwifi_hc5962}"

echo "=== [1/5] Preparing ImmortalWrt ${IMMORTALWRT_VER} ImageBuilder ==="
if [ ! -f "$IB_DIR/Makefile" ]; then
	mkdir -p "$IB_DIR"
	if [ ! -f "$SCRIPT_DIR/$IB_TAR" ]; then
		echo "Downloading $IB_URL ..."
		curl -fL --retry 3 -o "$SCRIPT_DIR/$IB_TAR" "$IB_URL"
	fi
	echo "Extracting $IB_TAR into $IB_DIR ..."
	tar --zstd -xf "$SCRIPT_DIR/$IB_TAR" --strip-components=1 -C "$IB_DIR"
fi

echo "=== [2/5] Staging overlay files with clean LF endings & POSIX permissions ==="
rm -rf "$STAGE_FILES"
cp -a "$SCRIPT_DIR/files" "$STAGE_FILES"
mkdir -p "$OUT_DIR"

# Normalize CRLF -> LF on text scripts/configs (skip binary assets if any)
find "$STAGE_FILES" -type f ! -name '*.png' ! -name '*.jpg' ! -name '*.ico' -exec sed -i 's/\r$//' {} +
find "$STAGE_FILES" -type d -exec chmod 755 {} +
find "$STAGE_FILES" -type f -exec chmod 644 {} +
chmod 600 "$STAGE_FILES/etc/config/campus_multiwan" "$STAGE_FILES/etc/config/wg_easy"

EXEC_SCRIPTS=(
	"$STAGE_FILES/usr/bin/5g-watchdog.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/rsa_encrypt.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/auth.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/account_info.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/dns_sync.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/elastic.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/sync.sh"
	"$STAGE_FILES/usr/libexec/campus-multiwan/wg_sync.sh"
	"$STAGE_FILES/usr/libexec/rpcd/campus_multiwan"
	"$STAGE_FILES/etc/init.d/b70-dns-prep"
	"$STAGE_FILES/etc/init.d/campus-elastic"
	"$STAGE_FILES/etc/hotplug.d/iface/95-campus-multiwan"
	"$STAGE_FILES/etc/mwan3.user"
	"$STAGE_FILES/etc/uci-defaults/35_luci-theme-neo"
	"$STAGE_FILES/etc/uci-defaults/zz-99-b70-custom-init"
)

chmod 755 "${EXEC_SCRIPTS[@]}"

echo "=== [3/5] Syntax verifying all shell scripts ==="
for f in "${EXEC_SCRIPTS[@]}"; do
	sh -n "$f"
done

echo "=== [4/5] Building ImmortalWrt ${IMMORTALWRT_VER} image for ${PROFILE} ==="
PACKAGES="luci luci-i18n-base-zh-cn luci-i18n-firewall-zh-cn luci-i18n-package-manager-zh-cn"
PACKAGES="$PACKAGES luci-app-attendedsysupgrade luci-i18n-attendedsysupgrade-zh-cn"
PACKAGES="$PACKAGES kmod-macvlan mwan3 luci-app-mwan3 luci-i18n-mwan3-zh-cn kmod-nft-fullcone ip-tiny"
PACKAGES="$PACKAGES curl openssl-util"
PACKAGES="$PACKAGES kmod-wireguard wireguard-tools luci-proto-wireguard rpcd-mod-wireguard"
PACKAGES="$PACKAGES smartdns sqm-scripts kmod-sched-cake etherwake"

OUT_STAGE="/tmp/gzasc_b70_out_stage"
rm -rf "$OUT_STAGE"
mkdir -p "$OUT_STAGE"

(
	cd "$IB_DIR"
	make image \
		PROFILE="$PROFILE" \
		PACKAGES="$PACKAGES" \
		FILES="$STAGE_FILES" \
		BIN_DIR="$OUT_STAGE"
)

echo "=== [5/5] Copying build artifacts & verifying ==="
rm -rf "$OUT_DIR"/*
cp -a "$OUT_STAGE"/* "$OUT_DIR"/
ls -lh "$OUT_DIR"
(cd "$OUT_DIR" && sha256sum *.bin 2>/dev/null || true)
echo "BUILD_COMPLETE"
