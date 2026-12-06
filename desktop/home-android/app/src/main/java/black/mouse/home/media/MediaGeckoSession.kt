package black.mouse.home.media

import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings

/**
 * Keep a user-started player active while its display is detached. GeckoView's
 * maybeSetActive calls this virtual method; the compositor still separately
 * pauses when its Surface is destroyed. No document properties or play() calls
 * are injected. A bounded platform interruption/pending resume keeps the same
 * visibility intent without claiming playback. Idle sessions use the normal lifecycle.
 */
internal class MediaGeckoSession(settings: GeckoSessionSettings) : GeckoSession(settings) {
    private val visibility = MediaVisibilityPolicy()

    @Synchronized override fun setActive(active: Boolean) {
        if (visibility.closed) return
        super.setActive(visibility.requestVisibility(active))
    }

    @Synchronized fun retainMedia(playing: Boolean, interruptedOrResuming: Boolean) {
        if (visibility.closed) return
        super.setActive(visibility.mediaState(playing, interruptedOrResuming))
    }

    @Synchronized override fun close() {
        if (visibility.closed) return
        visibility.close()
        super.setActive(false)
        super.close()
    }
}

/** Serial policy used by the session's synchronized native entry points. */
internal class MediaVisibilityPolicy {
    private var requestedVisible = false
    private var playing = false
    private var interruptedOrResuming = false
    var closed = false; private set
    fun requestVisibility(visible: Boolean): Boolean { requestedVisible = visible; return effective() }
    fun mediaState(isPlaying: Boolean, retainingIntent: Boolean = false): Boolean {
        playing = isPlaying; interruptedOrResuming = retainingIntent; return effective()
    }
    fun close() { closed = true; playing = false; interruptedOrResuming = false; requestedVisible = false }
    private fun effective() = !closed && (requestedVisible || playing || interruptedOrResuming)
}
