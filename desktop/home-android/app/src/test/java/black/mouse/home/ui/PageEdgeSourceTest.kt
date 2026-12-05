package black.mouse.home.ui

import black.mouse.home.engine.BrowserViewportInsets
import org.junit.Assert.*
import org.junit.Test

class PageEdgeSourceTest {
    @Test fun source1GeometrySamplesTheDocumentAndExtendsOnlyBelowTheClearViewport() {
        // Actual failing source1 measurements: host2400, status128, address2106,
        // fade84. The Surface must end at2400, not2528; clear DOM ends at2022.
        val safe = BrowserViewportInsets(top = 128, bottom = 378).fit(1080, 2400)
        val surfaceHeight = 2400 - safe.top
        val edge = requireNotNull(bottomPageEdge(surfaceHeight, safe.bottom))
        assertEquals(2272, surfaceHeight)
        assertEquals(2021, safe.top + edge.sourceTop)
        assertEquals(2022, safe.top + edge.sourceBottom)
        assertEquals(2106 - 84, safe.top + edge.targetTop)
        assertEquals(2400, safe.top + edge.targetBottom)
        assertEquals(1, edge.sourceBottom - edge.sourceTop)
    }

    @Test fun aWhiteNativeToolbarTailCannotPolluteTheContinuedPageEdge() {
        val width = 192
        val edge = requireNotNull(bottomPageEdge(100, 40))
        val red = 0xFFFF1111.toInt(); val blue = 0xFF1111FF.toInt()
        val surface = IntArray(width * 100) { index ->
            if (index / width >= 60) 0xFFFFFFFF.toInt()
            else if (index % width / 4 % 2 == 0) red else blue
        }
        val row = surface.copyOfRange(edge.sourceTop * width, edge.sourceBottom * width)
        val continued = GlassPixels.extendEdgeRow(row, edge.targetBottom - edge.targetTop)
        assertTrue(continued.all { it == red || it == blue })
        assertArrayEquals(row, continued.copyOfRange(0, width))
        val blurred = GlassPixels.progressive(continued, width, 40, false)
        assertArrayEquals(row, blurred.copyOfRange(0, width))
        val first = GlassPixels.roughness(row, width, 1)
        val last = GlassPixels.roughness(blurred.copyOfRange(39 * width, 40 * width), width, 1)
        assertTrue(last < first * .15)
        assertTrue(blurred.all { (it ushr 8 and 255) == 17 && it ushr 24 == 255 })
    }

    @Test fun lastDocumentRowIsUsedEvenWhenEarlierRowsDiffer() {
        val surface = intArrayOf(0xFF000000.toInt(), 0xFF4972A1.toInt(), 0xFFFFFFFF.toInt(), 0xFFFFFFFF.toInt())
        val edge = requireNotNull(bottomPageEdge(surface.size, 2))
        val row = surface.copyOfRange(edge.sourceTop, edge.sourceBottom)
        assertArrayEquals(intArrayOf(0xFF4972A1.toInt(), 0xFF4972A1.toInt()), GlassPixels.extendEdgeRow(row, 2))
        assertEquals(edge.sourceBottom, edge.targetTop)
    }

    @Test fun fullscreenAndOnePixelDocumentStayWithinRealSurfaceBounds() {
        assertNull(bottomPageEdge(2400, 0))
        assertEquals(PageEdgeStrip(0, 1, 1, 100), bottomPageEdge(100, 99))
        assertNull(bottomPageEdge(1, 0))
    }

    @Test fun invalidSourcesCannotInventAPageRow() {
        for (invalid in listOf<() -> Any?>(
            { bottomPageEdge(0, 0) }, { bottomPageEdge(10, -1) },
            { bottomPageEdge(10, 10) }, { bottomPageEdge(10, 11) },
            { GlassPixels.extendEdgeRow(intArrayOf(), 1) },
            { GlassPixels.extendEdgeRow(intArrayOf(0), 0) })) {
            try { invalid(); fail("Invalid page edge accepted") } catch (_: IllegalArgumentException) { }
        }
    }
}
