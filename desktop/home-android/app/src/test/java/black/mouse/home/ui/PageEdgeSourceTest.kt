package black.mouse.home.ui

import black.mouse.home.engine.BrowserViewportInsets
import org.junit.Assert.*
import org.junit.Test

class PageEdgeSourceTest {
    @Test fun source6GeometryEndsThePhysicalSurfaceAtTheClearDocumentAndExtendsOnlyItsPixels() {
        // Actual source6 failure: the long page stopped at the old Surface end
        // 2400, below clear DOM2022. Reserve status128 and address/fade378 in the
        // real child size; only the continued edge pixels may reach host2400.
        val safe = BrowserViewportInsets(top = 128, bottom = 378).fit(1080, 2400)
        val surfaceHeight = 2400 - safe.top - safe.bottom
        val edge = requireNotNull(bottomPageEdge(surfaceHeight, safe.bottom))
        assertEquals(1894, surfaceHeight)
        assertEquals(2022, safe.top + surfaceHeight)
        assertEquals(2021, safe.top + edge.sourceTop)
        assertEquals(2022, safe.top + edge.sourceBottom)
        assertEquals(2106 - 84, safe.top + edge.targetTop)
        assertEquals(2400, safe.top + edge.targetBottom)
        assertEquals(1, edge.sourceBottom - edge.sourceTop)
    }

    @Test fun onlyTheRealSurfaceEdgeFeedsTheProtectedRegionAndItsProgressiveBlur() {
        val width = 192
        val edge = requireNotNull(bottomPageEdge(60, 40))
        val red = 0xFFFF1111.toInt(); val blue = 0xFF1111FF.toInt()
        val surface = IntArray(width * 60) { if (it % width / 4 % 2 == 0) red else blue }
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
        val surface = intArrayOf(0xFF000000.toInt(), 0xFF4972A1.toInt())
        val edge = requireNotNull(bottomPageEdge(surface.size, 2))
        val row = surface.copyOfRange(edge.sourceTop, edge.sourceBottom)
        assertArrayEquals(intArrayOf(0xFF4972A1.toInt(), 0xFF4972A1.toInt()), GlassPixels.extendEdgeRow(row, 2))
        assertEquals(edge.sourceBottom, edge.targetTop)
    }

    @Test fun fullscreenAndOnePixelDocumentStayWithinRealSurfaceBounds() {
        assertNull(bottomPageEdge(2400, 0))
        assertEquals(PageEdgeStrip(0, 1, 1, 100), bottomPageEdge(1, 99))
        assertEquals(PageEdgeStrip(9, 10, 10, 21), bottomPageEdge(10, 11))
        assertNull(bottomPageEdge(1, 0))
    }

    @Test fun invalidSourcesCannotInventAPageRow() {
        for (invalid in listOf<() -> Any?>(
            { bottomPageEdge(0, 0) }, { bottomPageEdge(10, -1) },
            { bottomPageEdge(Int.MAX_VALUE, 1) }, { bottomPageEdge(10, Int.MAX_VALUE) },
            { GlassPixels.extendEdgeRow(intArrayOf(), 1) },
            { GlassPixels.extendEdgeRow(intArrayOf(0), 0) })) {
            try { invalid(); fail("Invalid page edge accepted") } catch (_: IllegalArgumentException) { }
        }
    }
}
