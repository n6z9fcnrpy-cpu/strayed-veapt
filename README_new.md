<p align="center">
  <strong>VEAPT</strong><br>
  <em>VR mod menu + on-headset loader for Strayed</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Meta%20Quest-blue?style=flat-square" />
  <img src="https://img.shields.io/badge/engine-Unity%20IL2CPP-purple?style=flat-square" />
  <img src="https://img.shields.io/badge/arch-arm64--v8a-green?style=flat-square" />
  <img src="https://img.shields.io/badge/root-Singularity%20%2B%20Magisk-orange?style=flat-square" />
  <img src="https://img.shields.io/badge/version-v1.1.3-red?style=flat-square" />
  <img src="https://img.shields.io/badge/zygisk-not%20needed-lightgrey?style=flat-square" />
</p>

---

## What is VEAPT?

Native arm64 mod menu injected into **Strayed** (`com.CrustaceanInteractive.Strayed`) on Meta Quest via bind-mount. No APK repackaging, no signature break — the original game binary stays untouched on disk. Everything runs local, client-side only.

Target: Quest 2 / Quest 3 / Quest 3S.

## Technical approach

| Layer | Method |
|---|---|
| **Root** | Singularity (temporary root, no bootloader unlock) |
| **Injection** | Magisk module bind-mounts payload `.so` over `libmain.so` at runtime |
| **Hooking** | IL2CPP API — resolves classes/methods by name, no hardcoded offsets |
| **Anti-tamper** | Bypasses ACTk (CodeStage Anti-Cheat Toolkit) + GUPS Obfuscator at the assembly level |
| **Menu** | World-space VR panel drawn via OpenGL ES — controller laser + trigger to interact |
| **Build** | NDK `aarch64-linux-android29-clang++`, C++17, single-file payload |

The game ships with **GUPS-encrypted `global-metadata.dat`** (magic `EE E2 78 49` instead of standard `AF 1B B1 FA`), which blocks all static analysis of game classes. Features that depend on game-specific classes require a runtime metadata dump via Frida to resolve real names.

## Anti-cheat bypass (confirmed)

All bypass targets verified from unencrypted assemblies in the APK — no guesswork:

| Bypass | Target |
|---|---|
| ACTk Injection Detector | `CodeStage.AntiCheat.Detectors.InjectionDetector` |
| ACTk Obscured Types | `CodeStage.AntiCheat.ObscuredTypes` |
| ACTk SpeedHack Detector | `CodeStage.AntiCheat.Detectors.SpeedHackDetector` |
| ACTk WallHack Detector | `CodeStage.AntiCheat.Detectors.WallHackDetector` |
| ACTk Genuine Check | `CodeStage.AntiCheat.Genuine` |
| GUPS Obfuscator | `GUPS.Obfuscator.dll` metadata encryption |
| APK Hash Check | `CodeHashGenerator` (smali-level) |
| Installer Verification | `GetPackageInstallerName` spoof |
| Time Manipulation Check | `GetSystemNanoTime` / `GetSystemCurrentTimeMs` |

## Confirmed features

Features backed by real assembly names found in the APK. These don't need the metadata dump:

| Feature | Source | Tab |
|---|---|---|
| Speed hack (timeScale) | ACTk SpeedHack detector | MOVE |
| Atmospheric fog toggle/density | `Boxophobic.AtmosphericHeightFog.Runtime` | VISUAL |
| Sun shafts toggle | `SunShafts` | VISUAL |
| Skybox override | `OccaSoftware.SuperSimpleSkybox` | VISUAL |
| Volumetric light beams | `com.saladgamer.volumetriclightbeam` | VISUAL |
| Culling bypass (see through walls) | `PerfectCullingRuntime` | ESP |
| LOD override (force high detail) | `MeshDecimator`, `MeshCombineStudio.Runtime` | VISUAL |
| Free camera / FOV / third person | `Cinemachine` | CAMERA |
| Vivox voice mute/volume | `Unity.Services.Vivox`, `VivoxNative` | AUDIO |
| Time freeze | ACTk TimeCheat detector | MISC |
| Night bright / kill night fog | AtmosphericHeightFog + ambient light | VISUAL |
| Spatial audio disable | `Audio360` / `Oculus.Spatializer` | AUDIO |
| Hot reload port block | `SingularityGroup.HotReload.Runtime.Public` | MISC |
| Slow motion (bullet time) | timeScale half-speed | MISC |

## Planned features (pending metadata dump)

These need the decrypted `global-metadata.dat` to resolve class/method names:

