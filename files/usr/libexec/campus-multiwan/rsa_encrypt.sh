#!/bin/sh
# Pure POSIX sh + OpenSSL textbook raw RSA for Ruijie ePortal
# Matches security.js RSAUtils.encryptedString(key, (pwd + ">" + mac).reverse())
# Usage: rsa_encrypt.sh <plaintext> <exp_hex> <mod_hex>

set -eu

PLAINTEXT="${1:-}"
EXP_HEX="${2:-10001}"
MOD_HEX="${3:-}"

[ -n "$PLAINTEXT" ] && [ -n "$MOD_HEX" ] || {
	echo "Usage: $0 <plaintext> <exp_hex> <mod_hex>" >&2
	exit 1
}

# Normalize hex to lowercase, strip any whitespace/CR, even length
MOD_HEX=$(printf '%s' "$MOD_HEX" | tr 'A-F' 'a-f' | tr -cd '0-9a-f' | sed 's/^0*//')
[ $(( ${#MOD_HEX} % 2 )) -eq 1 ] && MOD_HEX="0$MOD_HEX"
EXP_HEX=$(printf '%s' "$EXP_HEX" | tr 'A-F' 'a-f' | tr -cd '0-9a-f' | sed 's/^0*//')
[ $(( ${#EXP_HEX} % 2 )) -eq 1 ] && EXP_HEX="0$EXP_HEX"

MOD_BYTES=$(( ${#MOD_HEX} / 2 ))
PT_LEN=${#PLAINTEXT}

if [ "$PT_LEN" -ge "$MOD_BYTES" ]; then
	echo "Plaintext too long for modulus" >&2
	exit 1
fi

TMPDIR="/tmp/campus-rsa.$$"
mkdir -p "$TMPDIR"
trap 'rm -rf "$TMPDIR"' EXIT INT TERM

# Encode ASN.1 DER length in hex for lengths < 65536
der_len_hex() {
	local n="$1"
	if [ "$n" -lt 128 ]; then
		printf '%02x' "$n"
	elif [ "$n" -lt 256 ]; then
		printf '81%02x' "$n"
	else
		printf '82%04x' "$n"
	fi
}

# Encode ASN.1 unsigned INTEGER from even-length hex string
der_int_hex() {
	local h="$1"
	local first_byte="${h%${h#??}}"
	local first_val=$((0x$first_byte))
	if [ "$first_val" -ge 128 ]; then
		h="00$h"
	fi
	local len=$(( ${#h} / 2 ))
	printf '02%s%s' "$(der_len_hex "$len")" "$h"
}

# Build ASN.1 SubjectPublicKeyInfo DER for RSA (N, E)
INT_N=$(der_int_hex "$MOD_HEX")
INT_E=$(der_int_hex "$EXP_HEX")
RSAPUB_BODY="${INT_N}${INT_E}"
RSAPUB_SEQ="30$(der_len_hex $(( ${#RSAPUB_BODY} / 2 )))${RSAPUB_BODY}"
BITSTR_BODY="00${RSAPUB_SEQ}"
BITSTR="03$(der_len_hex $(( ${#BITSTR_BODY} / 2 )))${BITSTR_BODY}"
# AlgorithmIdentifier: SEQUENCE { OID rsaEncryption (1.2.840.113549.1.1.1), NULL }
ALGID="300d06092a864886f70d0101010500"
SPKI_BODY="${ALGID}${BITSTR}"
SPKI="30$(der_len_hex $(( ${#SPKI_BODY} / 2 )))${SPKI_BODY}"

# Write raw DER bytes using octal escapes (100% locale-independent, BusyBox ash + GNU sh compatible)
OCT_FMT=$(printf '%s\n' "$SPKI" | awk '{
	s = tolower($0)
	out = ""
	for (i = 1; i <= length(s); i += 2) {
		v = (index("0123456789abcdef", substr(s, i, 1)) - 1) * 16 + (index("0123456789abcdef", substr(s, i+1, 1)) - 1)
		out = out sprintf("\\%03o", v)
	}
	printf "%s", out
}')
printf "$OCT_FMT" > "$TMPDIR/pub.der"

# Prepare big-endian input padded on the LEFT with 0x00 bytes to MOD_BYTES.
# Mathematically identical to OhDave RSAUtils.encryptedString(key, plaintext.reverse())
PAD_LEN=$(( MOD_BYTES - PT_LEN ))
dd if=/dev/zero bs=1 count="$PAD_LEN" of="$TMPDIR/in.bin" 2>/dev/null
printf '%s' "$PLAINTEXT" >> "$TMPDIR/in.bin"

# Raw RSA modular exponentiation: M^e mod N
openssl pkeyutl -encrypt -pubin -keyform DER -inkey "$TMPDIR/pub.der" \
	-pkeyopt rsa_padding_mode:none -in "$TMPDIR/in.bin" -out "$TMPDIR/out.bin" 2>/dev/null

# Convert to lowercase hex, matching OhDave biToHex (strip leading 0000 16-bit zero words)
HEX_OUT=$(hexdump -ve '1/1 "%02x"' "$TMPDIR/out.bin")
while [ "${#HEX_OUT}" -gt 4 ] && [ "${HEX_OUT#0000}" != "$HEX_OUT" ]; do
	HEX_OUT="${HEX_OUT#0000}"
done
printf '%s\n' "$HEX_OUT"
