package black.mouse.home.media

/** Visibility only, from the first engine transition after observed playback. */
internal class MediaHandoffState {
    var deadlineMs: Long? = null; private set
    val armed get() = deadlineMs != null

    fun begin(wasPlaying: Boolean, nowMs: Long): Boolean {
        if (!wasPlaying || armed) return false
        deadlineMs = nowMs + GRACE_MS
        return true
    }

    fun retained(nowMs: Long): Boolean = deadlineMs?.let { nowMs < it } == true
    fun remainingMs(nowMs: Long): Long = deadlineMs?.let { (it - nowMs).coerceAtLeast(0L) } ?: 0L
    fun clear() { deadlineMs = null }

    companion object { const val GRACE_MS = 5_000L }
}
