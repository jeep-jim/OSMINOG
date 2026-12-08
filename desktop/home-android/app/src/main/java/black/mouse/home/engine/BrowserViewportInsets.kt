package black.mouse.home.engine

/** Physical pixels measured from the current host, system insets and chrome.
 * No CSS, document metrics, predicted keyboard height or device model enters it.
 */
internal data class BrowserViewportInsets(
    val top: Int = 0, val left: Int = 0, val right: Int = 0, val bottom: Int = 0,
    // Extra room for the last normal-flow element is scroll range, not a
    // second toolbar. Bottom-fixed controls meet the visible native controls.
    val endScrollGap: Int = 0,
    // Normal-flow clearance follows native chrome even when a site menu owns
    // the bottom of the document viewport.
    val scrollOverlay: Int = bottom
) {
    init { require(top >= 0 && left >= 0 && right >= 0 && bottom >= 0 && endScrollGap >= 0 && scrollOverlay >= 0) }

    val scrollBottom: Int get() = maxOf(bottom, scrollOverlay) + endScrollGap

    /** A transient rotation/chrome measurement must leave a real nonempty
     * surface and document viewport until the new layout measurement arrives.
     */
    fun fit(width: Int, height: Int): BrowserViewportInsets {
        require(width > 0 && height > 0)
        val safeLeft = left.coerceAtMost(width - 1)
        val safeRight = right.coerceAtMost(width - safeLeft - 1)
        val safeTop = top.coerceAtMost(height - 1)
        return BrowserViewportInsets(safeTop, safeLeft, safeRight,
            bottom.coerceAtMost(height - safeTop - 1), endScrollGap.coerceAtMost(height),
            scrollOverlay.coerceAtMost(height - safeTop - 1))
    }
}

/** Shared by the unchanged painted fade and the reachable top-control edge. */
internal fun browserEdgeFadeExtent(height: Float, systemInset: Int): Float =
    maxOf(height * (70f / 1280f), systemInset * 1.4f).coerceAtMost(height / 3f)
