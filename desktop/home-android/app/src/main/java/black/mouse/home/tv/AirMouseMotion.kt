package black.mouse.home.tv

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt

/** Relative rotation, independent of magnetic north; output is 1/1000 of the TV display. */
internal class AirMouseMotion {
    private var yaw: Double? = null
    private var pitch = 0.0
    private var lastTime = 0L
    private var remainderX = 0.0
    private var remainderY = 0.0

    fun reset() { yaw = null; lastTime = 0; remainderX = 0.0; remainderY = 0.0 }

    fun update(nextYaw: Double, nextPitch: Double, timestamp: Long): Pair<Int, Int>? {
        if (!nextYaw.isFinite() || !nextPitch.isFinite() || timestamp <= 0) { reset(); return null }
        val previousYaw = yaw
        val elapsed = timestamp - lastTime
        val horizontal = if (previousYaw == null) 0.0 else angle(nextYaw - previousYaw)
        val vertical = angle(nextPitch - pitch)
        yaw = nextYaw; pitch = nextPitch; lastTime = timestamp
        // Re-centre on first sample, suspension, or a discontinuous sensor estimate.
        if (previousYaw == null || elapsed !in 1..250_000_000L || abs(horizontal) > .35 || abs(vertical) > .35) {
            remainderX = 0.0; remainderY = 0.0; return null
        }
        // Keep fractional movement so a slow deliberate movement still works.
        remainderX += horizontal * 1050.0
        remainderY += -vertical * 1050.0
        val dx = if (abs(remainderX) >= 1.5) remainderX.roundToInt().coerceIn(-180, 180) else 0
        val dy = if (abs(remainderY) >= 1.5) remainderY.roundToInt().coerceIn(-180, 180) else 0
        remainderX -= dx; remainderY -= dy
        return if (dx == 0 && dy == 0) null else dx to dy
    }

    private fun angle(value: Double): Double {
        var result = value % (2 * PI)
        if (result > PI) result -= 2 * PI
        if (result < -PI) result += 2 * PI
        return result
    }
}
