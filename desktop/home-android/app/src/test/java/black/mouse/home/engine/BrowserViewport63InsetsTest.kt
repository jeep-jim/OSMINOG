package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.ceil

class BrowserViewport63InsetsTest {
    @Test fun unchangedPaintedFadeDefinesTheFirstReachableTopPixel() {
        assertEquals(70f, browserEdgeFadeExtent(1280f, 32), .0001f)
        assertEquals(131.25f, browserEdgeFadeExtent(2400f, 89), .0001f)
        assertEquals(132, ceil(browserEdgeFadeExtent(2400f, 89).toDouble()).toInt())
        assertEquals(124.6f, browserEdgeFadeExtent(1080f, 89), .0001f)
        assertEquals(100f / 3f, browserEdgeFadeExtent(100f, 80), .0001f)
    }

    @Test fun fixedFooterMeetsVisibleSearchWhileLastFlowElementKeepsItsOwnClearance() {
        // Example measured host/row, 1.5 density: the old 32dp scroll reserve
        // plus the row's 8dp top padding displaced a footer by 60 physical px.
        val hostBottom = 1280; val addressRowTop = 1114
        val visibleControlTop = addressRowTop + 12
        val insets = BrowserViewportInsets(top = 70, bottom = hostBottom - visibleControlTop, endScrollGap = 48)
            .fit(576, 1280)
        assertEquals(154, insets.bottom)
        assertEquals(202, insets.scrollBottom)
        assertEquals(1126, hostBottom - insets.bottom)
        assertEquals(60, insets.scrollBottom + 12 - insets.bottom)
        assertEquals(48, insets.scrollBottom - insets.bottom)
    }

    @Test fun reducedKeyboardHostDoesNotReserveTheKeyboardAgain() {
        val reduced = BrowserViewportInsets(top = 125, bottom = 168, endScrollGap = 96).fit(1080, 1499)
        assertEquals(1331, 1499 - reduced.bottom)
        assertEquals(264, reduced.scrollBottom)
        assertEquals(1206, 1499 - reduced.top - reduced.bottom)
    }

    @Test fun fullScreenRestoresBothFixedAndFlowInsets() {
        val fullScreen = BrowserViewportInsets().fit(2400, 1080)
        assertEquals(0, fullScreen.top)
        assertEquals(0, fullScreen.bottom)
        assertEquals(0, fullScreen.scrollBottom)
    }

    @Test fun staleMeasurementsKeepOneDocumentPixelAndBoundOnlyTheExtraScrollRange() {
        val stale = BrowserViewportInsets(top = 1000, bottom = 900, endScrollGap = 2000).fit(400, 700)
        assertEquals(1, 700 - stale.top - stale.bottom)
        assertEquals(700, stale.endScrollGap)
        try { BrowserViewportInsets(endScrollGap = -1); fail("Negative scroll clearance accepted") }
        catch (_: IllegalArgumentException) { }
    }
}
