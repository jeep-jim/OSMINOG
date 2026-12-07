// Read only the current process's exact HWND. The setter remains Electron's
// public setBackgroundMaterial API; unsupported DWM readback is an opaque UI.
#include <node_api.h>
#include <windows.h>
#include <dwmapi.h>
#include <cstdint>
#include <cstdio>
#include <cstring>

namespace {
napi_value fail(napi_env env, const char* message) { napi_throw_error(env, nullptr, message); return nullptr; }
bool integer(napi_env env, napi_value out, const char* key, int32_t number) {
 napi_value value;
 return napi_create_int32(env, number, &value) == napi_ok && napi_set_named_property(env, out, key, value) == napi_ok;
}
bool setBoolean(napi_env env, napi_value out, const char* key, bool flag) {
 napi_value value;
 return napi_get_boolean(env, flag, &value) == napi_ok && napi_set_named_property(env, out, key, value) == napi_ok;
}
bool owned(HWND hwnd, DWORD pid) {
 DWORD owner = 0;
 return hwnd && IsWindow(hwnd) && GetWindowThreadProcessId(hwnd, &owner) && owner == pid;
}
}

napi_value mouseWindowMaterialState(napi_env env, napi_callback_info info) {
 size_t count = 1, length = 0; napi_value args[1]; void* bytes = nullptr; bool isBuffer = false;
 if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
     napi_is_buffer(env, args[0], &isBuffer) != napi_ok || !isBuffer ||
     napi_get_buffer_info(env, args[0], &bytes, &length) != napi_ok || length != sizeof(HWND))
  return fail(env, "An exact native HWND Buffer is required");
 HWND hwnd = nullptr; std::memcpy(&hwnd, bytes, sizeof(hwnd));
 const DWORD pid = GetCurrentProcessId();
 if (!owned(hwnd, pid)) return fail(env, "Material readback requires a window owned by this process");
 BOOL composition = FALSE;
 const HRESULT compositionResult = DwmIsCompositionEnabled(&composition);
 // DWMWA_SYSTEMBACKDROP_TYPE is the public attribute 38 (Windows11 build22621+).
 // Use the documented numeric ABI so older SDKs can build the opaque fallback.
 constexpr DWORD systemBackdropAttribute = 38;
 int backdrop = -1;
 const HRESULT backdropResult = DwmGetWindowAttribute(hwnd, systemBackdropAttribute, &backdrop, sizeof(backdrop));
 if (!owned(hwnd, pid)) return fail(env, "Owned material window disappeared during readback");
 const bool supported = backdropResult == S_OK && backdrop >= 0 && backdrop <= 4;
 napi_value result, handle, value;
 if (napi_create_object(env, &result) != napi_ok) return nullptr;
 char handleText[2 + sizeof(HWND) * 2 + 1]{};
 std::snprintf(handleText, sizeof(handleText), "0x%llX", static_cast<unsigned long long>(reinterpret_cast<uintptr_t>(hwnd)));
 if (napi_create_string_utf8(env, handleText, NAPI_AUTO_LENGTH, &handle) != napi_ok ||
     napi_set_named_property(env, result, "windowHandle", handle) != napi_ok ||
     !integer(env, result, "pid", int32_t(pid)) ||
     !integer(env, result, "compositionHresult", int32_t(compositionResult)) ||
     !integer(env, result, "backdropHresult", int32_t(backdropResult)) ||
     !setBoolean(env, result, "compositionEnabled", compositionResult == S_OK && composition == TRUE) ||
     !setBoolean(env, result, "backdropSupported", supported)) return nullptr;
 if (supported) { if (!integer(env, result, "backdropType", backdrop)) return nullptr; }
 else if (napi_get_null(env, &value) != napi_ok || napi_set_named_property(env, result, "backdropType", value) != napi_ok) return nullptr;
 return result;
}
