package black.mouse.home.media

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.MediaSession
import java.util.UUID

/** Bridges the existing Gecko players to Android. It never extracts URLs or starts a second player. */
class HomeMediaController(context: Context) {
    private val context = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    internal val ownerId = UUID.randomUUID().toString()
    private class Entry(val session: GeckoSession, val privateMode: Boolean) {
        val state = MediaPlaybackState()
        val handoff = MediaHandoffState()
        var media: MediaSession? = null
        var features = MediaSession.Feature.NONE
        var title = ""
        var artist = ""
        var album = ""
        var duration: Long? = null
        var position = 0L
        var rate = 1f
        var positionTime = SystemClock.elapsedRealtime()
        var resumeExpiry: Runnable? = null
        var handoffExpiry: Runnable? = null
        fun updateVisibility() {
            (session as? MediaGeckoSession)?.retainMedia(state.playing,
                state.interrupted || state.resuming || handoff.retained(SystemClock.elapsedRealtime()))
        }
    }
    private val entries = linkedMapOf<GeckoSession, Entry>()
    private var selected: Entry? = null
    private var disposed = false
    private var lastNoticeAt = -30_000L
    internal var foreground = false; private set
    var onNotice: (() -> Unit)? = null

    internal data class Snapshot(
        val ownerId: String, val playing: Boolean, val interrupted: Boolean,
        val privateMode: Boolean, val title: String, val artist: String, val album: String,
        val features: Long, val duration: Long?, val position: Long, val rate: Float,
        val positionTime: Long
    )

    internal fun snapshot(): Snapshot? {
        val e = selected?.takeIf { it.state.playing } ?: entries.values.lastOrNull { it.state.playing }
            ?: selected?.takeIf { it.state.interrupted || it.state.resuming }
            ?: entries.values.lastOrNull { it.state.interrupted || it.state.resuming }
            ?: selected?.takeIf { it.state.controllable }
        selected = e
        if (disposed || e == null) return null
        // Private titles/artists/artwork never enter Android's media history or notifications.
        return Snapshot(ownerId, e.state.playing, e.state.interrupted || e.state.resuming, e.privateMode,
            if (e.privateMode) "Mouse · Инкогнито" else e.title.ifBlank { "Mouse" },
            if (e.privateMode) "" else e.artist, if (e.privateMode) "" else e.album,
            e.features, e.duration, e.position, e.rate, e.positionTime)
    }

    fun onForegroundChanged(visible: Boolean) {
        if (disposed) return
        foreground = visible
        // A retained session may never have acquired a surface (for example,
        // select followed immediately by Home). Activity stop is still an
        // authoritative hidden request. MediaGeckoSession keeps only actual
        // playback or its bounded interruption active until that intent ends.
        if (!visible) entries.keys.forEach { it.setActive(false) }
        // Becoming visible is not permission to restart a paused website.
        // Only the displayed GeckoView restores its own session's visibility.
        if (visible) publish()
    }

    fun attach(session: GeckoSession, privateMode: Boolean) {
        if (disposed || entries.containsKey(session)) return
        val entry = Entry(session, privateMode)
        entries[session] = entry
        fun owns(s: GeckoSession, media: MediaSession): Boolean = !disposed &&
            entries[s] === entry && entry.media === media && entry.state.active
        session.mediaSessionDelegate = object : MediaSession.Delegate {
            override fun onActivated(s: GeckoSession, media: MediaSession) {
                if (disposed || entries[s] !== entry) return
                entry.media = media; entry.state.activated()
            }
            override fun onDeactivated(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                beginHandoff(entry)
                cancelResumeExpiry(entry)
                entry.state.deactivated(); entry.updateVisibility(); entry.media = null
                entry.title = ""; entry.artist = ""; entry.album = ""
                entry.duration = null; entry.position = 0L; entry.features = MediaSession.Feature.NONE
                publish()
            }
            override fun onMetadata(s: GeckoSession, media: MediaSession, meta: MediaSession.Metadata) {
                if (!owns(s, media)) return
                if (!entry.privateMode) {
                    entry.title = mediaText(meta.title); entry.artist = mediaText(meta.artist); entry.album = mediaText(meta.album)
                }
                publish()
            }
            override fun onFeatures(s: GeckoSession, media: MediaSession, features: Long) {
                if (!owns(s, media)) return
                entry.features = features; publish()
            }
            override fun onPlay(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                cancelResumeExpiry(entry)
                clearHandoff(entry)
                entry.state.played(); entry.updateVisibility(); selected = entry
                publish()
            }
            override fun onPause(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                beginHandoff(entry)
                // Gecko's own focus interruption also emits onPause. Preserve that
                // bounded intent so visibilitychange cannot turn it into a user pause.
                entry.state.paused(); entry.updateVisibility(); publish()
            }
            override fun onStop(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                beginHandoff(entry)
                cancelResumeExpiry(entry)
                entry.state.stopped(); entry.updateVisibility(); publish()
            }
            override fun onPositionState(s: GeckoSession, media: MediaSession, position: MediaSession.PositionState) {
                if (!owns(s, media)) return
                entry.duration = mediaMillis(position.duration)
                entry.position = mediaMillis(position.position) ?: 0L
                entry.rate = position.playbackRate.takeIf { it.isFinite() && it >= 0 && it <= 16 }?.toFloat() ?: 1f
                entry.positionTime = SystemClock.elapsedRealtime(); publish()
            }
        }
    }

