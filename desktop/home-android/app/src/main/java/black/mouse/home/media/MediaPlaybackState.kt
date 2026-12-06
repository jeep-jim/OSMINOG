package black.mouse.home.media

/** Playback truth comes from Gecko callbacks, never from Activity visibility or a timer. */
internal class MediaPlaybackState {
    var active = false; private set
    var playing = false; private set
    var interrupted = false; private set
    var resuming = false; private set
    var stopped = true; private set

    fun activated() { active = true }
    fun played() { if (active) { playing = true; stopped = false; interrupted = false; resuming = false } }
    fun paused() { playing = false }
    fun userPaused() { playing = false; interrupted = false; resuming = false }
    fun stopped() { playing = false; interrupted = false; resuming = false; stopped = true }
    fun deactivated() { stopped(); active = false }
    fun focusLost(transient: Boolean) {
        interrupted = transient && (playing || interrupted || resuming)
        playing = false; resuming = false
    }
    /** The engine resumes only sources that its audio-session interrupt silenced. */
    fun takeFocusResume(): Boolean = (active && interrupted && !stopped).also {
        interrupted = false
        if (it) resuming = true
    }
    fun requestedPlay() { if (controllable) resuming = true }
    fun resumeExpired() { resuming = false }
    val controllable get() = active && !stopped
}

internal fun mediaText(value: String?): String = value.orEmpty()
    .filter { !it.isISOControl() && Character.getType(it) != Character.FORMAT.toInt() }
    .trim().take(200)

internal fun mediaMillis(seconds: Double): Long? = seconds.takeIf { it.isFinite() && it >= 0.0 }
    ?.coerceAtMost(Long.MAX_VALUE / 1000.0)?.times(1000)?.toLong()
