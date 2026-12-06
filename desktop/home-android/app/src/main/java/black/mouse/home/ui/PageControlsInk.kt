package black.mouse.home.ui

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.pow
import kotlin.math.roundToInt

internal data class GlassSampleRegion(val left: Int, val top: Int, val right: Int, val bottom: Int)

/** Pure read-only selection from an existing blur sample, including its ten-percent white fill. */
internal object PageControlsInk {
    const val DARK = 0xFF202126.toInt()
    const val LIGHT = 0xFFF0F0F4.toInt()

    fun sampleRegion(frame: GlassSampleRegion, control: GlassSampleRegion, width: Int, height: Int): GlassSampleRegion? {
        if (width <= 0 || height <= 0 || frame.left >= frame.right || frame.top >= frame.bottom ||
            control.left >= control.right || control.top >= control.bottom ||
            control.left < frame.left || control.top < frame.top ||
            control.right > frame.right || control.bottom > frame.bottom) return null
        val left = floor((control.left - frame.left).toDouble() * width / (frame.right - frame.left)).toInt().coerceIn(0, width - 1)
        val top = floor((control.top - frame.top).toDouble() * height / (frame.bottom - frame.top)).toInt().coerceIn(0, height - 1)
        val right = ceil((control.right - frame.left).toDouble() * width / (frame.right - frame.left)).toInt().coerceIn(left + 1, width)
        val bottom = ceil((control.bottom - frame.top).toDouble() * height / (frame.bottom - frame.top)).toInt().coerceIn(top + 1, height)
        return GlassSampleRegion(left, top, right, bottom)
    }

    fun foreground(pixels: IntArray, width: Int, height: Int,
        left: Int = 0, top: Int = 0, right: Int = width, bottom: Int = height): Int {
        require(width > 0 && height > 0 && pixels.size == width * height)
        require(left in 0 until right && right <= width && top in 0 until bottom && bottom <= height)
        var red = 0L; var green = 0L; var blue = 0L
        for (y in top until bottom) for (x in left until right) {
            val pixel = pixels[y * width + x]
            red += pixel ushr 16 and 255; green += pixel ushr 8 and 255; blue += pixel and 255
        }
        val count = ((right - left) * (bottom - top)).toDouble()
        fun filled(sum: Long) = (sum / count * .9 + 25.5).roundToInt().coerceIn(0, 255)
        val background = (0xFF shl 24) or (filled(red) shl 16) or (filled(green) shl 8) or filled(blue)
        return if (contrast(DARK, background) >= contrast(LIGHT, background)) DARK else LIGHT
    }

    private fun contrast(first: Int, second: Int): Double {
        val a = luminance(first) + .05; val b = luminance(second) + .05
        return maxOf(a, b) / minOf(a, b)
    }

    private fun luminance(color: Int): Double {
        fun channel(shift: Int): Double {
            val value = (color ushr shift and 255) / 255.0
            return if (value <= .04045) value / 12.92 else ((value + .055) / 1.055).pow(2.4)
        }
        return channel(16) * .2126 + channel(8) * .7152 + channel(0) * .0722
    }
}
