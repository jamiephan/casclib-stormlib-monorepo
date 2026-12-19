#ifndef STORMLIB_ARCHIVE_H
#define STORMLIB_ARCHIVE_H

#include <napi.h>
#include "StormLib.h"
#include "native_handle.h"

class MpqFile;

// Define INVALID_HANDLE_VALUE for non-Windows platforms
#ifndef INVALID_HANDLE_VALUE
#define INVALID_HANDLE_VALUE ((HANDLE)-1)
#endif

class MpqArchive : public Napi::ObjectWrap<MpqArchive> {
public:
  static Napi::Object Init(Napi::Env env, Napi::Object exports);
  // Wraps a nested archive handle from SFileOpenFileArchive. It owns the
  // handle and shares the parent's lock (it reads through the parent).
  static Napi::Object NewInstance(Napi::Env env, HANDLE hMpq, ArchiveLock lock);
  // Wraps the handle from SFileGetFileArchive. The handle is borrowed:
  // SFileGetFileArchive takes no reference, so it is only guaranteed alive
  // while `file` is open (an open file keeps its archive alive). The wrapper
  // keeps `file` reachable and stops being usable once `file` closes; its
  // Close()/destructor never call SFileCloseArchive.
  static Napi::Object NewBorrowed(Napi::Env env, HANDLE hMpq, ArchiveLock lock,
                                  Napi::Object fileObj, MpqFile* file);
  MpqArchive(const Napi::CallbackInfo& info);
  ~MpqArchive();

private:
  static Napi::FunctionReference constructor;
  friend class OpenArchiveWorker;
  friend class ExtractFileWorker;
  friend class OpenFileArchiveWorker;

  // Archive operations
  Napi::Value Open(const Napi::CallbackInfo& info);
  Napi::Value OpenAsync(const Napi::CallbackInfo& info);
  Napi::Value Create(const Napi::CallbackInfo& info);
  Napi::Value Close(const Napi::CallbackInfo& info);
  Napi::Value Flush(const Napi::CallbackInfo& info);
  Napi::Value Compact(const Napi::CallbackInfo& info);

  // File operations
  Napi::Value OpenFile(const Napi::CallbackInfo& info);
  Napi::Value OpenFileArchive(const Napi::CallbackInfo& info);
  Napi::Value OpenFileArchiveAsync(const Napi::CallbackInfo& info);
  Napi::Value HasFile(const Napi::CallbackInfo& info);
  Napi::Value ExtractFile(const Napi::CallbackInfo& info);
  Napi::Value ExtractFileAsync(const Napi::CallbackInfo& info);
  Napi::Value AddFile(const Napi::CallbackInfo& info);
  Napi::Value AddFileEx(const Napi::CallbackInfo& info);
  Napi::Value RemoveFile(const Napi::CallbackInfo& info);
  Napi::Value RenameFile(const Napi::CallbackInfo& info);
  
  // Archive info
  Napi::Value GetMaxFileCount(const Napi::CallbackInfo& info);
  Napi::Value SetMaxFileCount(const Napi::CallbackInfo& info);
  Napi::Value GetAttributes(const Napi::CallbackInfo& info);
  Napi::Value SetAttributes(const Napi::CallbackInfo& info);
  
  // Verification
  Napi::Value VerifyFile(const Napi::CallbackInfo& info);
  Napi::Value VerifyArchive(const Napi::CallbackInfo& info);
  Napi::Value SignArchive(const Napi::CallbackInfo& info);
  Napi::Value GetFileChecksums(const Napi::CallbackInfo& info);
  
  // Listfile operations
  Napi::Value AddListFile(const Napi::CallbackInfo& info);
  
  // Patch archive operations
  Napi::Value OpenPatchArchive(const Napi::CallbackInfo& info);
  Napi::Value IsPatchedArchive(const Napi::CallbackInfo& info);
  
  // File finding operations
  Napi::Value FindFirstFile(const Napi::CallbackInfo& info);
  Napi::Value EnumLocales(const Napi::CallbackInfo& info);
  
  // Advanced file creation
  Napi::Value CreateFile(const Napi::CallbackInfo& info);
  Napi::Value AddWave(const Napi::CallbackInfo& info);
  Napi::Value UpdateFileAttributes(const Napi::CallbackInfo& info);
  
  // Get file info
  Napi::Value GetFileInfo(const Napi::CallbackInfo& info);

  // Static locale methods
  static Napi::Value GetLocale(const Napi::CallbackInfo& info);
  static Napi::Value SetLocale(const Napi::CallbackInfo& info);

  // Open and safe to use: a borrowed handle also needs its source file open.
  bool Usable() const;

  // Member variables
  HANDLE hMpq;
  bool isOpen;
  bool owned = true;
  MpqFile* sourceFile = nullptr;      // borrowed handles only
  Napi::ObjectReference sourceFileRef; // keeps sourceFile alive
  ArchiveLock lock = std::make_shared<std::mutex>();
  int pendingOps = 0;  // async workers currently using hMpq (see native_handle.h)
};

#endif // STORMLIB_ARCHIVE_H
