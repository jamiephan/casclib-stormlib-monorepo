#ifndef CASCLIB_FIND_H
#define CASCLIB_FIND_H

#include <napi.h>
#include "CascLib.h"

// Converts one CASC_FIND_DATA into the JS shape declared as CascFindData in
// lib/bindings.ts. Shared by every enumeration path.
Napi::Object FindDataToObject(Napi::Env env, const CASC_FIND_DATA& data);

// One independent file search. Each Find owns its own CascLib find handle, so
// any number of searches can be open on the same storage at once (nested or
// interleaved iteration). CascLib's find handle holds its own reference on the
// storage, so a Find stays valid even if the storage is closed first.
//
// JS surface (camelCase helpers — the upstream trio is stateful per handle,
// this object *is* the handle):
//   next(): CascFindData | null   — first call returns the first match
//   close(): boolean              — idempotent; also runs on GC
class CascFind : public Napi::ObjectWrap<CascFind> {
public:
  static Napi::Object Init(Napi::Env env, Napi::Object exports);
  // Starts a search on hStorage. Always returns a Find; if nothing matches,
  // its first next() returns null.
  static Napi::Object Start(Napi::Env env, HANDLE hStorage, const char* mask, const char* listFile);
  CascFind(const Napi::CallbackInfo& info);
  ~CascFind();

private:
  static Napi::FunctionReference constructor;

  Napi::Value Next(const Napi::CallbackInfo& info);
  Napi::Value Close(const Napi::CallbackInfo& info);
  void Release();

  HANDLE hFind;
  Napi::ObjectReference first;  // first match, handed out by the first next()
};

#endif // CASCLIB_FIND_H
