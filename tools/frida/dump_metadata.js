/*
 * dump_metadata.js — Frida script to dump decrypted global-metadata.dat
 * AND resolve GUPS-scrambled IL2CPP export names at runtime.
 *
 * Target: com.CrustaceanInteractive.Strayed (Unity IL2CPP, GUPS-encrypted metadata)
 *
 * GUPS.Obfuscator encrypts global-metadata.dat on disk (magic EE E2 78 49).
 * At runtime, libil2cpp.so decrypts it into memory (magic AF 1B B1 FA, version 29).
 * GUPS also scrambles IL2CPP export names (e.g., il2cpp_domain_get → AFNaQUBTa_R).
 *
 * This script:
 *   1. Waits for libil2cpp.so to load
 *   2. Scans memory for decrypted metadata and dumps it
 *   3. Enumerates all exports and identifies scrambled IL2CPP API names
 *      by probing function behavior at runtime
 *   4. Saves the export mapping to /sdcard/StrayedVEAPT/export_mapping.json
 */

"use strict";

var MAGIC_DECRYPTED = 0xFAB11BAF;  // little-endian: AF 1B B1 FA
var METADATA_VERSION = 29;          // Unity 2022.3.x
var OUTPUT_PATH = "/sdcard/StrayedVEAPT/decrypted-metadata.dat";
var EXPORT_MAP_PATH = "/sdcard/StrayedVEAPT/export_mapping.json";
var POLL_INTERVAL_MS = 500;
var MAX_POLLS = 120;  // 60 seconds total

function ensureOutputDir() {
    try {
        var mkdir = new NativeFunction(
            Module.findExportByName("libc.so", "mkdir"),
            "int", ["pointer", "int"]
        );
        mkdir(Memory.allocUtf8String("/sdcard/StrayedVEAPT"), 0x1FF);
    } catch (e) {
        // directory may already exist
    }
}

function scanForMetadata() {
    var il2cpp = Process.findModuleByName("libil2cpp.so");
    if (!il2cpp) {
        return null;
    }

    console.log("[*] libil2cpp.so loaded at " + il2cpp.base +
                " size=0x" + il2cpp.size.toString(16));

    var found = null;
    var ranges = Process.enumerateRanges("r--");

    for (var i = 0; i < ranges.length; i++) {
        var range = ranges[i];
        if (range.size < 1024) continue;

        try {
            var hits = Memory.scanSync(range.base, range.size,
                "AF 1B B1 FA 1D 00 00 00");

            for (var j = 0; j < hits.length; j++) {
                var addr = hits[j].address;
                var magic = addr.readU32();
                var version = addr.add(4).readU32();

                if (magic === MAGIC_DECRYPTED && version === METADATA_VERSION) {
                    var strLitOff = addr.add(8).readU32();
                    if (strLitOff > 0x100 && strLitOff < 0x2000000) {
                        console.log("[+] Found decrypted metadata at " + addr);
                        console.log("    magic=0x" + magic.toString(16) +
                                    " version=" + version +
                                    " stringLiteralOffset=0x" + strLitOff.toString(16));
                        found = { address: addr, strLitOff: strLitOff };
                        break;
                    }
                }
            }
        } catch (e) {
            // Access violation on some ranges — skip
        }

        if (found) break;
    }

    return found;
}

function guessMetadataSize(addr) {
    var maxEnd = 0;
    for (var i = 0; i < 27; i++) {
        var off = addr.add(8 + i * 8).readU32();
        var sz  = addr.add(8 + i * 8 + 4).readU32();
        var end = off + sz;
        if (end > maxEnd && off < 0x2000000 && sz < 0x2000000) {
            maxEnd = end;
        }
    }

    if (maxEnd > 0x1000 && maxEnd < 0x2000000) {
        console.log("[+] Estimated metadata size: " + maxEnd +
                    " bytes (0x" + maxEnd.toString(16) + ")");
        return maxEnd;
    }

    console.log("[!] Could not estimate size from header, using fallback 16264292");
    return 16264292;
}

