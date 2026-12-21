package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class PageEdgeColorsTest {
    private val top = 0xff202f45.toInt()
    private val bottom = 0xff293b53.toInt()
    private fun sample(pixels: IntArray, previous: PageEdgeColors? = null) =
        PageEdgeColors.fromPreview(pixels, 64, 40, previous)

    @Test fun bothBarsUseDominantBodyIgnoringHeaderFooterAndText() {
        val body = 0xff171d29.toInt()
        val pixels = IntArray(64 * 40) { when (it / 64) {
            in 0..6 -> top
            in 34..39 -> bottom
            else -> body
        } }
        for (index in pixels.indices step 5) pixels[index] = -1
        assertEquals(PageEdgeColors(body, body), sample(pixels))
    }
    @Test fun keepsAStableTintAsTheVideoFramesChange() {
        val first = requireNotNull(sample(IntArray(64 * 40) { 0xff223300.toInt() + it }))
        assertEquals(first.top, first.bottom)
        assertEquals(first, sample(IntArray(64 * 40) { 0xff773300.toInt() + it }, first))
    }
    @Test fun usesTheOnlySolidBandAndRejectsMissingData() {
        assertEquals(PageEdgeColors(top, top), sample(IntArray(64 * 40) { if (it < 64 * 20) top else 0 }))
        assertNull(sample(IntArray(64 * 40)))
        assertNull(sample(IntArray(2)))
    }
}
