# Strayed VEAPT

Local-only mod menu + on-headset loader for **Strayed** (Crustacean Interactive, Meta Quest 2, Unity IL2CPP arm64).
Changes your own client only. Test offline or in a private lobby FIRST.

Package target: `com.CrustaceanInteractive.Strayed`. Reuses the VEAPT loader pattern (root-install, patched APK signed on-headset, payload as `libmain.so`) with Strayed-specific class guesses and a real ACTk/GUPS bypass stub.

## Honest status (v1 — Zygisk)
- Zygisk module injects payload into the **unmodified** game process — original APK signature stays intact so GUPS metadata decryption works.
- Payload loads, IL2CPP API binds, Unity classes resolve.
- **ACTk + EarlyInitLogic.EarlyPlatformChecks bypass is REAL** — names came from the un-encrypted `RuntimeInitializeOnLoads.json` inside the APK.
- **Every game-side mod uses BEST-GUESS class names** (`PlayerHealth`, `Weapon`, `PlayerController`, etc.). If a guess is wrong, that mod silently no-ops (logged as `class not found: ...`). Fix the names in `payload/strayveapt.cpp` → `resolveGame()`.
- Menu only appears if at least one per-frame hook lands on a real class. If all guesses miss, the payload loads but the menu never draws.

## Install (Quest 2 — Magisk module, no Zygisk)
1. Root via Singularity (lost on reboot). **Zygisk is NOT needed.**
2. Install `dist/StrayedVEAPT-Mount.zip` as a Magisk module (Modules → Install from storage).
3. If `service.sh` didn't auto-run, run it manually from a terminal app:
   ```
   su -c sh /data/adb/modules/strayed_veapt/service.sh
   ```
4. Launch Strayed normally (unmodified game). **Hold X + right (index) trigger for 2s** to open the menu; hold **1s** to close.
5. Check mount log: `/sdcard/StrayedVEAPT/mount.log`
6. To remove: disable or delete the module in Magisk and reboot (mounts are gone on reboot anyway).

## Logs / troubleshooting
Log path: `/sdcard/Android/data/com.CrustaceanInteractive.Strayed/files/stray_veapt.log`
Fallback: `/sdcard/StrayedVEAPT/stray_veapt.log`
Settings: `/sdcard/Android/data/com.CrustaceanInteractive.Strayed/files/stray_veapt_settings.txt`

**On-headset (terminal app):**
```
cat /sdcard/Android/data/com.CrustaceanInteractive.Strayed/files/stray_veapt.log
```
```
cat /sdcard/StrayedVEAPT/mount.log
```
Fallback game log:
```
cat /sdcard/StrayedVEAPT/stray_veapt.log
```

**Debug (run these if something isn't working):**
```
su -c find /data/app -name "libmain.so" 2>/dev/null
```
```
su -c ls /data/adb/modules/strayed_veapt/
```
```
su -c ls /data/adb/modules/
```

**From a PC (adb):**
```
adb shell cat /sdcard/Android/data/com.CrustaceanInteractive.Strayed/files/stray_veapt.log
adb shell cat /sdcard/StrayedVEAPT/mount.log
adb logcat -s "Strayed VEAPT" "StrayedVEAPT-Mount"
```

## Menu tabs
COMBAT (god, no-recoil, inf ammo, unlimited fire, heal, spawn-mag, one-shot) · AIM (aimbot + hit% slider, FOV, bone target) · MOVE (speed, super jump, long arms, noclip, fly, no-fall-damage) · VISUAL (Player/Enemy/Item ESP, tracers, finger circle) · SPAWN · INVENTORY (count editor for any stackable) · UNLOCKER (skins / cosmetics / dev menu) · EXTRAS (FPS, anti-AFK, Vivox indicator, telemetry drop, loadout presets, safe mode) · BYPASS (ACTk off, root-hide) · CURRENT · SETTINGS.

## Next steps to make real mods work
1. Pull the log after a launch — confirm which classes resolved and which hooks landed.
2. Dump decrypted metadata from the running process (frida on rooted headset) or enumerate classes from inside the payload → real class/field/method names.
3. Fix the strings in `payload/strayveapt.cpp` → `resolveGame()`.
4. Rebuild payload + repack the Zygisk zip.

## Not included on purpose
Kicking or affecting other players, server-side exploits. Local client only.