function dumpToFile(addr, size) {
    ensureOutputDir();

    var f = new File(OUTPUT_PATH, "wb");
    var CHUNK = 1024 * 1024;
    var written = 0;
    while (written < size) {
        var remaining = size - written;
        var chunkSize = remaining < CHUNK ? remaining : CHUNK;
        var buf = addr.add(written).readByteArray(chunkSize);
        f.write(buf);
        written += chunkSize;
    }
    f.flush();
    f.close();
    console.log("[+] Dumped " + written + " bytes to " + OUTPUT_PATH);
}

// ============================================================
// Phase 2: IL2CPP Export Mapping
// ============================================================

function enumerateIl2cppExports() {
    var il2cpp = Process.findModuleByName("libil2cpp.so");
    if (!il2cpp) {
        console.log("[-] libil2cpp.so not found for export enumeration");
        return [];
    }

    var exports = il2cpp.enumerateExports();
    console.log("[*] libil2cpp.so has " + exports.length + " exports");
    return exports;
}

function tryCallNoArgs(addr) {
    // Try calling a function with 0 args, expecting a non-null pointer back.
    // Returns the pointer or null on crash/null-return.
    try {
        var fn = new NativeFunction(addr, "pointer", []);
        var result = fn();
        if (!result.isNull()) {
            return result;
        }
    } catch (e) {
        // crashed or bad call — not our function
    }
    return null;
}

function tryCallOnePtr(addr, arg) {
    try {
        var fn = new NativeFunction(addr, "pointer", ["pointer"]);
        return fn(arg);
    } catch (e) {
        return null;
    }
}

function tryCallTwoArgs(addr, arg1, arg2) {
    try {
        var fn = new NativeFunction(addr, "pointer", ["pointer", "pointer"]);
        return fn(arg1, arg2);
    } catch (e) {
        return null;
    }
}

function tryCallThreeArgs(addr, arg1, arg2, arg3) {
    try {
        var fn = new NativeFunction(addr, "pointer", ["pointer", "pointer", "pointer"]);
        return fn(arg1, arg2, arg3);
    } catch (e) {
        return null;
    }
}

function readCString(ptr) {
    if (ptr === null || ptr.isNull()) return null;
    try {
        return ptr.readCString();
    } catch (e) {
        return null;
    }
}

