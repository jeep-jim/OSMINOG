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
open class FlashService : Service() {
    internal open val surface: String get() = "files"
    internal open val surfaceActivity: Class<out FlashActivity> get() = FlashActivity::class.java
    private val channel: String get() = CHANNEL
    private val notificationId: Int get() = NOTIFICATION
    inner class LocalBinder : Binder() { val service: FlashService get() = this@FlashService }
    private val binder = LocalBinder()
    internal var runtime: FlashRuntime? = null
        private set
    internal var foreground = false
        private set
    private var wakeLock: PowerManager.WakeLock? = null
    private var lastProgress = 0L
    private var transferred = 0L
    private var total = 0L

    override fun onCreate() {
        super.onCreate()
        running.add(this)
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(channel, "Передача файлов Флэш", NotificationManager.IMPORTANCE_LOW).apply {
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

    private val peerAlertId = 7183
    internal fun alertPeer(name: String, sending: Boolean) {
        val manager = getSystemService(NotificationManager::class.java)
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return
        val key = "flash-peer-requests"
        manager.createNotificationChannel(NotificationChannel(key, "Входящие запросы Флэш", NotificationManager.IMPORTANCE_HIGH))
        val open = Intent(this, surfaceActivity).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("profileKey", runtime?.profileKey)
        val review = PendingIntent.getActivity(this, 7183, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val reject = PendingIntent.getService(this, 7184, Intent(this, javaClass).setAction(ACTION_PAUSE), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        manager.notify(peerAlertId, Notification.Builder(this, key)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(if (sending) "Вам хотят отправить файлы" else "Запрос на получение файлов")
            .setContentText("$name · Сверьте код перед передачей")
            .setContentIntent(review).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null, "Проверить", review).build())
            .addAction(Notification.Action.Builder(null, "Отклонить", reject).build()).build())
    }

    internal fun setTransferActive(active: Boolean): Boolean {
        getSystemService(NotificationManager::class.java).cancel(peerAlertId)
        return updateForeground(active)
    }

    private fun updateForeground(active: Boolean): Boolean {
        if (active) {
            if (foreground) return true
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return false
            return try {
                ContextCompat.startForegroundService(this, Intent(this, javaClass).setAction(ACTION_ACTIVE))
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
        if (Build.VERSION.SDK_INT >= 29) startForeground(notificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else startForeground(notificationId, notification)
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
        getSystemService(NotificationManager::class.java).notify(notificationId, notification())
    }

    internal fun runtimeStopped(session: FlashRuntime) {
        if (runtime === session) runtime = null
        demote()
        stopSelf()
    }

    private fun notification(): Notification {
        val open = Intent(this, surfaceActivity).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("profileKey", runtime?.profileKey)
        val content = PendingIntent.getActivity(this, 55, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val pause = PendingIntent.getService(this, 56, Intent(this, javaClass).setAction(ACTION_PAUSE), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val builder = Notification.Builder(this, channel)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle(if (runtime?.waitingForPeer == true) "Флэш · ожидание подключения" else "Флэш · передача файлов")
            .setContentText("Можно пользоваться Домом или выключить экран")
            .setContentIntent(content)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null, "Приостановить", pause).build())
        builder.setProgress(1000, if (total > 0) ((transferred.coerceIn(0, total) * 1000) / total).toInt() else 0, total == 0L)
        return builder.build()
    }

    private fun demote() {
        getSystemService(NotificationManager::class.java).cancel(peerAlertId)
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
        running.remove(this)
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "mouse-flash-transfer"
        private const val NOTIFICATION = 655
        private const val ACTION_ACTIVE = "black.mouse.home.flash.ACTIVE"
        private const val ACTION_PAUSE = "black.mouse.home.flash.PAUSE"
        private val running = java.util.concurrent.CopyOnWriteArraySet<FlashService>()

        /** Called before a profile change, sign-out or entering incognito. */
        @JvmStatic fun stopForPrivacy(context: Context) {
            // These app entry points run on the UI thread, as does the WebView.
            for (service in running) {
                service.runtime?.shutdown()
                service.runtime = null
                service.demote()
                context.stopService(Intent(context, service.javaClass))
            }
        }
    }
}
