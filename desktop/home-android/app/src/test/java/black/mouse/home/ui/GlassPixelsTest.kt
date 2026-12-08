package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class GlassPixelsTest {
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