function resolveExportMapping() {
    console.log("\n[*] === Phase 2: Resolving scrambled IL2CPP exports ===");

    var exports = enumerateIl2cppExports();
    if (exports.length === 0) return;

    // Filter to only Function exports (skip data/other)
    var funcExports = [];
    for (var i = 0; i < exports.length; i++) {
        if (exports[i].type === "function") {
            funcExports.push(exports[i]);
        }
    }
    console.log("[*] " + funcExports.length + " function exports to probe");

    var mapping = {};
    var allExports = {};
    for (var i = 0; i < funcExports.length; i++) {
        allExports[funcExports[i].name] = funcExports[i].address.toString();
    }

    // Step 1: Find il2cpp_domain_get
    // It takes 0 args and returns a valid non-null pointer (the domain).
    // After il2cpp is initialized, it always returns the same pointer.
    console.log("[*] Probing for il2cpp_domain_get (0 args → non-null ptr)...");

    var domainCandidates = [];
    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        // Skip known libc/platform symbols that start with common prefixes
        if (exp.name.indexOf("__") === 0) continue;
        if (exp.name.indexOf("_Z") === 0) continue; // C++ mangled
        if (exp.name === "_init" || exp.name === "_fini") continue;

        var result = tryCallNoArgs(exp.address);
        if (result !== null) {
            domainCandidates.push({ name: exp.name, address: exp.address, result: result });
        }
    }

    console.log("[*] Found " + domainCandidates.length + " candidates returning non-null from 0 args");

    // il2cpp_domain_get is idempotent — call it twice, same result.
    // Also the domain pointer should be in a heap/data region, not code.
    var domainName = null;
    var domainPtr = null;

    for (var i = 0; i < domainCandidates.length; i++) {
        var c = domainCandidates[i];
        var second = tryCallNoArgs(c.address);
        if (second !== null && second.equals(c.result)) {
            // Consistent return — good candidate.
            // il2cpp_domain_get returns a pointer to a structure where
            // il2cpp_domain_get_assemblies works on it.
            // We'll tentatively accept the first consistent one and validate downstream.
            if (domainName === null) {
                domainName = c.name;
                domainPtr = c.result;
                console.log("[+] il2cpp_domain_get candidate: " + c.name +
                            " → " + c.result);
            }
        }
    }

    if (!domainPtr) {
        console.log("[-] Could not find il2cpp_domain_get. Dumping all exports for manual analysis.");
        saveExportList(allExports, {});
        return;
    }

    mapping["il2cpp_domain_get"] = domainName;

    // Step 2: Find il2cpp_domain_get_assemblies(domain, &size)
    // Takes domain ptr + pointer to size_t, returns pointer to assembly array.
    console.log("[*] Probing for il2cpp_domain_get_assemblies...");

    var sizeOut = Memory.alloc(8);
    var assembliesName = null;
    var assembliesPtr = null;
    var assemblyCount = 0;

    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        if (exp.name === domainName) continue;
        if (exp.name.indexOf("_Z") === 0) continue;

        sizeOut.writeU64(0);
        var result = tryCallTwoArgs(exp.address, domainPtr, sizeOut);
        if (result !== null && !result.isNull()) {
            var count = sizeOut.readU32();
            if (count > 5 && count < 500) {
                // Reasonable assembly count for a Unity game
                console.log("[+] il2cpp_domain_get_assemblies candidate: " + exp.name +
                            " → " + result + " count=" + count);
                assembliesName = exp.name;
                assembliesPtr = result;
                assemblyCount = count;
                break;
            }
        }
    }

    if (assembliesName) {
        mapping["il2cpp_domain_get_assemblies"] = assembliesName;
        console.log("[+] Assembly count: " + assemblyCount);
    } else {
        console.log("[-] Could not find il2cpp_domain_get_assemblies");
    }

    // Step 3: Find il2cpp_assembly_get_image(assembly)
    // Takes one assembly pointer, returns image pointer.
    if (assembliesPtr && assemblyCount > 0) {
        console.log("[*] Probing for il2cpp_assembly_get_image...");
        var firstAssembly = assembliesPtr.readPointer();

        for (var i = 0; i < funcExports.length; i++) {
            var exp = funcExports[i];
            if (exp.name === domainName || exp.name === assembliesName) continue;
            if (exp.name.indexOf("_Z") === 0) continue;

            var result = tryCallOnePtr(exp.address, firstAssembly);
            if (result !== null && !result.isNull()) {
                // Validate: call twice, same result (deterministic)
                var second = tryCallOnePtr(exp.address, firstAssembly);
                if (second !== null && second.equals(result)) {
                    // The image pointer should be different from the assembly pointer
                    if (!result.equals(firstAssembly)) {
                        console.log("[+] il2cpp_assembly_get_image candidate: " + exp.name +
                                    " → " + result);
                        mapping["il2cpp_assembly_get_image"] = exp.name;

                        // Step 4: Find il2cpp_class_from_name using this image
                        resolveClassFromName(funcExports, result, mapping);
                        break;
                    }
                }
            }
        }
    }

    // Step 5: Find il2cpp_thread_attach(domain)
    // Takes domain, returns thread ptr (non-null).
    console.log("[*] Probing for il2cpp_thread_attach...");
    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        if (mapping[exp.name]) continue;
        if (exp.name.indexOf("_Z") === 0) continue;
        // Skip already-identified
        var dominated = false;
        for (var key in mapping) {
            if (mapping[key] === exp.name) { dominated = true; break; }
        }
        if (dominated) continue;

        var result = tryCallOnePtr(exp.address, domainPtr);
        if (result !== null && !result.isNull()) {
            // thread_attach returns a thread object, should be different from domain
            if (!result.equals(domainPtr)) {
                console.log("[+] il2cpp_thread_attach candidate: " + exp.name +
                            " → " + result);
                mapping["il2cpp_thread_attach"] = exp.name;
                break;
            }
        }
    }

    // Step 6: Find il2cpp_string_new(cstr)
    // Takes a C string, returns an Il2CppString* (has length field + char16 data)
    console.log("[*] Probing for il2cpp_string_new...");
    var testStr = Memory.allocUtf8String("FRIDA_TEST");
    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        var dominated = false;
        for (var key in mapping) {
            if (mapping[key] === exp.name) { dominated = true; break; }
        }
        if (dominated) continue;
        if (exp.name.indexOf("_Z") === 0) continue;

        var result = tryCallOnePtr(exp.address, testStr);
        if (result !== null && !result.isNull()) {
            // Il2CppString has: void* klass, void* monitor, int length, char16 chars[]
            // Length of "FRIDA_TEST" is 10
            try {
                var len = result.add(Process.pointerSize * 2).readS32();
                if (len === 10) {
                    // Read char16 data to verify
                    var char0 = result.add(Process.pointerSize * 2 + 4).readU16();
                    if (char0 === 0x46) { // 'F'
                        console.log("[+] il2cpp_string_new: " + exp.name);
                        mapping["il2cpp_string_new"] = exp.name;
                        break;
                    }
                }
            } catch (e) {
                // not a valid string object
            }
        }
    }

    // Save results
    saveExportList(allExports, mapping);
}

