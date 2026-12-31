#!/system/bin/sh
# Strayed VEAPT — bind-mount injection (no Zygisk)
echo "StrayedVEAPT: script starting"
MODDIR=/data/adb/modules/strayed_veapt
GAME_PKG="com.CrustaceanInteractive.Strayed"

mkdir -p /sdcard/StrayedVEAPT
LOGF=/sdcard/StrayedVEAPT/mount.log
echo "=== $(date) ===" > "$LOGF"

log() { echo "StrayedVEAPT: $1"; echo "$1" >> "$LOGF"; }

# Find the game's libmain.so — multiple strategies in case find is missing
GAME_MAIN=""
# Strategy 1: find command
GAME_MAIN=$(find /data/app -name "libmain.so" -path "*${GAME_PKG}*" 2>/dev/null | head -n 1)
# Strategy 2: ls + grep fallback
if [ -z "$GAME_MAIN" ]; then
  for d in /data/app/*/; do
    for dd in "$d"*/; do
      case "$dd" in *${GAME_PKG}*)
        for ld in "$dd"lib/arm64 "$dd"lib/arm64-v8a; do
          [ -f "$ld/libmain.so" ] && GAME_MAIN="$ld/libmain.so" && break 3
        done
      ;; esac
    done
  done
fi
# Strategy 3: pm path + manual resolve
if [ -z "$GAME_MAIN" ]; then
  APK_PATH=$(pm path "$GAME_PKG" 2>/dev/null | sed 's/package://')
  if [ -n "$APK_PATH" ]; then
    APK_DIR=$(echo "$APK_PATH" | sed 's|/base.apk||')
    for ld in "$APK_DIR/lib/arm64" "$APK_DIR/lib/arm64-v8a"; do
      [ -f "$ld/libmain.so" ] && GAME_MAIN="$ld/libmain.so" && break
    done
  fi
fi

if [ -z "$GAME_MAIN" ]; then
  log "FAILED: could not find libmain.so for $GAME_PKG"
  log "is Strayed installed? run: pm list packages | grep -i strayed"
  exit 1
fi

# Get the directory from the full path
GAME_LIB="${GAME_MAIN%/*}"
log "game lib dir: $GAME_LIB"

PAYLOAD="$MODDIR/lib/arm64-v8a/libstrayveapt.so"
ORIG="$MODDIR/libmain_orig.so"

if [ ! -f "$PAYLOAD" ]; then
  log "FAILED: payload not found at $PAYLOAD"
  log "module contents:"
  ls -la "$MODDIR/" >> "$LOGF" 2>&1
  ls -la "$MODDIR/lib/arm64-v8a/" >> "$LOGF" 2>&1
  exit 1
fi
log "payload found: $PAYLOAD"

# Save the original libmain.so (only if we haven't already)
if [ ! -f "$ORIG" ]; then
  if [ -f "$GAME_LIB/libmain.so" ]; then
    cp "$GAME_LIB/libmain.so" "$ORIG"
    cp "$GAME_LIB/libmain.so" /sdcard/StrayedVEAPT/libmain_orig.so
    log "saved original libmain.so"
  else
    log "FAILED: no libmain.so in game lib dir"
    exit 1
  fi
fi

# Bind-mount our payload over the game's libmain.so
mount -o bind "$PAYLOAD" "$GAME_LIB/libmain.so"
if [ $? -eq 0 ]; then
  log "payload mounted over libmain.so"
else
  log "FAILED to mount payload (SELinux or read-only fs?)"
  log "trying mount --bind instead..."
  mount --bind "$PAYLOAD" "$GAME_LIB/libmain.so"
  if [ $? -eq 0 ]; then
    log "payload mounted (--bind worked)"
  else
    log "FAILED: both mount methods failed"
    getenforce >> "$LOGF" 2>&1
    exit 1
  fi
fi

# Create mount point for the original and bind-mount it
if [ ! -f "$GAME_LIB/libmain_orig.so" ]; then
  touch "$GAME_LIB/libmain_orig.so" 2>/dev/null
  if [ $? -ne 0 ]; then
    log "WARN: touch failed in game dir — payload will use fallback path"
  fi
fi
if [ -f "$GAME_LIB/libmain_orig.so" ]; then
  mount -o bind "$ORIG" "$GAME_LIB/libmain_orig.so"
  if [ $? -eq 0 ]; then
    log "original mounted as libmain_orig.so"
  else
    log "WARN: could not mount original — payload will use fallback path (/sdcard/StrayedVEAPT/libmain_orig.so)"
  fi
else
  log "WARN: no mount point for original — payload will use fallback path"
fi

log "done — launch Strayed now"
