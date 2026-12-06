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
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import black.mouse.home.MainActivity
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
                override fun onPause() { owner?.pause() }
                override fun onStop() { owner?.stop() }
                override fun onSeekTo(pos: Long) { owner?.seek(pos) }
                override fun onSkipToNext() { owner?.next(false) }
                override fun onSkipToPrevious() { owner?.next(true) }
            }, handler)
            setSessionActivity(openIntent())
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
            val valid = current != null && intent?.getStringExtra(EXTRA_OWNER) == current.ownerId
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
                        if (takeFocus()) controller.play()
                        refresh(allowPromotion = true)
                    }
                    ACTION_PAUSE -> controller.pause()
                    ACTION_STOP -> controller.stop()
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
        // A user media-control action permits a foreground start even with the screen locked.
        try {
            ContextCompat.startForegroundService(this, commandIntent(ACTION_PLAY, current.ownerId))
        } catch (_: RuntimeException) { current.serviceUnavailable() }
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
                if (!snapshot.interrupted) abandonFocus()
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
        val metadata = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, snapshot.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, snapshot.artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, snapshot.album)
        snapshot.duration?.let { metadata.putLong(MediaMetadata.METADATA_KEY_DURATION, it) }
        nativeSession.setMetadata(metadata.build())
        var actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP
        if (snapshot.features and GeckoMediaSession.Feature.SEEK_TO != 0L) actions = actions or PlaybackState.ACTION_SEEK_TO
        if (snapshot.features and GeckoMediaSession.Feature.NEXT_TRACK != 0L) actions = actions or PlaybackState.ACTION_SKIP_TO_NEXT
        if (snapshot.features and GeckoMediaSession.Feature.PREVIOUS_TRACK != 0L) actions = actions or PlaybackState.ACTION_SKIP_TO_PREVIOUS
        nativeSession.setPlaybackState(PlaybackState.Builder().setActions(actions)
            .setState(if (snapshot.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                snapshot.position, if (snapshot.playing) snapshot.rate else 0f, snapshot.positionTime).build())
    }

    private fun notification(snapshot: HomeMediaController.Snapshot?): Notification {
        val playing = snapshot?.playing == true
        val token = snapshot?.ownerId ?: owner?.ownerId.orEmpty()
        val title = snapshot?.title ?: "Mouse"
        val command = if (playing) ACTION_PAUSE else ACTION_PLAY
        val pending = if (playing) PendingIntent.getService(this, 6621,
            commandIntent(command, token), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        else PendingIntent.getForegroundService(this, 6622,
            commandIntent(command, token), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 6623, commandIntent(ACTION_STOP, token), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(snapshot?.artist?.takeIf { it.isNotBlank() } ?: if (playing) "Воспроизведение в фоне" else "На паузе")
            .setContentIntent(openIntent())
            .setVisibility(if (snapshot?.privateMode == true) Notification.VISIBILITY_SECRET else Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
            .setDeleteIntent(stop)
            .addAction(Notification.Action.Builder(if (playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (playing) "Пауза" else "Воспроизвести", pending).build())
            .addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Остановить", stop).build())
            .setStyle(Notification.MediaStyle().setMediaSession(nativeSession.sessionToken).setShowActionsInCompactView(0, 1))
            .build()
    }

    private fun openIntent(): PendingIntent = PendingIntent.getActivity(this, 6620,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun commandIntent(action: String, token: String) = Intent(this, MediaPlaybackService::class.java)
        .setAction(action).putExtra(EXTRA_OWNER, token)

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
        private const val ACTION_SYNC = "black.mouse.home.media.SYNC"
        private const val ACTION_PLAY = "black.mouse.home.media.PLAY"
        private const val ACTION_PAUSE = "black.mouse.home.media.PAUSE"
        private const val ACTION_STOP = "black.mouse.home.media.STOP"
        private const val PAUSE_GRACE_MS = 30_000L
        private const val IDLE_TIMEOUT_MS = 10 * 60_000L
        private const val WAKE_TIMEOUT_MS = 60_000L
        private const val WAKE_RENEW_MS = 30_000L
        private var owner: HomeMediaController? = null
        private var running: MediaPlaybackService? = null
        private var starting = false
        private var retryAfter = 0L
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
