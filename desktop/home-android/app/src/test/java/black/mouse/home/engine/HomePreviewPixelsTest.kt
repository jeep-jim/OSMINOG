package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class HomePreviewPixelsTest {
    @Test fun textAtEitherExtremeCornerOfAWhiteThumbnailIsRealContent() {
        val pixels = IntArray(360 * 720) { -1 }
        pixels[0] = -0x1000000
        assertTrue(previewHasContent(pixels))
        pixels[0] = -1; pixels[pixels.lastIndex] = -0x1000000
        assertTrue(previewHasContent(pixels))
    }

    @Test fun trulyEmptyBuffersCannotReplaceThePreviousPage() {
        assertFalse(previewHasContent(IntArray(360 * 720) { -1 }))
        assertFalse(previewHasContent(IntArray(360 * 720) { -0x1000000 }))
        assertFalse(previewHasContent(intArrayOf(0, 0x00123456, 0x00ffffff)))
        assertFalse(previewHasContent(IntArray(0)))
    }

    @Test fun anOpaqueColoredPageIsNotMistakenForAnEmptyBuffer() {
        assertTrue(previewHasContent(IntArray(4) { 0xff345678.toInt() }))
    }
}
