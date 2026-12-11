package black.mouse.home.media

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.MediaSession
import java.util.UUID

/** Bridges the existing Gecko players to Android. It never extracts media URLs or starts a second player. */
class HomeMediaController(context: Context) {
    private val context = context.applicationContext
    private val handler = Handler(Looper.getMainLooper())
    internal val ownerId = UUID.randomUUID().toString()
    private class Entry(val session: GeckoSession, val windowId: String, val privateMode: Boolean,
                        var source: MediaSourceIdentity) {
        val sourceId = UUID.randomUUID().toString()
        val state = MediaPlaybackState()
        var media: MediaSession? = null
        val featureState = MediaFeatureState(INITIAL_GECKO_FEATURES)
        val features get() = featureState.value
        var title = ""
        var artist = ""
        var album = ""
        var duration: Long? = null
        var position = 0L
        var rate = 1f
        var positionTime = SystemClock.elapsedRealtime()
        var resumeExpiry: Runnable? = null
        val handoff = MediaHandoffState()
        var handoffExpiry: Runnable? = null
        fun retainingHandoff() = handoff.retained(SystemClock.elapsedRealtime())
        fun updateVisibility() { (session as? MediaGeckoSession)?.retainMedia(state.playing,
            state.interrupted || state.resuming || retainingHandoff()) }
    }
    private val entries = linkedMapOf<GeckoSession, Entry>()
    internal val video = VideoVisibility()
    private var selected: Entry? = null
    private var disposed = false
    private var lastNoticeAt = -30_000L
    internal var foreground = false; private set
    var onNotice: (() -> Unit)? = null

    /** Read-only UI projection of an existing live Gecko player. */
    data class NowPlaying(
        val sourceId: String, val windowId: String, val privateMode: Boolean,
        val title: String, val artist: String, val sourceTitle: String, val sourceHost: String,
        val playing: Boolean, val interrupted: Boolean, val transitioning: Boolean,
        val canPlay: Boolean, val canPause: Boolean, val canSeek: Boolean,
        val canPrevious: Boolean, val canNext: Boolean,
        val durationMs: Long?, val positionMs: Long, val playbackRate: Float,
        val positionUpdatedAtMs: Long
    )
    var nowPlaying by mutableStateOf<NowPlaying?>(null)
        private set

    internal data class Source(val windowId: String, val session: GeckoSession)

    internal data class Snapshot(
        val ownerId: String, val sourceId: String, val windowId: String,
        val sourceTitle: String, val sourceHost: String,
        val playing: Boolean, val interrupted: Boolean, val handoff: Boolean,
        val privateMode: Boolean, val title: String, val artist: String, val album: String,
        val features: Long, val duration: Long?, val position: Long, val rate: Float,
        val positionTime: Long
    )

    internal fun snapshot(): Snapshot? {
        val e = selected?.takeIf { it.state.playing } ?: entries.values.lastOrNull { it.state.playing }
            ?: selected?.takeIf { it.state.interrupted || it.state.resuming }
            ?: entries.values.lastOrNull { it.state.interrupted || it.state.resuming }
            ?: selected?.takeIf { it.retainingHandoff() }
            ?: entries.values.lastOrNull { it.retainingHandoff() }
            ?: selected?.takeIf { it.state.controllable }
        selected = e
        if (disposed || e == null) return null
        // Private titles/artists/artwork never enter Android's media history or notifications.
        val handoff = e.retainingHandoff()
        return Snapshot(ownerId, e.sourceId, e.windowId, e.source.title, e.source.host,
            e.state.playing, e.state.interrupted || e.state.resuming, handoff, e.privateMode,
            if (e.privateMode) "Mouse · Инкогнито" else e.title.ifBlank { e.source.title },
            if (e.privateMode) "" else e.artist, if (e.privateMode) "" else e.album,
            if (handoff) MediaSession.Feature.PAUSE or MediaSession.Feature.STOP else e.features,
            e.duration, e.position, e.rate, e.positionTime)
    }

    fun onForegroundChanged(visible: Boolean) {
        if (disposed) return
        foreground = visible
        video.presentation.foreground(visible)
        // A retained session may never have acquired a surface (for example,
        // select followed immediately by Home). Activity stop is still an
        // authoritative hidden request. MediaGeckoSession keeps only actual
        // playback or its bounded interruption active until that intent ends.
        if (!visible) entries.keys.forEach { it.setActive(false) }
        // Becoming visible is not permission to restart a paused website.
        // Only the displayed GeckoView restores its own session's visibility.
        if (visible) publish()
    }

