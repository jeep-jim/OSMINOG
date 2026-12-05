package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class ProgressiveGlassPixelsTest {
    private val width = 192
    private val height = 80
    private fun texture() = IntArray(width * height) {
        if ((it % width) / 4 % 2 == 0) 0xFFFF1111.toInt() else 0xFF1111FF.toInt()
    }
    private fun rowRoughness(pixels: IntArray, row: Int) =
        GlassPixels.roughness(pixels.copyOfRange(row * width, (row + 1) * width), width, 1)

    @Test fun bothProtectedEdgesBlurRealTextureWhileTheClearBoundaryStaysExact() {
        val source = texture()
        for (top in listOf(false, true)) {
            val result = GlassPixels.progressive(source, width, height, top)
            val protected = if (top) 0 else height - 1
            val clear = if (top) height - 1 else 0
            assertArrayEquals(source.copyOfRange(clear * width, (clear + 1) * width),
                result.copyOfRange(clear * width, (clear + 1) * width))
            assertTrue(rowRoughness(result, protected) < rowRoughness(source, protected) * .15)
            assertTrue(result.all { it ushr 24 == 255 })
            assertArrayEquals(texture(), source)
        }
    }

    @Test fun blurStrengthIncreasesContinuouslyTowardsTheProtectedEdge() {
        val result = GlassPixels.progressive(texture(), width, height, false)
        val rows = listOf(0, 16, 32, 48, 64, height - 1).map { rowRoughness(result, it) }
        rows.zipWithNext().forEach { (clearer, stronger) -> assertTrue("Unexpected reverse blur step: $rows", stronger <= clearer + .05) }
        assertTrue(rows[1] < rows[0])
        assertTrue(rows[3] < rows[1])
    }

    @Test fun uniformLightDarkAndTransparentSourcesDoNotAcquireAnAppTint() {
        for (color in listOf(0xFFFFFFFF.toInt(), 0xFF000000.toInt(), 0x7F597A9C)) {
            for ((w, h) in listOf(1 to 1, 1 to 20, 40 to 1, 32 to 24)) {
                val source = IntArray(w * h) { color }
                for (top in listOf(false, true)) assertArrayEquals(source, GlassPixels.progressive(source, w, h, top))
            }
        }
    }

    @Test fun broadDifferentPageColorsRemainAtTheirOriginalHorizontalLocations() {
        val source = IntArray(width * height) { if (it % width < width / 2) 0xFFFF1111.toInt() else 0xFF1111FF.toInt() }
        val result = GlassPixels.progressive(source, width, height, false)
        for (row in listOf(0, height / 2, height - 1)) {
            assertEquals(0xFFFF1111.toInt(), result[row * width + 16])
            assertEquals(0xFF1111FF.toInt(), result[row * width + width - 17])
        }
    }

    @Test fun invalidDimensionsAndBuffersAreRejected() {
        for (action in listOf<() -> Any>(
            { GlassPixels.progressive(IntArray(3), 2, 2, true) },
            { GlassPixels.progressive(IntArray(0), 0, 4, false) })) {
            try { action(); fail("Invalid progressive pixel buffer accepted") } catch (_: IllegalArgumentException) { }
        }
    }
}