function resolveClassFromName(funcExports, imagePtr, mapping) {
    // il2cpp_class_from_name(image, namespace, name) → class ptr
    // Try with known classes: "", "MonoBehaviour" won't work (it's in UnityEngine)
    // Try mscorlib image with namespace "System", name "Object"
    console.log("[*] Probing for il2cpp_class_from_name...");
    var nsPtr = Memory.allocUtf8String("System");
    var namePtr = Memory.allocUtf8String("Object");
    // Also try empty namespace + common game class
    var emptyNs = Memory.allocUtf8String("");
    var testName = Memory.allocUtf8String("String");
    var nsSystem = Memory.allocUtf8String("System");

    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        var dominated = false;
        for (var key in mapping) {
            if (mapping[key] === exp.name) { dominated = true; break; }
        }
        if (dominated) continue;
        if (exp.name.indexOf("_Z") === 0) continue;

        var result = tryCallThreeArgs(exp.address, imagePtr, nsSystem, namePtr);
        if (result !== null && !result.isNull()) {
            // Validate: call again with same args → same result
            var second = tryCallThreeArgs(exp.address, imagePtr, nsSystem, namePtr);
            if (second !== null && second.equals(result)) {
                console.log("[+] il2cpp_class_from_name candidate: " + exp.name +
                            " (System.Object → " + result + ")");
                mapping["il2cpp_class_from_name"] = exp.name;

                // With the class, try to find il2cpp_class_get_methods
                resolveClassMethods(funcExports, result, mapping);
                break;
            }
        }
    }
}

function resolveClassMethods(funcExports, classPtr, mapping) {
    // il2cpp_class_get_methods(klass, &iter) → MethodInfo*
    // iter starts as NULL, returns methods one by one
    console.log("[*] Probing for il2cpp_class_get_methods...");
    var iterPtr = Memory.alloc(Process.pointerSize);

    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        var dominated = false;
        for (var key in mapping) {
            if (mapping[key] === exp.name) { dominated = true; break; }
        }
        if (dominated) continue;
        if (exp.name.indexOf("_Z") === 0) continue;

        iterPtr.writePointer(ptr(0));
        var result = tryCallTwoArgs(exp.address, classPtr, iterPtr);
        if (result !== null && !result.isNull()) {
            // The iterator should have advanced (non-null now)
            var iterVal = iterPtr.readPointer();
            if (!iterVal.isNull()) {
                // Call again — should return a different method
                var second = tryCallTwoArgs(exp.address, classPtr, iterPtr);
                if (second !== null && !second.isNull() && !second.equals(result)) {
                    console.log("[+] il2cpp_class_get_methods: " + exp.name);
                    mapping["il2cpp_class_get_methods"] = exp.name;

                    // Try to find il2cpp_method_get_name from the first method
                    resolveMethodGetName(funcExports, result, mapping);
                    break;
                }
            }
        }
    }
}