    fun attach(session: GeckoSession, windowId: String, privateMode: Boolean, pageTitle: String, pageUrl: String) {
        if (disposed || entries.containsKey(session)) return
        val entry = Entry(session, windowId, privateMode, mediaSourceIdentity(privateMode, pageTitle, pageUrl))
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
                retainPassiveHandoff(entry)
                cancelResumeExpiry(entry)
                entry.state.deactivated(); entry.updateVisibility()
                // Gecko's handle still targets this same browsing context while
                // inactive. Keep it only for bounded handoff Pause/Stop/focus-loss
                // delivery; callbacks and Play still require an active player.
                if (!entry.retainingHandoff()) releaseInactiveMedia(entry)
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
                // Feature changes belong to the browsing context and can arrive
                // before activation or after deactivation. Cache only this owned
                // session's real report; it does not activate or play any media.
                if (disposed || entries[s] !== entry) return
                entry.featureState.report(features); publish()
            }
            override fun onPlay(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                cancelResumeExpiry(entry)
                cancelHandoff(entry)
                entry.state.played(); entry.updateVisibility(); selected = entry
                publish()
            }
            override fun onPause(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                // Gecko's own focus interruption also emits onPause. Preserve that
                // bounded intent so visibilitychange cannot turn it into a user pause.
                retainPassiveHandoff(entry)
                entry.state.paused(); entry.updateVisibility(); publish()
            }
            override fun onStop(s: GeckoSession, media: MediaSession) {
                if (!owns(s, media)) return
                retainPassiveHandoff(entry)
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

    fun updateSource(session: GeckoSession, pageTitle: String, pageUrl: String) {
        val entry = entries[session] ?: return
        val source = mediaSourceIdentity(entry.privateMode, pageTitle, pageUrl)
        if (entry.source != source) { entry.source = source; publish() }
    }

    private fun entry(sourceId: String?, allowHandoff: Boolean = false): Entry? = if (disposed) null else
        (if (sourceId == null) selected else entries.values.firstOrNull { it.sourceId == sourceId })
            ?.takeIf { (it.state.controllable || allowHandoff && it.retainingHandoff()) && it.session.isOpen }

    internal fun source(sourceId: String): Source? = entry(sourceId, allowHandoff = true)?.let { Source(it.windowId, it.session) }
    internal fun canPlay(sourceId: String): Boolean = entry(sourceId)?.let { it.features and MediaSession.Feature.PLAY != 0L } == true

    fun togglePlayback(sourceId: String) {
        val entry = entry(sourceId, allowHandoff = true) ?: return
        if (entry.state.playing || entry.state.interrupted || entry.state.resuming || entry.retainingHandoff()) pause(sourceId)
        else MediaPlaybackService.requestPlay(context, this, sourceId)
    }
    fun seekTo(sourceId: String, positionMs: Long) = seek(positionMs, sourceId)
    fun previousTrack(sourceId: String) = next(true, sourceId)
    fun nextTrack(sourceId: String) = next(false, sourceId)
    fun stopPlayback(sourceId: String) {
        val entry = entry(sourceId, allowHandoff = true) ?: return
        cancelResumeExpiry(entry)
        cancelHandoff(entry)
        entry.state.stopped(); entry.media?.pause()
        entry.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_PERMANENT_LOSS)
        releaseInactiveMedia(entry)
        entry.updateVisibility()
        if (selected === entry) selected = null
        publish(allowEmptyGrace = false)
    }

    fun detach(session: GeckoSession) {
        video.forget(session)
        val entry = entries.remove(session) ?: return
        cancelResumeExpiry(entry)
        cancelHandoff(entry)
        entry.state.deactivated(); entry.updateVisibility()
        releaseInactiveMedia(entry)
        session.mediaSessionDelegate = null
        if (selected === entry) selected = null
        publish(allowEmptyGrace = false)
    }

