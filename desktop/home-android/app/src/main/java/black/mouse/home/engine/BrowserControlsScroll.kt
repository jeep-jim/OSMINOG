package black.mouse.home.engine

import kotlin.math.abs

/** Actual root-document scrolling only. A drag never resizes the browser viewport. */
internal class BrowserControlsScroll(private val threshold: Int = 48) {
    var visible = true
        private set
    private var lastY = 0
    private var distance = 0
    private var direction = 0
    private var requested: Boolean? = null

    fun reset(y: Int = 0) { visible = true; anchor(y) }
    fun anchor(y: Int) { lastY = y.coerceAtLeast(0); distance = 0; direction = 0; requested = null }
    fun show() { visible = true; distance = 0; direction = 0; requested = null }

    fun scroll(y: Int) {
        val nextY = y.coerceAtLeast(0)
        val delta = nextY - lastY
        lastY = nextY
        if (nextY == 0) { requested = true; distance = 0; direction = 0; return }
        if (delta == 0) return
        val nextDirection = if (delta > 0) 1 else -1
        if (nextDirection != direction) { distance = 0; direction = nextDirection; requested = null }
        distance = (distance.toLong() + abs(delta.toLong())).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        if (distance >= threshold) requested = direction < 0
    }

    /** Called on pointer-up or after non-touch scrolling has settled. */
    fun settle(): Boolean {
        val next = requested ?: return visible
        visible = next; requested = null; distance = 0
        return visible
    }
}
