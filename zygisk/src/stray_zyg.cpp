// Strayed VEAPT — Zygisk companion.
// Loads our payload (libstrayveapt.so) into the com.CrustaceanInteractive.Strayed process at
// postAppSpecialize. The target APK is UNMODIFIED and keeps its original signature, so GUPS's
// signature-tied metadata decryption still works — unlike the APK-repatch route which breaks it.
#include <jni.h>
#include <dlfcn.h>
#include <string.h>
#include <string>
#include <sys/stat.h>
#include <unistd.h>
#include <android/log.h>
#include "zygisk.hpp"

#define LOG(fmt, ...) __android_log_print(ANDROID_LOG_INFO, "StrayedVEAPT-Zyg", fmt, ##__VA_ARGS__)
#define TARGET "com.CrustaceanInteractive.Strayed"

class StrayZyg : public zygisk::ModuleBase {
public:
  void onLoad(zygisk::Api *api, JNIEnv *env) override { this->api = api; this->env = env; }

  void preAppSpecialize(zygisk::AppSpecializeArgs *args) override {
    if (!args || !args->nice_name) return;
    const char *n = env->GetStringUTFChars(args->nice_name, nullptr);
    is_target = n && !strcmp(n, TARGET);
    env->ReleaseStringUTFChars(args->nice_name, n);
    if (!is_target) {
      // ask Zygisk to unload us for processes we don't care about — zero footprint.
      api->setOption(zygisk::DLCLOSE_MODULE_LIBRARY);
    }
  }

  void postAppSpecialize(const zygisk::AppSpecializeArgs *args) override {
    if (!is_target) return;
    LOG("post-specialize for %s — injecting payload", TARGET);
    // The Zygisk companion for this module exposes a file descriptor to our payload .so,
    // sidestepping SELinux restrictions on /data/adb visibility from the app process.
    int fd = api->connectCompanion();
    if (fd < 0) { LOG("companion connect failed; trying direct dlopen fallback"); directDlopen(); return; }
    // Protocol: ask companion for the payload path. Companion writes it into a tmpfs it owns.
    int path_len = 0;
    if (read(fd, &path_len, sizeof path_len) != sizeof path_len || path_len <= 0 || path_len > 512) {
      LOG("companion bad path_len %d", path_len); close(fd); directDlopen(); return;
    }
    std::string path(path_len, '\0');
    if (read(fd, &path[0], path_len) != path_len) { LOG("companion path read failed"); close(fd); directDlopen(); return; }
    close(fd);
    LOG("companion delivered payload path: %s", path.c_str());
    void *h = dlopen(path.c_str(), RTLD_NOW);
    if (!h) { LOG("dlopen(%s) failed: %s", path.c_str(), dlerror()); directDlopen(); return; }
    LOG("payload loaded via companion path, handle=%p", h);
  }

private:
  zygisk::Api *api = nullptr;
  JNIEnv *env = nullptr;
  bool is_target = false;

  void directDlopen() {
    // Fallback: try the common Magisk module path. Depending on SELinux context this can fail.
    const char *tries[] = {
      "/data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so",
      "/data/adb/modules/strayed_veapt/libstrayveapt.so",
      nullptr
    };
    for (int i = 0; tries[i]; i++) {
      struct stat st; if (stat(tries[i], &st) != 0) { LOG("not present: %s", tries[i]); continue; }
      void *h = dlopen(tries[i], RTLD_NOW);
      if (h) { LOG("payload loaded directly: %s handle=%p", tries[i], h); return; }
      LOG("dlopen(%s) failed: %s", tries[i], dlerror());
    }
    LOG("ALL dlopen fallbacks failed — payload not loaded into Strayed");
  }
};

// Companion process: runs under Zygisk's privileged daemon. On connect, writes the path of our
// payload .so (held in a tmpfs this process can read) to the socket.
static void companionHandler(int client) {
  const char *paths[] = {
    "/data/adb/modules/strayed_veapt/lib/arm64-v8a/libstrayveapt.so",
    "/data/adb/modules/strayed_veapt/libstrayveapt.so",
    nullptr
  };
  const char *chosen = nullptr;
  for (int i = 0; paths[i]; i++) { struct stat st; if (stat(paths[i], &st) == 0) { chosen = paths[i]; break; } }
  if (!chosen) { int zero = 0; write(client, &zero, sizeof zero); close(client); return; }
  int n = (int)strlen(chosen);
  write(client, &n, sizeof n);
  write(client, chosen, n);
  close(client);
}

REGISTER_ZYGISK_MODULE(StrayZyg)

// Companion entry — Zygisk calls this in a separate privileged process.
extern "C" [[gnu::visibility("default")]] void zygisk_companion_entry(int client) {
  companionHandler(client);
}
