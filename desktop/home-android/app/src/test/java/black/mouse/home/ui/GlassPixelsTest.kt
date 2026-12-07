package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class GlassPixelsTest {
    /** Recompute every box independently, without the production rolling sums.
     * Integer rounding happens after each axis, just as in the six-pass contract.
     */
    private fun referenceBlur(source: IntArray, width: Int, height: Int, radius: Int): IntArray {
        var pixels = source.copyOf()
        repeat(3) {
            for (horizontal in listOf(true, false)) {
                val input = pixels
                pixels = IntArray(input.size)
                for (y in 0 until height) for (x in 0 until width) {
                    var alpha = 0; var red = 0; var green = 0; var blue = 0
                    for (offset in -radius..radius) {
                        val sx = if (horizontal) (x + offset).coerceIn(0, width - 1) else x
                        val sy = if (horizontal) y else (y + offset).coerceIn(0, height - 1)
                        val color = input[sy * width + sx]
                        alpha += color ushr 24; red += (color ushr 16) and 255
                        green += (color ushr 8) and 255; blue += color and 255
                    }
                    val count = radius * 2 + 1
                    pixels[y * width + x] = ((alpha / count) shl 24) or ((red / count) shl 16) or
                        ((green / count) shl 8) or (blue / count)
                }
            }
        }
        return pixels
    }

    @Test fun runningSumsMatchIndependentBoxesForEveryRadiusAndClampedEdge() {
        val random = java.util.Random(0x663)
        for ((width, height) in listOf(1 to 1, 1 to 9, 11 to 1, 2 to 3, 7 to 5, 31 to 17)) {
            val source = IntArray(width * height) { random.nextInt() }
            for (radius in 1..32) {
                val actual = source.copyOf()
                GlassPixels.blur(actual, width, height, radius)
                assertArrayEquals("${width}x$height radius=$radius", referenceBlur(source, width, height, radius), actual)
            }
        }
    }

    @Test fun boundedPageSampleMatchesIndependentBoxesIncludingAllAlphaValues() {
        val width = 384; val height = 192
        val random = java.util.Random(0x663B)
        val source = IntArray(width * height) { index ->
            ((index and 255) shl 24) or (random.nextInt() and 0x00FFFFFF)
        }
        val actual = source.copyOf()
        GlassPixels.blur(actual, width, height, 3)
        assertArrayEquals(referenceBlur(source, width, height, 3), actual)
    }

    @Test fun realPixelBlurRemovesHighFrequencyTextureWithoutChangingOpaqueColors() {
        val width = 128; val height = 32
        val pixels = IntArray(width * height) { if ((it % width) / 4 % 2 == 0) 0xFFFF0000.toInt() else 0xFF0000FF.toInt() }
        val before = GlassPixels.roughness(pixels, width, height)
        GlassPixels.blur(pixels, width, height, 7)
        val after = GlassPixels.roughness(pixels, width, height)
        assertTrue(before > 20); assertTrue(after < before * .15)
        assertTrue(pixels.all { it ushr 24 == 255 })
        assertTrue(pixels.any { ((it ushr 16) and 255) in 50..200 && (it and 255) in 50..200 })
    }
    @Test fun uniformBackdropAndSinglePixelStayStable() {
        for ((width, height) in listOf(1 to 1, 1 to 20, 20 to 1, 60 to 30)) {
            val pixels = IntArray(width * height) { 0xFF597A9C.toInt() }
            GlassPixels.blur(pixels, width, height, 7)
            assertTrue(pixels.all { it == 0xFF597A9C.toInt() })
        }
    }
    @Test fun invalidBuffersAndUnboundedRadiusAreRejected() {
        for (action in listOf<() -> Unit>({ GlassPixels.blur(IntArray(3), 2, 2, 7) }, { GlassPixels.blur(IntArray(4), 2, 2, 99) })) {
            try { action(); fail("invalid blur input accepted") } catch (_: IllegalArgumentException) { }
        }
    }
}
