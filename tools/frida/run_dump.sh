#!/usr/bin/env bash
# run_dump.sh — push frida-server to Quest and dump Strayed's decrypted metadata
#
# Prerequisites:
#   - adb in PATH and Quest connected + authorized
#   - Quest is rooted (Singularity / Magisk)
#   - frida + frida-tools installed on host: pip install frida-tools
#   - frida-server binary for arm64 in this directory (or set FRIDA_SERVER_PATH)
#     Download from: https://github.com/frida/frida/releases
#     Pick: frida-server-<version>-android-arm64.xz
#
# Usage:
#   ./run_dump.sh                    # attach to running game
#   ./run_dump.sh --spawn            # spawn the game (cold start)
#   ./run_dump.sh --server-only      # just push + start frida-server

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DUMP_SCRIPT="${SCRIPT_DIR}/dump_metadata.js"
PACKAGE="com.CrustaceanInteractive.Strayed"
FRIDA_SERVER_PATH="${FRIDA_SERVER_PATH:-${SCRIPT_DIR}/frida-server}"
DEVICE_SERVER_PATH="/data/local/tmp/frida-server"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

info()  { echo -e "${GREEN}[+]${NC} $*"; }
warn()  { echo -e "${YELLOW}[!]${NC} $*"; }
err()   { echo -e "${RED}[-]${NC} $*"; }

# --- Check adb ---
if ! command -v adb &>/dev/null; then
    err "adb not found in PATH"
    exit 1
fi

if ! adb devices 2>/dev/null | grep -q "device$"; then
    err "No adb device connected (or not authorized)"
    exit 1
fi

info "Device connected"

# --- Check root ---
if ! adb shell "su -c id" 2>/dev/null | grep -q "uid=0"; then
    err "Device is not rooted (su failed). Re-root with Singularity first."
    exit 1
fi

info "Root access confirmed"

# --- Push frida-server if needed ---
push_server() {
    if [ ! -f "$FRIDA_SERVER_PATH" ]; then
        err "frida-server binary not found at: $FRIDA_SERVER_PATH"
        echo "    Download from: https://github.com/frida/frida/releases"
        echo "    Pick: frida-server-<version>-android-arm64.xz"
        echo "    Extract and place in: ${SCRIPT_DIR}/"
        echo "    Or set FRIDA_SERVER_PATH=/path/to/frida-server"
        exit 1
    fi

    # Check if already running
    if adb shell "su -c 'pidof frida-server'" &>/dev/null; then
        info "frida-server already running on device"
        return
    fi

    # Check if already pushed
    local device_size
    device_size=$(adb shell "su -c 'stat -c %s ${DEVICE_SERVER_PATH} 2>/dev/null'" 2>/dev/null | tr -d '\r' || echo "0")
    local local_size
    local_size=$(stat -f%z "$FRIDA_SERVER_PATH" 2>/dev/null || stat -c%s "$FRIDA_SERVER_PATH" 2>/dev/null || echo "0")

    if [ "$device_size" != "$local_size" ] || [ "$device_size" = "0" ]; then
        info "Pushing frida-server to device..."
        adb push "$FRIDA_SERVER_PATH" "$DEVICE_SERVER_PATH"
        adb shell "su -c 'chmod 755 ${DEVICE_SERVER_PATH}'"
    else
        info "frida-server already on device (size matches)"
    fi

    info "Starting frida-server..."
    adb shell "su -c '${DEVICE_SERVER_PATH} -D &'" &
    sleep 2

    if adb shell "su -c 'pidof frida-server'" &>/dev/null; then
        info "frida-server running"
    else
        err "frida-server failed to start"
        exit 1
    fi
}

# --- Ensure output directory on device ---
adb shell "su -c 'mkdir -p /sdcard/StrayedVEAPT'" 2>/dev/null || true

# --- Main ---
push_server

if [ "${1:-}" = "--server-only" ]; then
    info "Server is up. Done."
    exit 0
fi

# Check frida CLI
if ! command -v frida &>/dev/null; then
    err "frida CLI not found. Install: pip install frida-tools"
    exit 1
fi

if [ "${1:-}" = "--spawn" ]; then
    info "Spawning ${PACKAGE} with Frida..."
    frida -U -f "$PACKAGE" -l "$DUMP_SCRIPT" --no-pause
else
    # Check if game is running
    if ! adb shell "pidof $PACKAGE" &>/dev/null; then
        warn "Game not running. Launch it first, or use --spawn"
        warn "Starting game via am start..."
        adb shell "am start -n ${PACKAGE}/com.unity3d.player.UnityPlayerActivity"
        info "Waiting 5s for game to start..."
        sleep 5
    fi

    info "Attaching to ${PACKAGE}..."
    frida -U -n "Strayed" -l "$DUMP_SCRIPT" || \
    frida -U -p "$(adb shell pidof "$PACKAGE" | tr -d '\r')" -l "$DUMP_SCRIPT"
fi

echo ""
info "If the dump succeeded, pull it:"
echo "    adb pull /sdcard/StrayedVEAPT/decrypted-metadata.dat ."
echo ""
info "Then feed to Il2CppDumper or Cpp2IL:"
echo "    Il2CppDumper libil2cpp.so decrypted-metadata.dat output/"
