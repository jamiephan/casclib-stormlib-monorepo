#ifndef STORMLIB_ERRORS_H
#define STORMLIB_ERRORS_H

#include <napi.h>
#include <cstdint>
#include <string>

// Human-readable name for a StormLib error code (e.g. ERROR_FILE_NOT_FOUND).
const char* StormErrorName(uint32_t code);

// Suffix " (StormError=N NAME, errno=E text)" appended to every error message.
// The no-argument form reads the current thread's SErrGetLastError()/errno;
// async workers capture both on the worker thread and pass them in explicitly.
std::string FormatStormError();
std::string FormatStormError(uint32_t code, int errnoValue);

// Build a JS Error carrying structured error info:
//   err.code     - numeric StormLib error code
//   err.codeName - symbolic name (e.g. "ERROR_FILE_NOT_FOUND")
Napi::Error MakeStormError(Napi::Env env, const std::string& message, uint32_t code);

// Throw a structured error using the current SErrGetLastError() code.
void ThrowStormError(Napi::Env env, const std::string& message);

#endif
