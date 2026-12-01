package black.mouse.home.flash

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.UUID

/** Owns the transfer and WebView independently of the visible browser screen. */
class FlashService : Service() {
    inner class LocalBinder : Binder() { val service: FlashService get() = this@FlashService }
    private val binder = LocalBinder()
    internal var runtime: FlashRuntime? = null
        private set
    internal var foreground = false
        private set
    private var shareHeld = false
    private var wakeLock: PowerManager.WakeLock? = null
    private var lastProgress = 0L
    private var transferred = 0L
    private var total = 0L

    override fun onCreate() {
        super.onCreate()
        running = this
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Передача файлов Флэш", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Активные передачи между вашими устройствами"
                setShowBadge(false)
            })
    }
    override fun onBind(intent: Intent): IBinder = binder

    internal fun open(intent: Intent): FlashRuntime {
        val prefs = getSharedPreferences("mouse-home-preferences", MODE_PRIVATE)
        val saved = prefs.getString("profile", null)
        val profile = intent.getStringExtra("profileKey") ?: saved ?: "guest-${UUID.randomUUID()}".also {
            check(prefs.edit().putString("profile", it).commit())
        }
        check(saved == null || profile == saved) { "Откройте Флэш из текущего Дома." }
        runtime?.let { existing ->
            if (!existing.disposed && existing.profileKey == profile) return existing
            existing.shutdown()
        }
        return FlashRuntime(this, profile, intent).also { runtime = it }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PAUSE -> runtime?.requestPause()
            ACTION_ACTIVE -> if (runtime?.hasActiveSession == true && !foreground) promote()
        }
        if (runtime == null) stopSelf(startId)
        // System process death never silently starts another session. The user
        // reopens Flash and approves a new invitation against durable offsets.
        return START_NOT_STICKY
    }

    internal fun setTransferActive(active: Boolean): Boolean {
        return updateForeground(active || shareHeld)
    }

    internal fun setShareActive(active: Boolean): Boolean {
        shareHeld = active
        val promoted = updateForeground(active || runtime?.activeTransfer == true)
        if (active && !promoted) shareHeld = false
        if (foreground) getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification())
        return promoted
    }

    private fun updateForeground(active: Boolean): Boolean {
        if (active) {
            if (foreground) return true
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return false
            return try {
                ContextCompat.startForegroundService(this, Intent(this, FlashService::class.java).setAction(ACTION_ACTIVE))
                promote()
                true
            } catch (_: RuntimeException) {
                demote()
                stopSelf()
                false
            }
        }
        demote()
        stopSelf()
        return false
    }

    private fun promote() {
        if (foreground) return
        val notification = notification()
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else startForeground(NOTIFICATION, notification)
        foreground = true
        wakeLock = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Mouse:FlashTransfer").apply {
            setReferenceCounted(false)
            // Android 15 enforces its own six-hour dataSync limit. The finite
            // wake lock is an additional release bound on older Android.
            acquire(6 * 60 * 60 * 1000L)
        }
    }

    internal fun progress(done: Long, expected: Long) {
        transferred = done
        total = expected
        if (!foreground || android.os.SystemClock.elapsedRealtime() - lastProgress < 750) return
        lastProgress = android.os.SystemClock.elapsedRealtime()
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification())
    }

    internal fun runtimeStopped(session: FlashRuntime) {
        if (runtime === session) runtime = null
        shareHeld = false
        demote()
        stopSelf()
    }

    private fun notification(): Notification {
        val open = Intent(this, FlashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("profileKey", runtime?.profileKey)
        val content = PendingIntent.getActivity(this, 55, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val pause = PendingIntent.getService(this, 56, Intent(this, FlashService::class.java).setAction(ACTION_PAUSE), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val sharing = shareHeld && runtime?.activeTransfer != true
        val builder = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle(if (sharing) "Маус · показ Дома" else "Флэш · передача файлов")
            .setContentText(if (sharing) "Сеанс показа активен · можно остановить здесь" else "Можно пользоваться браузером или выключить экран")
            .setContentIntent(content)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null, if (sharing) "Остановить показ" else "Приостановить", pause).build())
        if (!sharing) builder.setProgress(1000, if (total > 0) ((transferred.coerceIn(0, total) * 1000) / total).toInt() else 0, total == 0L)
        return builder.build()
    }

    private fun demote() {
        if (foreground) stopForeground(STOP_FOREGROUND_REMOVE)
        foreground = false
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        transferred = 0
        total = 0
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        // Must return promptly; journals are already committed before ACKs.
        runtime?.shutdown()
        runtime = null
        demote()
        stopSelf(startId)
    }

    override fun onDestroy() {
        runtime?.shutdown()
        runtime = null
        demote()
        if (running === this) running = null
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "mouse-flash-transfer"
        private const val NOTIFICATION = 655
        private const val ACTION_ACTIVE = "black.mouse.home.flash.ACTIVE"
        private const val ACTION_PAUSE = "black.mouse.home.flash.PAUSE"
        @Volatile private var running: FlashService? = null

        /** Called before a profile change, sign-out or entering incognito. */
        @JvmStatic fun stopForPrivacy(context: Context) {
            val service = running ?: return
            // These app entry points run on the UI thread, as does the WebView.
            service.runtime?.shutdown()
            service.runtime = null
            service.demote()
            context.stopService(Intent(context, FlashService::class.java))
        }
    }
}
