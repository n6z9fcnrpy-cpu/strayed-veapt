# Strayed VEAPT — handoff

## Where we are
- Magisk module (no Zygisk) installed: `StrayedVEAPT-Mount.zip` v1.1.3
- `service.sh` segfaults on Quest's `sh` — run mount commands manually from README
- Bind-mount of payload over `libmain.so` showed no error but **no menu loaded, no logs created**
- `libmain_orig.so` lives at `/sdcard/StrayedVEAPT/libmain_orig.so` (read-only fs workaround)
- Headset died last session — everything reset, no root currently

## Menu mockup
- Interactive HTML mockup at: `tools/menu_mockup/` (copy from scratchpad when ready)
- Scratchpad location: `/private/tmp/claude-502/s/857223704276/scratchpad/menu_redesign/index.html`
- Tabs: BYPASS, COMBAT, MOVE, FLY, ESP, VISUAL, AIM, CAMERA, AUDIO, MISC, ON, SETTINGS
- Every item has inline description text underneath the label
- Sliders for all volume/brightness/fog/FOV/zoom controls
- 7 color themes that work (Purple, Blue, Green, Red, Gold, Cyan, Pink)
- Payload active indicator, breathing animation, glow border, close/reopen

## BYPASS tab (confirmed from APK recon)
All based on real assemblies found in the unencrypted APK:
- ACTk injection/obscured/speedhack/wallhack/genuine bypasses (CodeStage.AntiCheat)
- GUPS obfuscator bypass (GUPS.Obfuscator.dll)
- APK hash bypass (CodeHashGenerator in smali)
- Installer check bypass (GetPackageInstallerName spoof)
- Time check bypass (GetSystemNanoTime/GetSystemCurrentTimeMs)

## Confirmed features (real assemblies, no guesses)
| Feature | Source assembly | Tab |
|---|---|---|
| Speed hack (timeScale) | ACTk SpeedHack detector proves it's tracked | MOVE |
| AtmosphericHeightFog toggle/density | Boxophobic.AtmosphericHeightFog.Runtime | VISUAL |
| Sun shafts toggle | SunShafts | VISUAL |
| Skybox override | OccaSoftware.SuperSimpleSkybox | VISUAL |
| Volumetric light beams | com.saladgamer.volumetriclightbeam | VISUAL |
| Culling bypass (see through walls) | PerfectCullingRuntime | ESP |
| LOD override (force high detail) | MeshDecimator, MeshCombineStudio.Runtime | VISUAL |
| Free camera / FOV / third person | Cinemachine | CAMERA |
| Vivox voice mute/volume | Unity.Services.Vivox, VivoxNative | AUDIO |
| Time freeze | ACTk TimeCheat detector | MISC |
| Night bright / kill night fog | AtmosphericHeightFog + ambient light | VISUAL |
| Spatial audio disable | Audio360 / Oculus.Spatializer | AUDIO |
| Hot reload port block | SingularityGroup.HotReload.Runtime.Public | MISC |
| Slow motion (bullet time) | timeScale half-speed | MISC |

## Unconfirmed (need class dump)
- God mode, inf ammo, rapid fire, no recoil (in COMBAT — marked "needs class dump")
- Skeleton ESP, enemy skeleton, item ESP, aimbot tracer (need bone/rig class names)
- Aim assist / bone target (need player transform classes)
- Fly, noclip, long arms (need controller/rigidbody classes)
- Spawn system (no idea what items exist yet)

## What to do next (in order)
1. **Re-root** with Singularity
2. `su` → run mount commands from README (cp + mount)
3. **Verify mount** — compare file sizes (both should be 753048 bytes)
4. Launch Strayed, check for logs at `/sdcard/StrayedVEAPT/`
5. If mount works but no menu → class names are wrong → need Frida dump
6. If mount doesn't stick → need different injection method

## Frida metadata dump plan
The GUPS-encrypted `global-metadata.dat` blocks all class/method resolution.
- Install `frida-server` on headset (arm64, matches Android version)
- Run Strayed with Frida attached
- Dump decrypted metadata from memory after GUPS decrypts it at runtime
- Feed to Il2CppDumper / Cpp2IL → get real class names, method offsets, field layouts
- Replace all best-guess names in `strayveapt.cpp` with real ones

## Payload build command
```
aarch64-linux-android29-clang++ -shared -fPIC -O2 -std=c++17 \
  -I tools/hoststubs -I tools/hoststubs/aaudio \
  payload/strayveapt.cpp -o build/libstrayveapt.so \
  -llog -ldl -laaudio -static-libstdc++
```

## Key paths
- Payload source: `payload/strayveapt.cpp` (~1487 lines)
- Module script: `magisk_module/service.sh`
- Module props: `magisk_module/module.prop` (v1.1.0)
- Recon: `../strayed_recon/RECON.md`
- README (GitHub): `README.md` — all on-headset commands, no PC
- GitHub: https://github.com/n6z9fcnrpy-cpu/strayed-veapt
