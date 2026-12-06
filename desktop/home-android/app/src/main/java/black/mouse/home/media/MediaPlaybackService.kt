package black.mouse.home.media

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import black.mouse.home.R
import org.mozilla.geckoview.MediaSession as GeckoMediaSession

/** Foreground lifetime for the real Gecko player, with Android lock-screen/headset controls. */
class MediaPlaybackService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var nativeSession: MediaSession
    private lateinit var audio: AudioManager
    private lateinit var focusRequest: AudioFocusRequest
    private var foreground = false
    private var focusHeld = false
    private var focusInterrupted = false
    private var refreshing = false
    private var stopping = false
    private var lastStartId = 0
    private var emptyGraceScheduled = false
    private var quietSince: Long? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var publishedSourceId: String? = null
    private var noisyRegistered = false
    private val demote = Runnable { if (owner?.snapshot()?.playing != true) leaveForeground() }
    private val idleStop = Runnable {
        if (owner?.snapshot()?.playing != true) owner?.stop() ?: finishService()
    }
    private val emptyStop = Runnable { if (owner?.snapshot() == null) { owner = null; finishService() } }
    private val renewWake = object : Runnable {
        override fun run() {
            if (!foreground || owner?.snapshot()?.playing != true) { releaseWake(); return }
            // A missed callback or process failure cannot leave an unbounded wake lock.
            wakeLock?.acquire(WAKE_TIMEOUT_MS)
            handler.postDelayed(this, WAKE_RENEW_MS)
        }
    }
    private val noisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) owner?.pauseAll()
        }
    }

    override fun onCreate() {
        super.onCreate()
        running = this; starting = false
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Воспроизведение Mouse", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Музыка и видео в фоне"
                setShowBadge(false)
            })
        audio = getSystemService(AudioManager::class.java)
        focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAcceptsDelayedFocusGain(false)
            .setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener({ change ->
                when (change) {
                    AudioManager.AUDIOFOCUS_GAIN -> {
                        focusHeld = true; focusInterrupted = false; owner?.focusGained()
                    }
                    AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                        focusHeld = false; focusInterrupted = true; owner?.focusLost(true)
                    }
                    AudioManager.AUDIOFOCUS_LOSS -> {
                        focusHeld = false; focusInterrupted = false; owner?.focusLost(false); abandonFocus()
                    }
                }
            }, handler).build()
        nativeSession = MediaSession(this, "Mouse browser playback").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = requestPlay()
                override fun onPause() { publishedSourceId?.let { owner?.pause(it) } }
                override fun onStop() { publishedSourceId?.let { owner?.stopPlayback(it) } }
                override fun onSeekTo(pos: Long) { publishedSourceId?.let { owner?.seek(pos, it) } }
                override fun onSkipToNext() { publishedSourceId?.let { owner?.next(false, it) } }
                override fun onSkipToPrevious() { publishedSourceId?.let { owner?.next(true, it) } }
                override fun onCustomAction(action: String, extras: Bundle?) {
                    if (action == ACTION_STOP) publishedSourceId?.let { owner?.stopPlayback(it) }
                }
            }, handler)
            setSessionActivity(openIntent(owner?.snapshot()))
            isActive = true
        }
        ContextCompat.registerReceiver(this, noisy, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
        noisyRegistered = true
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        lastStartId = startId; stopping = false; running = this; starting = false
        try {
            val current = owner
            val sourceId = intent?.getStringExtra(EXTRA_SOURCE)
            val valid = current != null && intent?.getStringExtra(EXTRA_OWNER) == current.ownerId &&
                (intent?.action == ACTION_SYNC || sourceId?.let { current.source(it) } != null)
            // A stale PendingIntent after process death never reopens a page or starts playback.
            // Fulfil foreground starts before immediately shutting their stale request down.
            if (!valid) {
                if (!foreground && intent?.action in setOf(ACTION_PLAY, ACTION_SYNC)) promote(current?.snapshot())
                if (current == null) finishService() else refresh()
            } else {
                val controller = requireNotNull(current)
                when (intent?.action) {
                    ACTION_PLAY -> {
                        promote(controller.snapshot())
                        if (controller.canPlay(requireNotNull(sourceId)) && takeFocus()) controller.play(sourceId)
                        refresh(allowPromotion = true)
                    }
                    ACTION_PAUSE -> controller.pause(sourceId)
                    ACTION_STOP -> controller.stopPlayback(requireNotNull(sourceId))
                    ACTION_PREVIOUS -> controller.next(true, sourceId)
                    ACTION_NEXT -> controller.next(false, sourceId)
                    ACTION_SYNC -> {
                        // Playback may already have paused/ended after startForegroundService
                        // was accepted. Fulfil that start promise before inspecting the new state.
                        promote(controller.snapshot())
                        refresh(allowPromotion = true)
                    }
                    else -> refresh()
                }
            }
        } catch (_: RuntimeException) {
            retryAfter = android.os.SystemClock.elapsedRealtime() + 30_000L
            owner?.serviceUnavailable(); finishService()
        }
        return START_NOT_STICKY
    }

    private fun requestPlay() {
        val current = owner ?: return
        val sourceId = publishedSourceId ?: return
        requestPlay(this, current, sourceId)
    }

    private fun takeFocus(): Boolean {
        if (focusHeld) return true
        if (focusInterrupted) return false
        val granted = audio.requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        focusHeld = granted
        if (!granted) owner?.focusLost(false)
        return granted
    }

    internal fun refresh(allowPromotion: Boolean = false, allowEmptyGrace: Boolean = true) {
        if (refreshing || !::nativeSession.isInitialized) return
        refreshing = true
        try {
            var snapshot = owner?.snapshot()
            if (snapshot == null) {
                abandonFocus(); releaseWake()
                publishedSourceId = null
                nativeSession.setSessionActivity(null)
                nativeSession.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, "Mouse").build())
                nativeSession.setPlaybackState(PlaybackState.Builder().setState(PlaybackState.STATE_STOPPED, 0L, 0f).build())
                nativeSession.isActive = false
                if (allowEmptyGrace && foreground && owner != null) {
                    // Track end/deactivation often precedes the next track's onPlay. Keep the
                    // existing FGS briefly; a background app cannot launch a replacement FGS.
                    if (!emptyGraceScheduled) { emptyGraceScheduled = true; handler.postDelayed(emptyStop, PAUSE_GRACE_MS) }
                    getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification(null))
                } else finishService()
                return
            }
            handler.removeCallbacks(emptyStop); emptyGraceScheduled = false; nativeSession.isActive = true
            handler.removeCallbacks(demote); handler.removeCallbacks(idleStop)
            if (snapshot.playing) {
                if (!foreground) {
                    if (allowPromotion || owner?.foreground == true) promote(snapshot)
                    else { owner?.serviceUnavailable(); snapshot = owner?.snapshot() ?: return }
                }
                if (snapshot.playing && (!foreground || !takeFocus())) {
                    if (focusInterrupted) owner?.focusLost(true)
                    snapshot = owner?.snapshot() ?: return
                }
            }
            publishSession(snapshot)
            if (snapshot.playing && foreground) {
                quietSince = null
                if (wakeLock == null) wakeLock = getSystemService(PowerManager::class.java)
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Mouse:MediaPlayback").apply { setReferenceCounted(false) }
                handler.removeCallbacks(renewWake); renewWake.run()
            } else {
                releaseWake()
                if (!snapshot.interrupted && !snapshot.handoff) abandonFocus()
                val now = android.os.SystemClock.elapsedRealtime()
                val started = quietSince ?: now.also { quietSince = it }
                // Short page/playlist transitions can reuse the existing foreground service.
                // Repeated site metadata cannot extend this resource deadline indefinitely.
                handler.postDelayed(demote, (started + (if (snapshot.interrupted) IDLE_TIMEOUT_MS else PAUSE_GRACE_MS) - now).coerceAtLeast(0L))
                handler.postDelayed(idleStop, (started + IDLE_TIMEOUT_MS - now).coerceAtLeast(0L))
            }
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification(snapshot))
        } catch (_: RuntimeException) {
            retryAfter = android.os.SystemClock.elapsedRealtime() + 30_000L
            leaveForeground(); abandonFocus(); owner?.serviceUnavailable(); finishService()
        } finally { refreshing = false }
    }

    private fun publishSession(snapshot: HomeMediaController.Snapshot) {
        publishedSourceId = snapshot.sourceId
        nativeSession.setSessionActivity(openIntent(snapshot))
        val source = MediaSourceIdentity(snapshot.sourceTitle, snapshot.sourceHost).label
        val subtitle = if (snapshot.privateMode) "" else listOf(snapshot.artist, source)
            .filter { it.isNotBlank() }.distinct().joinToString(" · ")
        val metadata = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, snapshot.sourceId)
            .putString(MediaMetadata.METADATA_KEY_TITLE, snapshot.title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, snapshot.title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, if (snapshot.privateMode) "" else source)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION, if (snapshot.privateMode) "" else snapshot.sourceHost)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, subtitle)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, snapshot.album)
        snapshot.duration?.let { metadata.putLong(MediaMetadata.METADATA_KEY_DURATION, it) }
        nativeSession.setMetadata(metadata.build())
        var actions = PlaybackState.ACTION_STOP
        if (snapshot.features and GeckoMediaSession.Feature.PLAY != 0L) actions = actions or PlaybackState.ACTION_PLAY
        if (snapshot.features and GeckoMediaSession.Feature.PAUSE != 0L) actions = actions or PlaybackState.ACTION_PAUSE
        if (snapshot.features and (GeckoMediaSession.Feature.PLAY or GeckoMediaSession.Feature.PAUSE) != 0L)
            actions = actions or PlaybackState.ACTION_PLAY_PAUSE
        if (snapshot.features and GeckoMediaSession.Feature.SEEK_TO != 0L) actions = actions or PlaybackState.ACTION_SEEK_TO
        if (snapshot.features and GeckoMediaSession.Feature.NEXT_TRACK != 0L) actions = actions or PlaybackState.ACTION_SKIP_TO_NEXT
        if (snapshot.features and GeckoMediaSession.Feature.PREVIOUS_TRACK != 0L) actions = actions or PlaybackState.ACTION_SKIP_TO_PREVIOUS
        nativeSession.setPlaybackState(PlaybackState.Builder().setActions(actions)
            .addCustomAction(ACTION_STOP, "Остановить", android.R.drawable.ic_menu_close_clear_cancel)
            .setState(when {
                snapshot.playing -> PlaybackState.STATE_PLAYING
                snapshot.handoff -> PlaybackState.STATE_BUFFERING
                else -> PlaybackState.STATE_PAUSED
            },
                snapshot.position, if (snapshot.playing) snapshot.rate else 0f, snapshot.positionTime).build())
    }

    private fun notification(snapshot: HomeMediaController.Snapshot?): Notification {
        val playing = snapshot?.playing == true
        val pauseAction = playing || snapshot?.interrupted == true || snapshot?.handoff == true
        val token = snapshot?.ownerId ?: owner?.ownerId.orEmpty()
        val sourceId = snapshot?.sourceId.orEmpty()
        val title = snapshot?.title ?: "Mouse"
        val command = if (pauseAction) ACTION_PAUSE else ACTION_PLAY
        val pending = if (pauseAction) PendingIntent.getService(this, 6621,
            commandIntent(this, command, token, sourceId), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        else PendingIntent.getForegroundService(this, 6622,
            commandIntent(this, command, token, sourceId), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 6623, commandIntent(this, ACTION_STOP, token, sourceId), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val source = snapshot?.let { MediaSourceIdentity(it.sourceTitle, it.sourceHost).label }.orEmpty()
        val subtitle = if (snapshot?.privateMode == true) "" else listOf(snapshot?.artist.orEmpty(), source)
            .filter { it.isNotBlank() }.distinct().joinToString(" · ")
        val builder = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.mouse_head)
            .setContentTitle(title)
            .setContentText(subtitle.ifBlank { if (playing) "Воспроизведение в фоне" else "На паузе" })
            .setSubText(if (snapshot?.privateMode == true) "Mouse · Инкогнито" else snapshot?.sourceHost)
            .setContentIntent(openIntent(snapshot))
            .setVisibility(if (snapshot?.privateMode == true) Notification.VISIBILITY_SECRET else Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
            .setDeleteIntent(stop)
        var actionCount = 0
        val compact = mutableListOf<Int>()
        fun addAction(icon: Int, label: String, intent: PendingIntent) {
            builder.addAction(Notification.Action.Builder(icon, label, intent).build())
            if (compact.size < 3) compact.add(actionCount)
            actionCount++
        }
        if (snapshot != null && snapshot.features and GeckoMediaSession.Feature.PREVIOUS_TRACK != 0L) {
            addAction(android.R.drawable.ic_media_previous, "Предыдущий трек", PendingIntent.getService(this, 6624,
                commandIntent(this, ACTION_PREVIOUS, token, sourceId), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        }
        val transportFeature = if (pauseAction) GeckoMediaSession.Feature.PAUSE else GeckoMediaSession.Feature.PLAY
        if (snapshot != null && snapshot.features and transportFeature != 0L) {
            addAction(if (pauseAction) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (pauseAction) "Пауза" else "Воспроизвести", pending)
        }
        if (snapshot != null && snapshot.features and GeckoMediaSession.Feature.NEXT_TRACK != 0L) {
            addAction(android.R.drawable.ic_media_next, "Следующий трек", PendingIntent.getService(this, 6625,
                commandIntent(this, ACTION_NEXT, token, sourceId), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        }
        if (snapshot != null) addAction(android.R.drawable.ic_menu_close_clear_cancel, "Остановить", stop)
        return builder.setStyle(Notification.MediaStyle().setMediaSession(nativeSession.sessionToken)
            .setShowActionsInCompactView(*compact.toIntArray())).build()
    }

    private fun openIntent(snapshot: HomeMediaController.Snapshot?): PendingIntent? = snapshot?.let {
        PendingIntent.getActivity(this, 6620, MediaSourceRoute.intent(this, it.ownerId, it.sourceId),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun promote(snapshot: HomeMediaController.Snapshot?) {
        val notification = notification(snapshot)
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        else startForeground(NOTIFICATION, notification)
        foreground = true
    }

    private fun leaveForeground() {
        releaseWake()
        if (foreground) stopForeground(STOP_FOREGROUND_DETACH)
        foreground = false
    }

    private fun releaseWake() {
        handler.removeCallbacks(renewWake)
        wakeLock?.let { if (it.isHeld) it.release() }; wakeLock = null
    }

    private fun abandonFocus() {
        if (::audio.isInitialized && ::focusRequest.isInitialized && (focusHeld || focusInterrupted)) audio.abandonAudioFocusRequest(focusRequest)
        focusHeld = false; focusInterrupted = false
    }

    private fun finishService() {
        handler.removeCallbacks(demote); handler.removeCallbacks(idleStop); handler.removeCallbacks(emptyStop)
        emptyGraceScheduled = false
        abandonFocus(); leaveForeground()
        if (::nativeSession.isInitialized) nativeSession.isActive = false
        getSystemService(NotificationManager::class.java).cancel(NOTIFICATION)
        stopping = true
        if (running === this) running = null
        if (lastStartId > 0) stopSelfResult(lastStartId) else stopSelf()
    }

    override fun onTaskRemoved(rootIntent: Intent?) { owner?.stop(); super.onTaskRemoved(rootIntent) }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        // Service termination is never permission to restart content in the background.
        val wasCurrent = running === this
        if (wasCurrent) running = null
        if (wasCurrent && !stopping) owner?.focusLost(false)
        abandonFocus(); leaveForeground()
        if (noisyRegistered) unregisterReceiver(noisy)
        if (::nativeSession.isInitialized) { nativeSession.isActive = false; nativeSession.release() }
        if (running == null && !starting) getSystemService(NotificationManager::class.java).cancel(NOTIFICATION)
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "mouse-media-playback"
        private const val NOTIFICATION = 6620
        private const val EXTRA_OWNER = "mediaOwner"
        private const val EXTRA_SOURCE = "mediaSource"
        private const val ACTION_SYNC = "black.mouse.home.media.SYNC"
        private const val ACTION_PLAY = "black.mouse.home.media.PLAY"
        private const val ACTION_PAUSE = "black.mouse.home.media.PAUSE"
        private const val ACTION_STOP = "black.mouse.home.media.STOP"
        private const val ACTION_PREVIOUS = "black.mouse.home.media.PREVIOUS"
        private const val ACTION_NEXT = "black.mouse.home.media.NEXT"
        private const val PAUSE_GRACE_MS = 30_000L
        private const val IDLE_TIMEOUT_MS = 10 * 60_000L
        private const val WAKE_TIMEOUT_MS = 60_000L
        private const val WAKE_RENEW_MS = 30_000L
        private var owner: HomeMediaController? = null
        private var running: MediaPlaybackService? = null
        private var starting = false
        private var retryAfter = 0L
        private fun commandIntent(context: Context, action: String, token: String, sourceId: String) =
            Intent(context, MediaPlaybackService::class.java).setAction(action)
                // Different sources must not overwrite each other's PendingIntent extras.
                .setData(Uri.Builder().scheme("mouse-media").authority("command")
                    .appendPath(token).appendPath(sourceId).appendPath(action).build())
                .putExtra(EXTRA_OWNER, token).putExtra(EXTRA_SOURCE, sourceId)

        internal fun requestPlay(context: Context, controller: HomeMediaController, sourceId: String) {
            if (owner !== controller || !controller.canPlay(sourceId)) return
            // Both native and in-app user controls use the same Android focus/FGS path.
            try {
                ContextCompat.startForegroundService(context, commandIntent(context, ACTION_PLAY, controller.ownerId, sourceId))
            } catch (_: RuntimeException) { controller.serviceUnavailable() }
        }
        /** Observed resource state for the real instrumented playback check. */
        internal fun holdsPlaybackWakeLock(controller: HomeMediaController): Boolean =
            owner === controller && running?.let { it.foreground && it.wakeLock?.isHeld == true } == true
        internal fun synchronize(context: Context, controller: HomeMediaController, allowEmptyGrace: Boolean = true) {
            val snapshot = controller.snapshot()
            if (snapshot == null) {
                if (owner === controller) {
                    if (!allowEmptyGrace) owner = null
                    running?.refresh(allowEmptyGrace = allowEmptyGrace)
                }
                return
            }
            if (owner !== controller) {
                val previous = owner
                owner = controller
                // Publish the new owner before stopping the old one; its callbacks must not
                // tear down this replacement's foreground service or Android media session.
                previous?.stop()
            }
            running?.let { it.refresh(); return }
            if (starting || !snapshot.playing || android.os.SystemClock.elapsedRealtime() < retryAfter) return
            if (!controller.foreground) { controller.serviceUnavailable(); return }
            try {
                starting = true
                ContextCompat.startForegroundService(context, Intent(context, MediaPlaybackService::class.java)
                    .setAction(ACTION_SYNC).putExtra(EXTRA_OWNER, controller.ownerId))
            } catch (_: RuntimeException) {
                starting = false; retryAfter = android.os.SystemClock.elapsedRealtime() + 30_000L
                controller.serviceUnavailable()
            }
        }

        internal fun release(context: Context, controller: HomeMediaController) {
            if (owner === controller) {
                owner = null; running?.refresh()
                context.stopService(Intent(context, MediaPlaybackService::class.java))
            }
        }
    }
}
