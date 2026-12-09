package black.mouse.home.engine

import kotlin.math.abs
import kotlin.math.max

/** One passive pull gesture. The caller owns page/session and input delivery. */
internal class PagePullRefreshGesture(
    private val touchSlopPx: Float,
    private val triggerDistancePx: Float,
    private val longPressTimeoutMs: Long,
) {
    init {
        require(touchSlopPx.isFinite() && touchSlopPx >= 0f)
        require(triggerDistancePx.isFinite() && triggerDistancePx > touchSlopPx)
        require(longPressTimeoutMs > 0)
    }

    private var sequence = 0L
    private var activeToken: Long? = null
    private var allowed: Boolean? = null
    private var startX = 0f
    private var startY = 0f
    private var startedAt = 0L
    private var lastEventAt = 0L
    private var dragging = false
    private var distancePx = 0f

    /** Pending Gecko ownership never displays an armed pull. */
    val progress: Float
        get() = if (activeToken != null && allowed == true && dragging)
            (distancePx / triggerDistancePx).coerceIn(0f, 1.5f) else 0f

    fun begin(x: Float, y: Float, eventTime: Long): Long {
        cancel()
        val token = ++sequence
        if (x.isFinite() && y.isFinite() && eventTime >= 0) {
            activeToken = token
            startX = x
            startY = y
            startedAt = eventTime
            lastEventAt = eventTime
        }
        return token
    }

    /** A denied, ended or replaced gesture cannot be revived by a late reply. */
    fun resolve(token: Long, allowed: Boolean) {
        if (activeToken != token) return
        if (!allowed) cancel() else this.allowed = true
    }

    fun move(x: Float, y: Float, eventTime: Long, pointerCount: Int = 1) {
        if (activeToken == null) return
        if (pointerCount != 1 || !x.isFinite() || !y.isFinite() || eventTime < lastEventAt) {
            cancel()
            return
        }
        lastEventAt = eventTime
        val dx = x - startX
        val dy = y - startY
        if (!dx.isFinite() || !dy.isFinite()) {
            cancel()
            return
        }
        if (!dragging) {
            // Time spent awaiting APZ after a real drag is fine; a stationary
            // long press before the drag belongs to selection/context actions.
            if (eventTime - startedAt >= longPressTimeoutMs) {
                cancel()
                return
            }
            if (max(abs(dx), abs(dy)) <= touchSlopPx) return
            if (dy <= abs(dx) * 1.5f) {
                cancel()
                return
            }
            dragging = true
        }
        // Do not turn an upward/horizontal gesture into refresh later. A pull
        // may retreat toward its origin, but release uses its current distance.
        if (dy < 0f || (abs(dx) > touchSlopPx && dy <= abs(dx) * 1.5f)) {
            cancel()
            return
        }
        distancePx = dy
    }

    fun release(x: Float, y: Float, eventTime: Long): Boolean {
        move(x, y, eventTime)
        val refresh = activeToken != null && allowed == true && dragging && distancePx >= triggerDistancePx
        cancel()
        return refresh
    }

    fun cancel() {
        activeToken = null
        allowed = null
        dragging = false
        distancePx = 0f
    }
}