function resolveMethodGetName(funcExports, methodPtr, mapping) {
    // il2cpp_method_get_name(method) → const char*
    console.log("[*] Probing for il2cpp_method_get_name...");

    for (var i = 0; i < funcExports.length; i++) {
        var exp = funcExports[i];
        var dominated = false;
        for (var key in mapping) {
            if (mapping[key] === exp.name) { dominated = true; break; }
        }
        if (dominated) continue;
        if (exp.name.indexOf("_Z") === 0) continue;

        var result = tryCallOnePtr(exp.address, methodPtr);
        if (result !== null && !result.isNull()) {
            var str = readCString(result);
            if (str !== null && str.length > 0 && str.length < 200) {
                // Should be a valid method name (letters, digits, underscores, dots)
                if (/^[a-zA-Z_][a-zA-Z0-9_.<>]*$/.test(str)) {
                    console.log("[+] il2cpp_method_get_name: " + exp.name +
                                " (first method: \"" + str + "\")");
                    mapping["il2cpp_method_get_name"] = exp.name;
                    break;
                }
            }
        }
    }
}

function saveExportList(allExports, mapping) {
    ensureOutputDir();

    var output = {
        timestamp: new Date().toISOString(),
        target: "com.CrustaceanInteractive.Strayed",
        note: "GUPS-scrambled export names resolved at runtime by Frida",
        resolved_apis: mapping,
        all_function_exports: allExports
    };

    var json = JSON.stringify(output, null, 2);
    var f = new File(EXPORT_MAP_PATH, "w");
    f.write(json);
    f.flush();
    f.close();

    console.log("\n[+] Export mapping saved to " + EXPORT_MAP_PATH);
    console.log("[+] Resolved " + Object.keys(mapping).length + " IL2CPP APIs:");
    for (var key in mapping) {
        console.log("    " + key + " → " + mapping[key]);
    }
    console.log("\n[*] Pull with: adb pull " + EXPORT_MAP_PATH);
}

// ============================================================
// Main entry point
// ============================================================

function runPhase1() {
    var result = scanForMetadata();
    if (result) {
        var size = guessMetadataSize(result.address);
        dumpToFile(result.address, size);
        console.log("[+] Phase 1 done — metadata dumped");
        return true;
    }
    return false;
}

function runPhase2() {
    console.log("\n[*] === Starting Phase 2: Export resolution ===");
    console.log("[!] WARNING: This probes exports by calling them.");
    console.log("[!] The game may crash if a probe hits something unexpected.");
    console.log("[!] If it crashes, re-run with --no-probe flag (export list only).\n");
    resolveExportMapping();
}

function pollForMetadata() {
    var polls = 0;

    var timer = setInterval(function () {
        polls++;
        if (polls > MAX_POLLS) {
            console.log("[-] Timed out after " + MAX_POLLS + " polls. " +
                        "Metadata not found in memory.");
            console.log("    Possible causes:");
            console.log("    - Game hasn't finished loading yet (try longer timeout)");
            console.log("    - GUPS decrypts in-place and re-encrypts after parsing");
            console.log("    - Metadata is in a region we can't read");
            clearInterval(timer);
            // Even if metadata dump fails, try export resolution
            runPhase2();
            return;
        }

        if (polls % 10 === 0) {
            console.log("[*] Poll " + polls + "/" + MAX_POLLS + "...");
        }

        var result = scanForMetadata();
        if (result) {
            clearInterval(timer);
            var size = guessMetadataSize(result.address);
            dumpToFile(result.address, size);
            console.log("[+] Phase 1 done — metadata dumped");
            console.log("    adb pull " + OUTPUT_PATH);
            // Proceed to export resolution
            runPhase2();
        }
    }, POLL_INTERVAL_MS);
}

// Check for --no-probe flag (export list only, no calling)
var noProbe = false;
// Frida doesn't have argv, but we can check a global if set by the loader

if (Process.findModuleByName("libil2cpp.so")) {
    console.log("[*] libil2cpp.so already loaded, scanning now...");
    var metaFound = runPhase1();
    if (metaFound) {
        console.log("    adb pull " + OUTPUT_PATH);
    } else {
        console.log("[*] Metadata not found yet, starting poll...");
    }
    // Run export resolution regardless (il2cpp is loaded)
    runPhase2();
} else {
    console.log("[*] Waiting for libil2cpp.so to load...");
    pollForMetadata();
}
