{
  "targets": [
    {
      "target_name": "casclib",
      "cflags!": ["-fno-exceptions"],
      "cflags_cc!": ["-fno-exceptions"],
      "sources": [
        "src/addon.cpp",
        "src/storage.cpp",
        "src/file.cpp",
        "src/find.cpp",
        "src/errors.cpp",
        "thirdparty/CascLib/src/CascDecompress.cpp",
        "thirdparty/CascLib/src/CascDecrypt.cpp",
        "thirdparty/CascLib/src/CascDumpData.cpp",
        "thirdparty/CascLib/src/CascFiles.cpp",
        "thirdparty/CascLib/src/CascFindFile.cpp",
        "thirdparty/CascLib/src/CascIndexFiles.cpp",
        "thirdparty/CascLib/src/CascOpenFile.cpp",
        "thirdparty/CascLib/src/CascOpenStorage.cpp",
        "thirdparty/CascLib/src/CascReadFile.cpp",
        "thirdparty/CascLib/src/CascRootFile_Diablo3.cpp",
        "thirdparty/CascLib/src/CascRootFile_Install.cpp",
        "thirdparty/CascLib/src/CascRootFile_MNDX.cpp",
        "thirdparty/CascLib/src/CascRootFile_Text.cpp",
        "thirdparty/CascLib/src/CascRootFile_TVFS.cpp",
        "thirdparty/CascLib/src/CascRootFile_WoW.cpp",
        "thirdparty/CascLib/src/common/Common.cpp",
        "thirdparty/CascLib/src/common/Csv.cpp",
        "thirdparty/CascLib/src/common/Directory.cpp",
        "thirdparty/CascLib/src/common/FileStream.cpp",
        "thirdparty/CascLib/src/common/FileTree.cpp",
        "thirdparty/CascLib/src/common/ListFile.cpp",
        "thirdparty/CascLib/src/common/Mime.cpp",
        "thirdparty/CascLib/src/common/RootHandler.cpp",
        "thirdparty/CascLib/src/common/Sockets.cpp",
        "thirdparty/CascLib/src/jenkins/lookup3.c",
        "thirdparty/CascLib/src/hashes/md5.cpp",
        "thirdparty/CascLib/src/hashes/sha1.cpp",
        "thirdparty/CascLib/src/zlib/adler32.c",
        "thirdparty/CascLib/src/zlib/crc32.c",
        "thirdparty/CascLib/src/zlib/deflate.c",
        "thirdparty/CascLib/src/zlib/inffast.c",
        "thirdparty/CascLib/src/zlib/inflate.c",
        "thirdparty/CascLib/src/zlib/inftrees.c",
        "thirdparty/CascLib/src/zlib/trees.c",
        "thirdparty/CascLib/src/zlib/zutil.c"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        "thirdparty/CascLib/src"
      ],
      "defines": [
        "NAPI_DISABLE_CPP_EXCEPTIONS",
        "CASCLIB_NO_AUTO_LINK_LIBRARY"
      ],
      "conditions": [
        [
          "OS=='win'",
          {
            "defines": [
              "_WINDOWS",
              "WIN32"
            ],
            "msvs_settings": {
              "VCCLCompilerTool": {
                "ExceptionHandling": 1
              }
            }
          }
        ],
        [
          "OS=='linux'",
          {
            # CascLib's FileStream.cpp uses the LFS64 API (stat64/fstat64/ftruncate64/off64_t).
            # musl >= 1.2.4 (Alpine) only exposes those under _LARGEFILE64_SOURCE; glibc already
            # does, so this is a no-op there.
            "defines": [
              "_LARGEFILE64_SOURCE"
            ],
            "cflags_cc": [
              "-std=c++17"
            ]
          }
        ],
        [
          "OS=='mac'",
          {
            "xcode_settings": {
              "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
              "CLANG_CXX_LIBRARY": "libc++",
              "MACOSX_DEPLOYMENT_TARGET": "10.15",
              # Bundled zlib's zutil.h defines fdopen->NULL when TARGET_OS_MAC
              # is set (Apple clang predefines it), which corrupts the real
              # fdopen declaration when gzguts.h includes <stdio.h> afterwards.
              # Preincluding stdio.h makes that later include a no-op.
              # Do NOT "fix" this with Z_SOLO: it removes zlib's default
              # allocators, so every inflateInit fails at runtime and all
              # decompression returns ERROR_FILE_CORRUPT (1004).
              "OTHER_CFLAGS": [
                "-include",
                "stdio.h"
              ]
            }
          }
        ],
        [
          # WebAssembly build (scripts/build-wasm.mjs, Emscripten + emnapi).
          # Not used by native node-gyp. The build applies upstream-patches/*.patch
          # first; CASCLIB_NO_SOCKETS (added by those patches) compiles
          # Sockets.cpp as a stub, since its blocking BSD sockets can't work
          # under Emscripten, so online storage fails with ERROR_NOT_SUPPORTED.
          "OS=='emscripten'",
          {
            "defines": [
              "CASCLIB_NO_SOCKETS"
            ]
          }
        ]
      ]
    }
  ]
}
