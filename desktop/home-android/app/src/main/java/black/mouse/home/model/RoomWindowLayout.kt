package black.mouse.home.model

/** Presentation only: every stored window stays in its room and retains its order. */
internal data class RoomWindowLayout(
    val tiles: List<HomeWindow>,
    val overflow: List<HomeWindow>,
    val showAddTile: Boolean
) {
    companion object {
        const val CAPACITY = 12

        fun from(windows: List<HomeWindow>): RoomWindowLayout {
            val pages = windows.filter { it.url != HomeUrls.START }
            return RoomWindowLayout(pages.take(CAPACITY), pages.drop(CAPACITY), pages.size < CAPACITY)
        }
    }
}