    internal fun play(sourceId: String? = null) {
        val e = entry(sourceId)?.takeIf { it.features and MediaSession.Feature.PLAY != 0L } ?: return
        selected = e
        cancelHandoff(e)
        e.state.takeFocusResume()
        e.state.requestedPlay()
        prepareResume(e)
        e.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_GAIN)
        e.media?.play()
        publish()
    }

    internal fun pause(sourceId: String? = null) {
        val e = entry(sourceId, allowHandoff = true) ?: return
        cancelResumeExpiry(e)
        cancelHandoff(e)
        e.state.userPaused(); e.media?.pause(); releaseInactiveMedia(e); e.updateVisibility(); publish()
    }

    internal fun pauseAll() {
        entries.values.filter { it.state.controllable || it.handoff.armed }.forEach { e ->
            cancelResumeExpiry(e)
            cancelHandoff(e)
            e.state.userPaused(); e.media?.pause(); releaseInactiveMedia(e); e.updateVisibility()
        }
        publish()
    }

    internal fun stop() {
        // Browser/service termination stops every owned source; player UI Stop is source-bound.
        entries.values.forEach { e ->
            cancelResumeExpiry(e)
            cancelHandoff(e)
            e.state.stopped()
            e.media?.pause()
            e.media?.notifySystemAudioFocusChange(MediaSession.SYSTEM_AUDIO_FOCUS_PERMANENT_LOSS)
            releaseInactiveMedia(e)
            e.updateVisibility()
        }
        selected = null; publish(allowEmptyGrace = false)
    }

    internal fun seek(position: Long, sourceId: String? = null) {
        val e = entry(sourceId)?.takeIf { it.features and MediaSession.Feature.SEEK_TO != 0L } ?: return
        val bounded = position.coerceAtLeast(0L).let { e.duration?.let(it::coerceAtMost) ?: it }
        e.media?.seekTo(bounded / 1000.0, false)
    }

    internal fun next(previous: Boolean, sourceId: String? = null) {
        val e = entry(sourceId) ?: return
        val feature = if (previous) MediaSession.Feature.PREVIOUS_TRACK else MediaSession.Feature.NEXT_TRACK
        if (e.features and feature == 0L) return
        if (previous) e.media?.previousTrack() else e.media?.nextTrack()
    }

    internal fun focusLost(transient: Boolean) {
        entries.values.filter { it.state.playing || it.state.interrupted || it.state.resuming || it.handoff.armed }.forEach { e ->
            cancelResumeExpiry(e)
            cancelHandoff(e)
            e.state.focusLost(transient)
            e.media?.notifySystemAudioFocusChange(if (transient) MediaSession.SYSTEM_AUDIO_FOCUS_TRANSIENT_LOSS else MediaSession.SYSTEM_AUDIO_FOCUS_PERMANENT_LOSS)
            releaseInactiveMedia(e)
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

    private fun retainPassiveHandoff(entry: Entry) {
        if (!entry.handoff.begin(entry.state.playing, SystemClock.elapsedRealtime())) return
        // Gecko can report pause/stop/deactivation before the page's queued next
        // play completes. This one fixed visibility intent never calls play or
        // claims playback; user commands and focus loss cancel it immediately.
        val expire = object : Runnable {
            override fun run() {
                // An obsolete timeout cannot cancel a newer track's intent.
                if (entry.handoffExpiry !== this || disposed || entries[entry.session] !== entry) return
                val remaining = entry.handoff.remainingMs(SystemClock.elapsedRealtime())
                if (remaining > 0) { handler.postDelayed(this, remaining); return }
                entry.handoffExpiry = null
                entry.handoff.clear(); releaseInactiveMedia(entry); entry.updateVisibility()
                // Visibility retention ends here; the service keeps its separate
                // bounded grace so a slower next track can reuse an existing FGS.
                publish()
            }
        }
        entry.handoffExpiry = expire
        handler.postDelayed(expire, entry.handoff.remainingMs(SystemClock.elapsedRealtime()))
    }

    private fun cancelHandoff(entry: Entry) {
        entry.handoffExpiry?.let(handler::removeCallbacks)
        entry.handoffExpiry = null
        entry.handoff.clear()
    }

    private fun releaseInactiveMedia(entry: Entry) {
        if (entry.state.active) return
        entry.media = null
        entry.title = ""; entry.artist = ""; entry.album = ""
        entry.duration = null; entry.position = 0L
    }

    private fun cancelResumeExpiry(entry: Entry) {
        entry.resumeExpiry?.let(handler::removeCallbacks)
        entry.resumeExpiry = null
    }

    internal fun serviceUnavailable() {
        if (!foreground) focusLost(false)
        val now = SystemClock.elapsedRealtime()
        if (now - lastNoticeAt >= 30_000L) { lastNoticeAt = now; onNotice?.invoke() }
    }

    private fun publish(allowEmptyGrace: Boolean = true) {
        if (disposed) return
        nowPlaying = snapshot()?.let { value ->
            NowPlaying(value.sourceId, value.windowId, value.privateMode, value.title, value.artist,
                value.sourceTitle, value.sourceHost, value.playing, value.interrupted, value.handoff,
                value.features and MediaSession.Feature.PLAY != 0L,
                value.features and MediaSession.Feature.PAUSE != 0L,
                value.features and MediaSession.Feature.SEEK_TO != 0L,
                value.features and MediaSession.Feature.PREVIOUS_TRACK != 0L,
                value.features and MediaSession.Feature.NEXT_TRACK != 0L,
                value.duration, value.position, value.rate, value.positionTime)
        }
        MediaPlaybackService.synchronize(context, this, allowEmptyGrace)
    }

    fun dispose() {
        if (disposed) return
        video.close()
        stop()
        handler.removeCallbacksAndMessages(null)
        entries.keys.toList().forEach { it.mediaSessionDelegate = null }
        entries.clear(); selected = null; nowPlaying = null; onNotice = null; disposed = true
        MediaPlaybackService.release(context, this)
    }

    private companion object {
        // Pinned Gecko 161 MediaController.cpp (9c70d5d48c866afc2e581d6b7ff6de98a1371d99)
        // initializes these keys without emitting supportedkeyschange. Its public
        // Java API has no feature snapshot getter. Only these built-in commands
        // apply before the first report; an explicit report, including NONE,
        // replaces them exactly. Track/ad actions always require a real report.
        val INITIAL_GECKO_FEATURES = MediaSession.Feature.PLAY or MediaSession.Feature.PAUSE or
            MediaSession.Feature.STOP or MediaSession.Feature.SEEK_TO or
            MediaSession.Feature.SEEK_FORWARD or MediaSession.Feature.SEEK_BACKWARD or MediaSession.Feature.FOCUS
    }
}
