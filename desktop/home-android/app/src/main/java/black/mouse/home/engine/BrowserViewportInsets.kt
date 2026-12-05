package black.mouse.home.engine

/** Physical pixels measured from the current host, system insets and chrome.
 * No CSS, document metrics, predicted keyboard height or device model enters it.
 */
internal data class BrowserViewportInsets(val top: Int = 0, val left: Int = 0, val right: Int = 0, val bottom: Int = 0) {
    init { require(top >= 0 && left >= 0 && right >= 0 && bottom >= 0) }

    /** A transient rotation/chrome measurement must leave a real nonempty
     * surface and document viewport until the new layout measurement arrives.
     */
    fun fit(width: Int, height: Int): BrowserViewportInsets {
        require(width > 0 && height > 0)
        val safeLeft = left.coerceAtMost(width - 1)
        val safeRight = right.coerceAtMost(width - safeLeft - 1)
        val safeTop = top.coerceAtMost(height - 1)
        return BrowserViewportInsets(safeTop, safeLeft, safeRight, bottom.coerceAtMost(height - safeTop - 1))
    }
}
