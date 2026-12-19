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
// Archive lock: StormLib is not thread-safe, and every handle derived from
// one archive (its files, nested archives, the borrowed archive returned by
// SFileGetFileArchive) shares that archive's internal state. They all share
// one ArchiveLock: workers hold it for the whole of Execute(), and sync
// methods hold it around their StormLib call, so a sync call on a sibling
// object waits for an in-flight worker instead of racing it.
//
// Guard errors carry a code like library errors (ERROR_INVALID_HANDLE for
// "not open", ERROR_CAN_NOT_COMPLETE for "busy"), so the TS layer turns them
// into the package error type too.

#include <napi.h>
#include <cerrno>
#include <memory>
#include <mutex>
#include <string>
#include "StormLib.h"
#include "errors.h"

using ArchiveLock = std::shared_ptr<std::mutex>;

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
  PromiseWorker(Napi::Env env, const char* name, Napi::Object receiver, int& pendingOps,
                ArchiveLock lock)
    : Napi::AsyncWorker(env, name),
      deferred(Napi::Promise::Deferred::New(env)),
      receiverRef(Napi::Persistent(receiver)),
      pendingOps(pendingOps),
      lock(std::move(lock)) {
    ++pendingOps;
  }

  // Worker thread, with the archive lock held: do the StormLib work.
  virtual void Run() = 0;

  // Worker thread: record the library error and fail the Promise.
  void Fail(const std::string& message) {
    errorCode = SErrGetLastError();
    errnoValue = errno;
    SetError(message);
  }

  // Main thread, after a successful Execute(): build the resolved value.
  virtual Napi::Value Result() = 0;

private:
  void Execute() final {
    std::lock_guard<std::mutex> guard(*lock);
    Run();
  }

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
  ArchiveLock lock;
  uint32_t errorCode = 0;
  int errnoValue = 0;
};

#endif // STORMLIB_NATIVE_HANDLE_H
