package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class PageControlsInkTest {
    @Test fun oppositePlayerAndAddressRegionsChooseIndependentReadableInk() {
        val pixels = IntArray(80) { if (it < 40) 0xFF000000.toInt() else 0xFFFFFFFF.toInt() }
        val before = pixels.copyOf()
        assertEquals(PageControlsInk.LIGHT, PageControlsInk.foreground(pixels, 10, 8, 0, 0, 10, 4))
        assertEquals(PageControlsInk.DARK, PageControlsInk.foreground(pixels, 10, 8, 0, 4, 10, 8))
        // A combined average chooses dark ink even though the player's region is black.
        assertEquals(PageControlsInk.DARK, PageControlsInk.foreground(pixels, 10, 8))
        assertArrayEquals(before, pixels)
    }

    @Test fun reversedRegionsDoNotInheritTheOtherControlsInk() {
        val pixels = IntArray(80) { if (it < 40) 0xFFFFFFFF.toInt() else 0xFF000000.toInt() }
        assertEquals(PageControlsInk.DARK, PageControlsInk.foreground(pixels, 10, 8, 0, 0, 10, 4))
        assertEquals(PageControlsInk.LIGHT, PageControlsInk.foreground(pixels, 10, 8, 0, 4, 10, 8))
    }

    @Test fun screenOffsetsAndFractionalDownsamplingStayInsideTheOneSample() {
        val frame = GlassSampleRegion(100, 1500, 1100, 1900)
        assertEquals(GlassSampleRegion(0, 0, 100, 40), PageControlsInk.sampleRegion(frame, frame, 100, 40))
        assertEquals(GlassSampleRegion(5, 0, 95, 20),
            PageControlsInk.sampleRegion(frame, GlassSampleRegion(153, 1501, 1047, 1699), 100, 40))
        assertEquals(GlassSampleRegion(99, 39, 100, 40),
            PageControlsInk.sampleRegion(frame, GlassSampleRegion(1099, 1899, 1100, 1900), 100, 40))
    }

    @Test fun uncoveredOrEmptyControlsRequireTheThemeFallbackInsteadOfAnotherRegion() {
        val frame = GlassSampleRegion(100, 1500, 1100, 1900)
        for (control in listOf(GlassSampleRegion(100, 1400, 1100, 1600),
            GlassSampleRegion(99, 1500, 1100, 1900), GlassSampleRegion(100, 1500, 1101, 1900),
            GlassSampleRegion(100, 1500, 1100, 1901), GlassSampleRegion(100, 1500, 100, 1600))) {
            assertNull(PageControlsInk.sampleRegion(frame, control, 100, 40))
        }
    }
}
