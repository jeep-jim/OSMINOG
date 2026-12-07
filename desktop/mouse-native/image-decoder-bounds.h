#ifndef MOUSE_IMAGE_DECODER_BOUNDS_H
#define MOUSE_IMAGE_DECODER_BOUNDS_H

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace mouse_image {
constexpr uint32_t maxEdge = 16384;
constexpr uint64_t maxPixels = 40000000;
constexpr uint32_t maxBytes = 32 * 1024 * 1024;

struct Plan {
 uint32_t width, height, scaledWidth, scaledHeight, transform;
};

// WIC applies flips before clockwise rotations. These constants are the public
// WICBitmapTransformOptions values; keeping the plan portable lets the exact
// production bounds/orientation calculation run in the non-Windows contract job.
inline bool plan(uint32_t width, uint32_t height, uint32_t orientation,
                 uint32_t limitWidth, uint32_t limitHeight, Plan& result) {
 if (!width || !height || width > maxEdge || height > maxEdge ||
     uint64_t(width) * height > maxPixels || orientation < 1 || orientation > 8 ||
     !limitWidth || !limitHeight || limitWidth > maxEdge || limitHeight > maxEdge) return false;
 const bool rotated = orientation >= 5;
 const uint32_t displayWidth = rotated ? height : width, displayHeight = rotated ? width : height;
 const double scale = std::min({1.0, double(limitWidth) / displayWidth, double(limitHeight) / displayHeight});
 const uint32_t scaledWidth = std::max(1u, uint32_t(std::floor(width * scale)));
 const uint32_t scaledHeight = std::max(1u, uint32_t(std::floor(height * scale)));
 static constexpr uint32_t transforms[] = {0, 0, 0x8, 2, 0x10, 0x11, 1, 0x9, 3};
 result = {rotated ? scaledHeight : scaledWidth, rotated ? scaledWidth : scaledHeight,
           scaledWidth, scaledHeight, transforms[orientation]};
 return result.width <= limitWidth && result.height <= limitHeight;
}
}
#endif
