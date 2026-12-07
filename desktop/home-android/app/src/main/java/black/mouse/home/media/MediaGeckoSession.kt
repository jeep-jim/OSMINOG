package black.mouse.home.media

import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoDisplay

/**
 * Keep a user-started player active while its display is detached. GeckoView's
 * maybeSetActive calls this virtual method; the compositor still separately
 * pauses when its Surface is destroyed. No document properties or play() calls
 * are injected. A bounded interruption, pending resume or natural track handoff
 * keeps visibility intent without claiming playback. Idle sessions use the normal lifecycle.
 */
internal class MediaGeckoSession(settings: GeckoSessionSettings) : DisplayTrackingGeckoSession(settings) {
    private val visibility = MediaVisibilityPolicy()
    // Main-thread document identity; selecting another window is not navigation.
    internal var previewDocumentEpoch = 0L; private set
    internal fun notePreviewDocumentStart() { previewDocumentEpoch++ }
    @Synchronized internal fun captureDisplay(): GeckoDisplay? = currentDisplayForCapture().takeUnless { visibility.closed }

    @Synchronized override fun setActive(active: Boolean) {
        if (visibility.closed) return
        super.setActive(visibility.requestVisibility(active))
    }

    @Synchronized fun retainMedia(playing: Boolean, retainingIntent: Boolean) {
        if (visibility.closed) return
        super.setActive(visibility.mediaState(playing, retainingIntent))
    }

    @Synchronized override fun close() {
        if (visibility.closed) return
        clearDisplayForCapture()
        visibility.close()
        super.setActive(false)
        super.close()
    }
}

/** Serial policy used by the session's synchronized native entry points. */
internal class MediaVisibilityPolicy {
    private var requestedVisible = false
    private var playing = false
    private var retainedIntent = false
    var closed = false; private set
    fun requestVisibility(visible: Boolean): Boolean { requestedVisible = visible; return effective() }
    fun mediaState(isPlaying: Boolean, retainingIntent: Boolean = false): Boolean {
        playing = isPlaying; retainedIntent = retainingIntent; return effective()
    }
    fun close() { closed = true; playing = false; retainedIntent = false; requestedVisible = false }
    private fun effective() = !closed && (requestedVisible || playing || retainedIntent)
}