    fun detach(session: GeckoSession) {
        val entry = entries.remove(session) ?: return
        cancelResumeExpiry(entry)
        clearHandoff(entry)
        entry.state.deactivated(); entry.updateVisibility()
        session.mediaSessionDelegate = null
        if (selected === entry) selected = null
        publish(allowEmptyGrace = false)
    }

    internal fun play() {
        val e = selected?.takeIf { it.state.controllable } ?: return
        e.state.takeFocusResume()
        e.state.requestedPlay()
        prepareResume(e)
        e.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_GAIN)
        e.media?.play()
    }

    internal fun pause() {
        // A natural stop may already have cleared selected/controllable while
        // its page still owns a short handoff. An explicit Pause cancels it too.
        val e = selected?.takeIf { it.state.controllable || it.handoff.armed }
            ?: entries.values.lastOrNull { it.handoff.armed } ?: return
        cancelResumeExpiry(e)
        clearHandoff(e)
        e.state.userPaused(); e.media?.pause(); e.updateVisibility(); publish()
    }

    internal fun pauseAll() {
        entries.values.forEach { e ->
            cancelResumeExpiry(e)
            clearHandoff(e)
            e.state.userPaused(); e.media?.pause(); e.updateVisibility()
        }
        publish()
    }

    internal fun stop() {
        // Stopping the notification is an explicit stop of all media owned by this browser.
        entries.values.forEach { e ->
            cancelResumeExpiry(e)
            clearHandoff(e)
            e.state.stopped()
            e.media?.pause()
            e.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_PERMANENT_LOSS)
            e.updateVisibility()
        }
        selected = null; publish(allowEmptyGrace = false)
    }

    internal fun seek(position: Long) {
        val e = selected?.takeIf { it.state.controllable && it.features and MediaSession.Feature.SEEK_TO != 0L } ?: return
        val bounded = position.coerceAtLeast(0L).let { e.duration?.let(it::coerceAtMost) ?: it }
        e.media?.seekTo(bounded / 1000.0, false)
    }

    internal fun next(previous: Boolean) {
        val e = selected?.takeIf { it.state.controllable } ?: return
        val feature = if (previous) MediaSession.Feature.PREVIOUS_TRACK else MediaSession.Feature.NEXT_TRACK
        if (e.features and feature == 0L) return
        if (previous) e.media?.previousTrack() else e.media?.nextTrack()
    }

    internal fun focusLost(transient: Boolean) {
        entries.values.filter { it.state.playing || it.state.interrupted || it.state.resuming || it.handoff.armed }.forEach { e ->
            cancelResumeExpiry(e)
            clearHandoff(e)
            e.state.focusLost(transient)
            e.media?.notifySystemAudioFocusChange(if (transient) MediaSession.SYSTEM_AUDIO_FOCUS_TRANSIENT_LOSS else MediaSession.SYSTEM_AUDIO_FOCUS_PERMANENT_LOSS)
            e.updateVisibility()
        }
        publish()
    }

    internal fun focusGained() {
        entries.values.filter { it.state.takeFocusResume() }.forEach { e ->
            prepareResume(e)
            e.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_GAIN)
        }
        // Wait for Gecko's onPlay before claiming playback, foreground work or wake lock.
        publish()
    }

    private fun prepareResume(entry: Entry) {
        cancelResumeExpiry(entry)
        // This is an explicit media command or a gain after the engine's own
        // interruption, not autoplay. Make the existing player active before
        // delivering the command; only Gecko onPlay may claim real playback.
        entry.updateVisibility()
        val expire = Runnable {
            entry.resumeExpiry = null
            if (disposed || entries[entry.session] !== entry || !entry.state.resuming) return@Runnable
            entry.state.resumeExpired(); entry.updateVisibility(); publish()
        }
        entry.resumeExpiry = expire
        handler.postDelayed(expire, 5_000L)
    }

    private fun cancelResumeExpiry(entry: Entry) {
        entry.resumeExpiry?.let(handler::removeCallbacks)
        entry.resumeExpiry = null
    }

    private fun beginHandoff(entry: Entry) {
        val now = SystemClock.elapsedRealtime()
        if (!entry.handoff.begin(entry.state.playing, now)) return
        // Gecko emits pause/stop/deactivate before a site's next-track play can
        // complete. Keep visibility for this one fixed window, without claiming
        // playback, keeping a wake lock, or issuing any play command ourselves.
        val expire = Runnable {
            entry.handoffExpiry = null
            entry.handoff.clear()
            if (!disposed && entries[entry.session] === entry) entry.updateVisibility()
        }
        entry.handoffExpiry = expire
        handler.postDelayed(expire, entry.handoff.remainingMs(now))
    }

    private fun clearHandoff(entry: Entry) {
        entry.handoffExpiry?.let(handler::removeCallbacks)
        entry.handoffExpiry = null
        entry.handoff.clear()
    }

    internal fun serviceUnavailable() {
        if (!foreground) focusLost(false)
        val now = SystemClock.elapsedRealtime()
        if (now - lastNoticeAt >= 30_000L) { lastNoticeAt = now; onNotice?.invoke() }
    }

    private fun publish(allowEmptyGrace: Boolean = true) {
        if (!disposed) MediaPlaybackService.synchronize(context, this, allowEmptyGrace)
    }

    fun dispose() {
        if (disposed) return
        stop()
        handler.removeCallbacksAndMessages(null)
        entries.keys.toList().forEach { it.mediaSessionDelegate = null }
        entries.clear(); selected = null; onNotice = null; disposed = true
        MediaPlaybackService.release(context, this)
    }
}
