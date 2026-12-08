package black.mouse.home.engine

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Bounded ICO support: Android's raster decoder does not decode every favicon container. */
object HomeIconDecoder {
    fun decode(bytes: ByteArray): Bitmap? {
        if (bytes.isEmpty() || bytes.size > 262144) return null
        raster(bytes)?.let { return it }
        return runCatching {
            val data = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            if (bytes.size < 22 || data.getShort(0).toInt() != 0 || data.getShort(2).toInt() != 1) return null
            val count = data.getShort(4).toInt() and 65535
            if (count !in 1..32 || 6 + count * 16 > bytes.size) return null
            val entries = (0 until count).map { 6 + it * 16 }.sortedByDescending {
                val width = bytes[it].toInt() and 255; if (width == 0) 256 else width
            }
            for (entry in entries) {
                val length = data.getInt(entry + 8); val offset = data.getInt(entry + 12)
                if (length < 1 || offset < 6 + count * 16 || offset.toLong() + length > bytes.size) continue
                val image = bytes.copyOfRange(offset, offset + length)
                raster(image)?.let { return it }
                dib(image)?.let { return it }
            }
            null
        }.getOrNull()
    }

    private fun raster(bytes: ByteArray): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth !in 1..2048 || bounds.outHeight !in 1..2048) return null
        val options = BitmapFactory.Options().apply { inSampleSize = (maxOf(bounds.outWidth, bounds.outHeight) / 96).coerceAtLeast(1) }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }

    private fun dib(bytes: ByteArray): Bitmap? {
        if (bytes.size < 40) return null
        val data = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val header = data.getInt(0); val width = data.getInt(4); val doubleHeight = data.getInt(8)
        val depth = data.getShort(14).toInt() and 65535
        if (header !in 40..124 || header > bytes.size || width !in 1..256 || doubleHeight !in 2..512 || doubleHeight % 2 != 0 ||
            data.getShort(12).toInt() != 1 || depth !in setOf(24, 32) || data.getInt(16) != 0) return null
        val height = doubleHeight / 2; val rowBytes = ((width * depth + 31) / 32) * 4
        val end = header + rowBytes * height
        if (end > bytes.size) return null
        val pixels = IntArray(width * height)
        var hasAlpha = false
        for (y in 0 until height) for (x in 0 until width) {
            val at = header + (height - 1 - y) * rowBytes + x * (depth / 8)
            val blue = bytes[at].toInt() and 255; val green = bytes[at + 1].toInt() and 255; val red = bytes[at + 2].toInt() and 255
            val alpha = if (depth == 32) bytes[at + 3].toInt() and 255 else 255
            if (depth == 32 && alpha != 0) hasAlpha = true
            pixels[y * width + x] = (alpha shl 24) or (red shl 16) or (green shl 8) or blue
        }
        val maskStride = ((width + 31) / 32) * 4
        if (end + maskStride * height > bytes.size && !hasAlpha) return null
        for (y in 0 until height) for (x in 0 until width) {
            val index = y * width + x
            if (depth == 32 && !hasAlpha) pixels[index] = pixels[index] or (255 shl 24)
            if (end + maskStride * height <= bytes.size) {
                val mask = bytes[end + (height - 1 - y) * maskStride + x / 8].toInt() and 255
                if ((mask and (128 ushr (x % 8))) != 0) pixels[index] = pixels[index] and 0x00ffffff
            }
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
    }
}
