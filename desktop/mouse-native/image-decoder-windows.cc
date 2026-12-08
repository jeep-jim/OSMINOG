#include <node_api.h>
#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <new>
#include <vector>
#include "image-decoder-bounds.h"

using Microsoft::WRL::ComPtr;

namespace {
struct ComScope {
 HRESULT status = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
 ~ComScope() { if (SUCCEEDED(status)) CoUninitialize(); }
};
void checked(HRESULT result, const char* message) { if (FAILED(result)) throw message; }
napi_value failure(napi_env env, const char* message) {
 bool pending = false;
 if (napi_is_exception_pending(env, &pending) == napi_ok && !pending) napi_throw_error(env, nullptr, message);
 return nullptr;
}
bool number(napi_env env, napi_value object, const char* name, uint32_t value) {
 napi_value item;
 return napi_create_uint32(env, value, &item) == napi_ok && napi_set_named_property(env, object, name, item) == napi_ok;
}
bool missingMetadata(HRESULT result) {
 return result == WINCODEC_ERR_PROPERTYNOTFOUND || result == WINCODEC_ERR_PROPERTYNOTSUPPORTED ||
        result == WINCODEC_ERR_UNSUPPORTEDOPERATION;
}
uint32_t orientationOf(IWICBitmapFrameDecode* frame) {
 ComPtr<IWICMetadataQueryReader> reader;
 HRESULT status = frame->GetMetadataQueryReader(&reader);
 if (missingMetadata(status)) return 1;
 checked(status, "Image orientation metadata is unavailable");
 for (const wchar_t* query : {L"/app1/ifd/{ushort=274}", L"/ifd/{ushort=274}"}) {
  PROPVARIANT value{};
  status = reader->GetMetadataByName(query, &value);
  if (SUCCEEDED(status)) {
   const bool valid = value.vt == VT_UI2 && value.uiVal >= 1 && value.uiVal <= 8;
   const uint32_t result = valid ? value.uiVal : 0;
   PropVariantClear(&value);
   if (!valid) throw "Invalid image orientation";
   return result;
  }
  PropVariantClear(&value);
  if (!missingMetadata(status)) checked(status, "Cannot read image orientation");
 }
 return 1;
}

// Embedded profiles are converted to sRGB before encoding. There are no file
// paths: the codec and color contexts can only read the supplied image bytes.
ComPtr<IWICBitmapSource> colorSource(IWICImagingFactory* factory, IWICBitmapFrameDecode* frame,
                                    IWICColorContext* srgb) {
 UINT count = 0;
 HRESULT status = frame->GetColorContexts(0, nullptr, &count);
 if (FAILED(status) && !missingMetadata(status)) checked(status, "Cannot read image color profile");
 if (count > 16) throw "Too many image color profiles";
 if (SUCCEEDED(status) && count) {
  std::vector<ComPtr<IWICColorContext>> contexts(count);
  std::vector<IWICColorContext*> pointers(count);
  for (UINT i = 0; i < count; ++i) {
   checked(factory->CreateColorContext(&contexts[i]), "Cannot allocate image color profile");
   pointers[i] = contexts[i].Get();
  }
  UINT actual = 0;
  checked(frame->GetColorContexts(count, pointers.data(), &actual), "Cannot read image color profile");
  if (actual != count) throw "Image color profiles changed";
  for (const auto& context : contexts) {
   WICColorContextType type = WICColorContextUninitialized;
   checked(context->GetType(&type), "Cannot identify image color profile");
   if (type == WICColorContextUninitialized) continue;
   if (type == WICColorContextExifColorSpace) {
    UINT space = 0;
    checked(context->GetExifColorSpace(&space), "Cannot identify image color space");
    if (space == 0xffff) continue; // Uncalibrated: no conversion profile exists.
   }
   ComPtr<IWICColorTransform> transform;
   checked(factory->CreateColorTransformer(&transform), "Color conversion is unavailable");
   checked(transform->Initialize(frame, context.Get(), srgb, GUID_WICPixelFormat32bppBGRA), "Cannot convert image color profile");
   ComPtr<IWICBitmapSource> result;
   checked(transform.As(&result), "Cannot read converted image");
   return result;
  }
 }
 ComPtr<IWICFormatConverter> converter;
 checked(factory->CreateFormatConverter(&converter), "Image conversion is unavailable");
 checked(converter->Initialize(frame, GUID_WICPixelFormat32bppBGRA, WICBitmapDitherTypeNone,
                               nullptr, 0, WICBitmapPaletteTypeCustom), "Cannot decode image pixels");
 ComPtr<IWICBitmapSource> result;
 checked(converter.As(&result), "Cannot read converted image");
 return result;
}
}