- **COMBAT** — god mode, infinite ammo, rapid fire, no recoil, one-shot
- **AIM** — aimbot, bone targeting, FOV slider, hit% control
- **ESP** — skeleton ESP, enemy/item highlighting, tracers
- **MOVE** — fly, noclip, long arms, super jump
- **SPAWN** — vehicle/item spawner (depends on what classes exist)
- **INVENTORY** — stack count editor
- **UNLOCKER** — skins, cosmetics, dev menu access

## Menu

12-tab VR mod menu drawn as a world-space panel:

**BYPASS** · **COMBAT** · **MOVE** · **FLY** · **ESP** · **VISUAL** · **AIM** · **CAMERA** · **AUDIO** · **MISC** · **ON** (active mods list) · **SETTINGS**

- 7 color themes (Purple, Blue, Green, Red, Gold, Cyan, Pink)
- Inline descriptions under every toggle
- Sliders for continuous values (FOV, speed, volume, fog density)
- Payload active indicator with breathing animation
- Glow border, close/reopen gestures

**Controls:** Hold **X + right index trigger** for 2 seconds to open. Hold 1 second to close.

## Install

> Requires: rooted Meta Quest (Singularity), Magisk installed, Strayed installed from the store.

### 1. Root
Open Singularity, root the headset. Open Magisk — **Zygisk is NOT needed**, leave it off.

### 2. Install the module
Download `StrayedVEAPT-Mount.zip` from [Releases](https://github.com/n6z9fcnrpy-cpu/strayed-veapt/releases). In Magisk → Modules → Install from storage → select the zip. **Do NOT reboot** — rebooting kills Singularity root.

### 3. Mount the payload
Open a terminal. Run each line one at a time:

```sh
su
mkdir -p /sdcard/StrayedVEAPT
cp /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so /sdcard/StrayedVEAPT/libmain_orig.so
mount -o bind /data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so
```

Blank output = success.

### 4. Verify

```sh
ls -la /data/app/~~*/com.CrustaceanInteractive.Strayed-*/lib/arm64/libmain.so
ls -la /data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so
```

Both sizes must be **753048** bytes. If the first is ~6KB, the mount didn't take — don't launch.

### 5. Launch
Open Strayed. Wait 30 seconds. Hold X + right trigger to open the menu.

### After reboot
Rebooting clears root + mounts. Re-root with Singularity, then redo step 3. The module stays installed.

## Status

| Component | Status |
|---|---|
| Magisk module install | ✅ Working |
| Bind-mount injection | ✅ Mounts without error |
| ACTk bypass (all detectors) | ✅ Confirmed from real assembly names |
| GUPS metadata bypass | 🔄 In progress — Frida runtime dump |
| Menu rendering | ⏳ Blocked on class resolution |
| Confirmed visual/audio mods | ✅ 14 features from real assemblies |
| Combat/aim/ESP mods | ⏳ Need metadata dump for class names |

## Project structure

```
payload/
  strayveapt.cpp          # Main payload (~1487 lines, C++17)
  il2.h                   # IL2CPP API declarations
  font_atlas.h            # Embedded font for menu rendering
  logo_data.h             # VEAPT logo data
magisk_module/
  service.sh              # Mount script
  module.prop             # Module metadata
tools/
  frida/                  # Runtime metadata dump scripts
  menu_mockup/            # Interactive HTML menu preview
```

## Build

```sh
aarch64-linux-android29-clang++ -shared -fPIC -O2 -std=c++17 \
  -I tools/hoststubs -I tools/hoststubs/aaudio \
  payload/strayveapt.cpp -o build/libstrayveapt.so \
  -llog -ldl -laaudio -static-libstdc++
```

## Recon

Full static recon of the APK is documented internally. Key findings:
- Unity IL2CPP, arm64-v8a only, Vulkan renderer
- Anti-tamper: GUPS Obfuscator (metadata encryption) + ACTk (5 detector types) + APK hash + installer check
- Networking: LiteNetLib (UDP)
- Dev left `SingularityGroup.HotReload.Runtime.Public.dll` in the release build
- Boot order: `EarlyInitLogic.EarlyPlatformChecks` runs first at subsystem registration, before ACTk

## Ethics

- **Local client only.** No features that kick, ban, or affect other players.
- **No server-side exploits.** No packet manipulation, no spoofing.
- Test offline or in a private lobby.
- For personal use and educational purposes only. Do not use in public matches.
- I don't sell this. It's free.

## License

Do whatever you want with it. Credit appreciated but not required.
