#include "find.h"

Napi::FunctionReference CascFind::constructor;

// Napi::Buffer::Copy() would also query the new buffer's address and length. That
// is slow in the wasm build, and storages can list millions of entries.
static napi_value KeyToBuffer(Napi::Env env, const BYTE* key) {
  napi_value buffer = nullptr;
  napi_status status = napi_create_buffer_copy(env, MD5_HASH_SIZE, key, nullptr, &buffer);
  NAPI_THROW_IF_FAILED(env, status, nullptr);
  return buffer;
}

Napi::Object FindDataToObject(Napi::Env env, const CASC_FIND_DATA& data) {
  Napi::Object result = Napi::Object::New(env);
  result.Set("fileName", Napi::String::New(env, data.szFileName));
  result.Set("ckey", KeyToBuffer(env, data.CKey));
  result.Set("ekey", KeyToBuffer(env, data.EKey));
  result.Set("tagBitMask", Napi::Number::New(env, (double)data.TagBitMask));
  result.Set("fileSize", Napi::Number::New(env, (double)data.FileSize));
  result.Set("plainName", data.szPlainName ? Napi::String::New(env, data.szPlainName) : env.Null());
  result.Set("fileDataId", Napi::Number::New(env, data.dwFileDataId));
  result.Set("localeFlags", Napi::Number::New(env, data.dwLocaleFlags));
  result.Set("contentFlags", Napi::Number::New(env, data.dwContentFlags));
  result.Set("spanCount", Napi::Number::New(env, data.dwSpanCount));
  result.Set("available", Napi::Boolean::New(env, data.bFileAvailable));
  result.Set("nameType", Napi::Number::New(env, data.NameType));
  return result;
}

Napi::Object CascFind::Init(Napi::Env env, Napi::Object exports) {
  Napi::Function func = DefineClass(env, "Find", {
    InstanceMethod("next", &CascFind::Next),
    InstanceMethod("close", &CascFind::Close)
  });

  constructor = Napi::Persistent(func);
  constructor.SuppressDestruct();

  exports.Set("Find", func);
  return exports;
}

Napi::Object CascFind::Start(Napi::Env env, HANDLE hStorage, const char* mask, const char* listFile) {
  Napi::EscapableHandleScope scope(env);
  Napi::Object obj = constructor.New({});
  CascFind* find = Napi::ObjectWrap<CascFind>::Unwrap(obj);

  CASC_FIND_DATA data = {0};
  HANDLE hFind = CascFindFirstFile(hStorage, mask, &data, listFile);
  if (hFind && hFind != INVALID_HANDLE_VALUE) {
    find->hFind = hFind;
    find->first = Napi::Persistent(FindDataToObject(env, data));
  }
  // As<>() reuses the escaped handle. ToObject() would create a new one
  // inside this scope, which is freed when the scope closes (V8 tolerates
  // that dangling handle; emnapi/wasm returns undefined).
  return scope.Escape(napi_value(obj)).As<Napi::Object>();
}

CascFind::CascFind(const Napi::CallbackInfo& info)
  : Napi::ObjectWrap<CascFind>(info), hFind(nullptr) {}

CascFind::~CascFind() {
  Release();
}

void CascFind::Release() {
  if (hFind) {
    CascFindClose(hFind);
    hFind = nullptr;
  }
  first.Reset();
}

Napi::Value CascFind::Next(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();

  if (!first.IsEmpty()) {
    Napi::Object result = first.Value();
    first.Reset();
    return result;
  }

  if (!hFind) {
    return env.Null();
  }

  CASC_FIND_DATA data = {0};
  if (!CascFindNextFile(hFind, &data)) {
    // Exhausted: release the handle now rather than waiting for close()/GC.
    Release();
    return env.Null();
  }
  return FindDataToObject(env, data);
}

Napi::Value CascFind::Close(const Napi::CallbackInfo& info) {
  bool wasOpen = hFind != nullptr;
  Release();
  return Napi::Boolean::New(info.Env(), wasOpen);
}