// Same byte-only contract as the Mac ImageIO decoder. Dimensions are checked
// before decoding pixels; no filename, temporary file or new IPC is exposed.
napi_value mouseDecodeImage(napi_env env, napi_callback_info info) {
 size_t count = 2, length = 0;
 napi_value args[2]; void* input = nullptr; bool buffer = false;
 if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count < 1 ||
     napi_is_buffer(env, args[0], &buffer) != napi_ok || !buffer ||
     napi_get_buffer_info(env, args[0], &input, &length) != napi_ok || !length || length > mouse_image::maxBytes)
  return failure(env, "A bounded image Buffer is required");
 uint32_t maxWidth = mouse_image::maxEdge, maxHeight = mouse_image::maxEdge;
 if (count == 2) {
  napi_valuetype type;
  if (napi_typeof(env, args[1], &type) != napi_ok || type != napi_object) return failure(env, "Invalid image bounds");
  for (const char* key : {"maxWidth", "maxHeight"}) {
   bool present = false; napi_value value; double limit = 0;
   if (napi_has_named_property(env, args[1], key, &present) != napi_ok) return failure(env, "Invalid image bounds");
   if (present) {
    if (napi_get_named_property(env, args[1], key, &value) != napi_ok || napi_get_value_double(env, value, &limit) != napi_ok ||
        !std::isfinite(limit) || limit < 1 || limit > mouse_image::maxEdge || std::floor(limit) != limit)
     return failure(env, "Image bounds must be integer pixels from 1 to 16384");
    if (std::strcmp(key, "maxWidth") == 0) maxWidth = uint32_t(limit); else maxHeight = uint32_t(limit);
   }
  }
 }
 try {
  ComScope com;
  if (FAILED(com.status) && com.status != RPC_E_CHANGED_MODE) throw "Image decoder COM initialization failed";
  ComPtr<IWICImagingFactory> factory;
  checked(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)), "Windows image decoder is unavailable");
  ComPtr<IWICStream> stream;
  checked(factory->CreateStream(&stream), "Cannot allocate image stream");
  // Node's Buffer remains referenced by this synchronous N-API invocation until
  // every decoder/stream has been released, as InitializeFromMemory requires.
  checked(stream->InitializeFromMemory(static_cast<BYTE*>(input), DWORD(length)), "Cannot read image Buffer");
  ComPtr<IWICBitmapDecoder> decoder;
  checked(factory->CreateDecoderFromStream(stream.Get(), nullptr, WICDecodeMetadataCacheOnDemand, &decoder), "Unsupported or damaged image");
  UINT frames = 0;
  checked(decoder->GetFrameCount(&frames), "Image frames are unavailable");
  if (!frames) throw "Image has no frames";
  ComPtr<IWICBitmapFrameDecode> frame;
  checked(decoder->GetFrame(0, &frame), "Cannot open image frame");
  UINT sourceWidth = 0, sourceHeight = 0;
  checked(frame->GetSize(&sourceWidth, &sourceHeight), "Image dimensions are unavailable");
  const uint32_t orientation = orientationOf(frame.Get());
  mouse_image::Plan plan{};
  if (!mouse_image::plan(sourceWidth, sourceHeight, orientation, maxWidth, maxHeight, plan))
   throw "Image exceeds 40 million pixels or 16384 pixels per side";

  ComPtr<IWICColorContext> srgb;
  checked(factory->CreateColorContext(&srgb), "Cannot allocate output color profile");
  checked(srgb->InitializeFromExifColorSpace(1), "Cannot initialize sRGB color space");
  ComPtr<IWICBitmapSource> source = colorSource(factory.Get(), frame.Get(), srgb.Get());
  if (plan.scaledWidth != sourceWidth || plan.scaledHeight != sourceHeight) {
   ComPtr<IWICBitmapScaler> scaler;
   checked(factory->CreateBitmapScaler(&scaler), "Image scaling is unavailable");
   checked(scaler->Initialize(source.Get(), plan.scaledWidth, plan.scaledHeight, WICBitmapInterpolationModeFant), "Cannot scale image");
   checked(scaler.As(&source), "Cannot read scaled image");
  }
  if (plan.transform) {
   // WIC documents quadratic access without buffering for flip/rotation.
   // Cache only the already bounded/scaled pixels before that transform.
   ComPtr<IWICBitmap> bitmap;
   checked(factory->CreateBitmapFromSource(source.Get(), WICBitmapCacheOnLoad, &bitmap), "Cannot buffer image pixels");
   ComPtr<IWICBitmapFlipRotator> transform;
   checked(factory->CreateBitmapFlipRotator(&transform), "Image orientation is unavailable");
   checked(transform->Initialize(bitmap.Get(), WICBitmapTransformOptions(plan.transform)), "Cannot orient image");
   checked(transform.As(&source), "Cannot read oriented image");
  }
  UINT width = 0, height = 0;
  checked(source->GetSize(&width, &height), "Decoded image dimensions are unavailable");
  if (width != plan.width || height != plan.height || uint64_t(width) * height > mouse_image::maxPixels)
   throw "Decoded image bounds differ";

  ComPtr<IStream> output;
  checked(CreateStreamOnHGlobal(nullptr, TRUE, &output), "Cannot allocate image output");
  ComPtr<IWICBitmapEncoder> encoder;
  checked(factory->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder), "PNG encoder is unavailable");
  checked(encoder->Initialize(output.Get(), WICBitmapEncoderNoCache), "Cannot initialize PNG encoder");
  ComPtr<IWICBitmapFrameEncode> encodedFrame;
  checked(encoder->CreateNewFrame(&encodedFrame, nullptr), "Cannot allocate PNG frame");
  checked(encodedFrame->Initialize(nullptr), "Cannot initialize PNG frame");
  checked(encodedFrame->SetSize(width, height), "Cannot set PNG dimensions");
  WICPixelFormatGUID pixelFormat = GUID_WICPixelFormat32bppBGRA;
  checked(encodedFrame->SetPixelFormat(&pixelFormat), "Cannot set PNG pixel format");
  if (!IsEqualGUID(pixelFormat, GUID_WICPixelFormat32bppBGRA)) throw "PNG encoder changed the required pixel format";
  // PNG SetColorContexts requires an ICC Profile, whereas this transform's
  // destination is the public EXIF sRGB context. Mark the converted pixels with
  // PNG's native sRGB chunk instead of passing an incompatible EXIF context.
  ComPtr<IWICMetadataQueryWriter> metadata;
  checked(encodedFrame->GetMetadataQueryWriter(&metadata), "Cannot write PNG color space");
  PROPVARIANT intent{}; intent.vt = VT_UI1; intent.bVal = 0;
  checked(metadata->SetMetadataByName(L"/sRGB/RenderingIntent", &intent), "Cannot preserve PNG color space");
  checked(encodedFrame->WriteSource(source.Get(), nullptr), "Cannot encode image as PNG");
  checked(encodedFrame->Commit(), "Cannot finish PNG frame");
  checked(encoder->Commit(), "Cannot finish PNG image");
  STATSTG stat{};
  checked(output->Stat(&stat, STATFLAG_NONAME), "Cannot measure PNG output");
  if (!stat.cbSize.QuadPart || stat.cbSize.QuadPart > mouse_image::maxBytes) throw "Decoded PNG exceeds 32 MiB";
  LARGE_INTEGER start{};
  checked(output->Seek(start, STREAM_SEEK_SET, nullptr), "Cannot read PNG output");
  std::vector<BYTE> png(size_t(stat.cbSize.QuadPart));
  ULONG read = 0;
  checked(output->Read(png.data(), ULONG(png.size()), &read), "Cannot copy PNG output");
  if (read != png.size()) throw "PNG output is incomplete";
  napi_value result, bytes;
  if (napi_create_buffer_copy(env, png.size(), png.data(), nullptr, &bytes) != napi_ok ||
      napi_create_object(env, &result) != napi_ok || napi_set_named_property(env, result, "png", bytes) != napi_ok ||
      !number(env, result, "width", width) || !number(env, result, "height", height) ||
      !number(env, result, "sourceWidth", sourceWidth) || !number(env, result, "sourceHeight", sourceHeight) ||
      !number(env, result, "orientation", orientation)) return failure(env, "Cannot copy decoded image");
  return result;
 } catch (const char* message) { return failure(env, message); }
 catch (const std::bad_alloc&) { return failure(env, "Cannot allocate bounded image pixels"); }
 catch (...) { return failure(env, "Windows image decoder failed"); }
}
