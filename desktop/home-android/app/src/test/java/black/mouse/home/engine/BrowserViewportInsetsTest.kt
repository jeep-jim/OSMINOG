package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class BrowserViewportInsetsTest {
    @Test fun measuredStatusCutoutAndAddressRemainIndependent() {
        val insets = BrowserViewportInsets(89, 0, 0, 241).fit(1080, 2400)
        assertEquals(89, insets.top)
        assertEquals(241, insets.bottom)
        assertEquals(2070, 2400 - insets.top - insets.bottom)
        assertEquals(2311, 2400 - insets.top) // Available height before reserving fixed chrome.
    }

    @Test fun keyboardHostUsesOnlyTheMeasuredChromeOverlap() {
        val full = BrowserViewportInsets(89, 0, 0, 241).fit(1080, 2400)
        val keyboard = BrowserViewportInsets(89, 0, 0, 192).fit(1080, 1499)
        assertEquals(1218, 1499 - keyboard.top - keyboard.bottom)
        assertEquals(full, BrowserViewportInsets(89, 0, 0, 241).fit(1080, 2400))
    }

    @Test fun staleRotationGeometryCannotCreateAnEmptySurfaceOrViewport() {
        val insets = BrowserViewportInsets(1000, 500, 600, 2000).fit(400, 700)
        assertEquals(1, 400 - insets.left - insets.right)
        assertEquals(1, 700 - insets.top - insets.bottom)
        assertEquals(0, insets.bottom)
    }

    @Test fun fullscreenRestoresAllNativeInsets() {
        assertEquals(BrowserViewportInsets(), BrowserViewportInsets().fit(2400, 1080))
    }

    @Test fun invalidMeasurementsAreRejected() {
        for (invalid in listOf<() -> Any>(
            { BrowserViewportInsets(top = -1) }, { BrowserViewportInsets(bottom = -1) },
            { BrowserViewportInsets(left = -1) }, { BrowserViewportInsets(right = -1) },
            { BrowserViewportInsets().fit(0, 10) }, { BrowserViewportInsets().fit(10, 0) })) {
            try { invalid(); fail("Invalid physical measurement accepted") } catch (_: IllegalArgumentException) { }
        }
    }
}
