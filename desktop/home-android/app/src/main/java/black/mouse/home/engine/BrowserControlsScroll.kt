package black.mouse.home.engine

/** Hide after deliberate document travel. Reveal on the first short reversal,
 * even while the finger is still down or a previous fling is coasting. */
internal class BrowserControlsScroll(private val threshold: Int = 48,
    private val revealThreshold: Int = (threshold / 6).coerceAtLeast(1)) {
    var visible = true
        private set
    private var anchorY = 0
    private var lastY = 0
    private var hidePending = false

    fun reset(y: Int = 0) { visible = true; anchor(y) }
    fun anchor(y: Int) { lastY = y.coerceAtLeast(0); anchorY = lastY; hidePending = false }
    fun show() { visible = true; anchor(lastY) }

    fun scroll(y: Int) {
        lastY = y.coerceAtLeast(0)
        if (lastY == 0) { show(); return }
        if (!visible || hidePending) {
            anchorY = maxOf(anchorY, lastY)
            if (anchorY - lastY >= revealThreshold) show()
        } else {
            anchorY = minOf(anchorY, lastY)
            if (lastY - anchorY >= threshold) {
                hidePending = true
                anchorY = lastY
            }
        }
    }

    /** Only hiding waits for pointer-up. Never wait for inertia to finish. */
    fun settle(): Boolean {
        if (hidePending) { visible = false; anchor(lastY) }
        return visible
    }
}
