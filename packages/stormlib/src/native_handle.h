#ifndef STORMLIB_NATIVE_HANDLE_H
#define STORMLIB_NATIVE_HANDLE_H

// Shared plumbing for every wrapped StormLib handle (Archive, File):
//
//  - RequireUsable(): the single "is the handle open, and is nothing running
//    on it in the background?" check every method starts with.
//  - PromiseWorker: base class for Promise-returning helpers. It owns the
//    deferred, keeps the JS receiver alive, marks the owning handle busy for
//    the worker's lifetime, and rejects with the same structured error format
//    the sync paths throw.
//
// Busy rule: while a worker runs on a libuv thread it uses the raw handle, so
// any other call on the same JS object (including close()) throws instead of
// racing it. Await the Promise first.
//
// Guard errors carry a code like library errors (ERROR_INVALID_HANDLE for
// "not open", ERROR_CAN_NOT_COMPLETE for "busy"), so the TS layer turns them
// into the package error type too.

#include <napi.h>
#include <cerrno>
#include <string>
#include "StormLib.h"
#include "errors.h"

inline bool RequireIdle(Napi::Env env, int pendingOps, const char* what) {
  if (pendingOps > 0) {
    MakeStormError(env, std::string(what) + " has a pending async operation", ERROR_CAN_NOT_COMPLETE)
      .ThrowAsJavaScriptException();
    return false;
  }
  return true;
}

inline bool RequireUsable(Napi::Env env, bool open, int pendingOps, const char* what) {
  if (!open) {
    MakeStormError(env, std::string(what) + " is not open", ERROR_INVALID_HANDLE)
      .ThrowAsJavaScriptException();
    return false;
  }
  return RequireIdle(env, pendingOps, what);
}

class PromiseWorker : public Napi::AsyncWorker {
public:
  // Queue the worker and return its Promise.
  Napi::Promise Start() {
    Napi::Promise promise = deferred.Promise();
    Queue();
    return promise;
  }

protected:
  PromiseWorker(Napi::Env env, const char* name, Napi::Object receiver, int& pendingOps)
    : Napi::AsyncWorker(env, name),
      deferred(Napi::Promise::Deferred::New(env)),
      receiverRef(Napi::Persistent(receiver)),
      pendingOps(pendingOps) {
    ++pendingOps;
  }

  // Worker thread: record the library error and fail the Promise.
  void Fail(const std::string& message) {
    errorCode = SErrGetLastError();
    errnoValue = errno;
    SetError(message);
  }

  // Main thread, after a successful Execute(): build the resolved value.
  virtual Napi::Value Result() = 0;

private:
  void OnOK() final {
    --pendingOps;
    deferred.Resolve(Result());
  }

  void OnError(const Napi::Error& e) final {
    --pendingOps;
    deferred.Reject(MakeStormError(Env(), e.Message() + FormatStormError(errorCode, errnoValue),
                                  errorCode).Value());
  }

  Napi::Promise::Deferred deferred;
  Napi::ObjectReference receiverRef;
  int& pendingOps;
  uint32_t errorCode = 0;
  int errnoValue = 0;
};

#endif // STORMLIB_NATIVE_HANDLE_H
