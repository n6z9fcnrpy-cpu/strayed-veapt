# Strayed VEAPT

Local-only mod menu + on-headset loader for **Strayed** (Crustacean Interactive, Meta Quest 2, Unity IL2CPP arm64).
Changes your own client only. Test offline or in a private lobby FIRST.

Package target: `com.CrustaceanInteractive.Strayed`. Reuses the VEAPT loader pattern (root-install, patched APK signed on-headset, payload as `libmain.so`) with Strayed-specific class guesses and a real ACTk/GUPS bypass stub.

## Honest status (v1.1)
- Magisk module (no Zygisk) bind-mounts payload into the **unmodified** game process — original APK signature stays intact so GUPS metadata decryption works.
- **ACTk + EarlyInitLogic.EarlyPlatformChecks bypass is REAL** — names came from the un-encrypted `RuntimeInitializeOnLoads.json` inside the APK.
- **Every game-side mod uses BEST-GUESS class names** (`PlayerHealth`, `Weapon`, `PlayerController`, etc.). If a guess is wrong, that mod silently no-ops (logged as `class not found: ...`).
- Menu only appears if at least one per-frame hook lands on a real class. If all guesses miss, the payload loads but the menu never draws.

---

## Full walkthrough (on-headset, no PC)

### Step 1 — Root
1. Open Singularity, root the headset.
2. Open Magisk. **Zygisk is NOT needed** — leave it off.

### Step 2 — Install the module
1. Download `StrayedVEAPT-Mount.zip` from the GitHub releases page.
2. In Magisk → Modules → Install from storage → select the zip.
3. **Do NOT reboot.** Rebooting kills Singularity root.

### Step 3 — Mount the payload
Open a terminal app. Type `su` and press enter (it will look blank — that's the root shell). Then run these one at a time (blank = good, error = stop and report):

```
su
```
```
mkdir -p /sdcard/StrayedVEAPT
```
```
find /data/app -name "libmain.so" -path "*Strayed*"
```
This prints a path — you don't need to type it. The commands below use wildcards (`*`) to find it automatically.

```
cp /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so /sdcard/StrayedVEAPT/libmain_orig.so
```
```
mount -o bind /data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so
```
```
touch /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain_orig.so
```
```
mount -o bind /sdcard/StrayedVEAPT/libmain_orig.so /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain_orig.so
```
All blank = mounts are done. Now launch Strayed.

### Step 4 — Launch Strayed
1. Open Strayed normally.
2. Wait 30 seconds for the payload to initialize.
3. **Hold X + right (index) trigger for 2 seconds** to open the menu. Hold 1 second to close.

### Step 5 — Check the logs
After playing for 30+ seconds, quit the game and run these in order:

**Mount log** (did the bind-mounts work?):
```
cat /sdcard/StrayedVEAPT/mount.log
```
- ✓ Should end with `done — launch Strayed now`
- ✗ If it says `FAILED` or `game lib dir not found`, see Troubleshooting

**Game log** (did the payload run?):
```
cat /sdcard/Android/data/com.CrustaceanInteractive.Strayed/files/stray_veapt.log
```
Fallback:
```
cat /sdcard/StrayedVEAPT/stray_veapt.log
```
- Look for lines starting with `step A` through `step H`
- Look for the `hooks:` line — it has three numbers: `tick=`, `aim=`, `player=`

### What to report
Tell me:
1. Does the **mount log** end with `done` or `FAILED`?
2. What is the **last step letter** in the game log? (A, B, C, D, E, F, G, H)
3. Does anything say **FAILED**?
4. What are the three numbers on the **`hooks:`** line? (`tick=? aim=? player=?`)

---

## Troubleshooting

If the mount script says nothing, run these **in order** and report what each one says:

**1. Does su work at all?**
```
su -c "echo hello"
```
Should print `hello`. If nothing, su/root is broken.

**2. Does the module file exist?**
```
su -c "ls /data/adb/modules/strayed_veapt/service.sh"
```
Should print the path back. If "no such file", module didn't install.

**3. Can it read the script?**
```
su -c "cat /data/adb/modules/strayed_veapt/service.sh"
```
Should print the whole script contents.

**4. Where is the game?**
```
su -c "find /data/app -name libmain.so"
```
Should show paths — look for one with `CrustaceanInteractive.Strayed` in it.

**5. What modules are installed?**
```
su -c "ls /data/adb/modules/"
```

**6. Is Strayed installed?**
```
pm list packages | grep -i strayed
```

**7. Is the mount actually in place?** (run as root)
```
ls -la /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so
```
```
ls -la /data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so
```
If the mount worked, both sizes should match (~753KB). If the first one is tiny (~6KB), the mount didn't stick.

---

## After a reboot
Rebooting clears everything (root + mounts). To play again:
1. Re-root with Singularity
2. Run the mount script again: `su -c "sh /data/adb/modules/strayed_veapt/service.sh"`
3. Launch Strayed

The module stays installed — you just re-root and re-run the script each time.


## Menu tabs
COMBAT (god, no-recoil, inf ammo, unlimited fire, heal, spawn-mag, one-shot) · AIM (aimbot + hit% slider, FOV, bone target) · MOVE (speed, super jump, long arms, noclip, fly, no-fall-damage) · VISUAL (Player/Enemy/Item ESP, tracers, finger circle) · SPAWN · INVENTORY (count editor for any stackable) · UNLOCKER (skins / cosmetics / dev menu) · EXTRAS (FPS, anti-AFK, Vivox indicator, telemetry drop, loadout presets, safe mode) · BYPASS (ACTk off, root-hide) · CURRENT · SETTINGS.

## Next steps to make real mods work
1. Pull the log after a launch — confirm which classes resolved and which hooks landed.
2. Dump decrypted metadata from the running process (frida on rooted headset) or enumerate classes from inside the payload → real class/field/method names.
3. Fix the strings in `payload/strayveapt.cpp` → `resolveGame()`.
4. Rebuild payload + repack the Zygisk zip.

## Not included on purpose
Kicking or affecting other players, server-side exploits. Local client only.
