package black.mouse.home.model

import org.junit.Assert.*
import org.junit.Test

class RoomWindowLayoutTest {
    private fun page(index: Int) = HomeWindow(id = "window-$index", roomId = "room", url = "https://example.test/$index")

    @Test fun twelvePagesUseEveryTileAndFurtherPagesRemainInOrder() {
        val pages = (1..15).map(::page)
        val layout = RoomWindowLayout.from(pages)
        assertEquals(pages.take(12), layout.tiles)
        assertEquals(pages.drop(12), layout.overflow)
        assertFalse(layout.showAddTile)
        assertEquals(pages, layout.tiles + layout.overflow)
    }

    @Test fun blankDocumentsDoNotConsumeTheTwelvePageCapacity() {
        val pages = (1..12).map(::page)
        val blank = HomeWindow(id = "draft", roomId = "room")
        val source = listOf(blank) + pages
        val layout = RoomWindowLayout.from(source)
        assertEquals(pages, layout.tiles)
        assertTrue(layout.overflow.isEmpty())
        assertFalse(layout.showAddTile)
        assertEquals(blank, source.first())
        assertEquals(13, source.size)
    }

    @Test fun anAvailableSlotOffersAddWithoutCreatingOrReorderingWindows() {
        val pages = (1..11).map(::page)
        val layout = RoomWindowLayout.from(pages)
        assertEquals(pages, layout.tiles)
        assertTrue(layout.overflow.isEmpty())
        assertTrue(layout.showAddTile)
        val empty = RoomWindowLayout.from(emptyList())
        assertTrue(empty.showAddTile)
        assertTrue(empty.tiles.isEmpty())
    }
}
