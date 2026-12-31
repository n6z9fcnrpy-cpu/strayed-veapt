// Zygisk API v4 header (minimal, inlined — matches topjohnwu/zygisk-module-sample).
#pragma once
#include <jni.h>
#define ZYGISK_API_VERSION 4
namespace zygisk {
struct AppSpecializeArgs {
  jint &uid; jint &gid; jintArray &gids; jint &runtime_flags; jobjectArray &rlimits;
  jint &mount_external; jstring &se_info; jstring &nice_name; jstring &instruction_set; jstring &app_data_dir;
  jboolean *const is_child_zygote; jboolean *const is_top_app;
  jobjectArray *const pkg_data_info_list; jobjectArray *const whitelisted_data_info_list;
  jboolean *const mount_data_dirs; jboolean *const mount_storage_dirs;
};
struct ServerSpecializeArgs { jint &uid; jint &gid; jintArray &gids; jint &runtime_flags; jlong &permitted_capabilities; jlong &effective_capabilities; };
enum Option { FORCE_DENYLIST_UNMOUNT = 0, DLCLOSE_MODULE_LIBRARY = 1 };
enum StateFlag { PROCESS_GRANTED_ROOT = (1u << 0), PROCESS_ON_DENYLIST = (1u << 1) };
struct Api;
struct ModuleBase {
  virtual void onLoad(Api *api, JNIEnv *env) {}
  virtual void preAppSpecialize(AppSpecializeArgs *args) {}
  virtual void postAppSpecialize(const AppSpecializeArgs *args) {}
  virtual void preServerSpecialize(ServerSpecializeArgs *args) {}
  virtual void postServerSpecialize(const ServerSpecializeArgs *args) {}
};
struct Api {
  void (*hookJniNativeMethods)(JNIEnv *env, const char *className, JNINativeMethod *methods, int numMethods);
  void (*pltHookRegister)(const char *regex, const char *symbol, void *fn, void **backup);
  void (*pltHookExclude)(const char *regex, const char *symbol);
  bool (*pltHookCommit)();
  int  (*connectCompanion)();
  int  (*getModuleDir)();
  void (*setOption)(Option opt);
  uint32_t (*getFlags)();
};
template <class T>
inline void entry(void *api, JNIEnv *env) {
  static T m; m.onLoad((Api *)api, env);
}
}
#define REGISTER_ZYGISK_MODULE(clazz) \
  extern "C" [[gnu::visibility("default")]] void zygisk_module_entry(void *api, JNIEnv *env) { zygisk::entry<clazz>(api, env); } \
  extern "C" [[gnu::visibility("default")]] uint32_t zygisk_api_version = ZYGISK_API_VERSION;
