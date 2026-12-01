package black.mouse.home.update

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import black.mouse.home.MainActivity
import black.mouse.home.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** Foreground continuation is owned by this service, including when the Settings Activity closes. */
class HomeUpdateService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var wakeLock: PowerManager.WakeLock? = null
    private var operation = 0L
    private var foreground = false
    private var ending = false
    private var lastNotification = 0L
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onCreate() {
        super.onCreate()
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Обновление Дома Мауса", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_CANCEL) { HomeUpdater.cancel(this); finishUpdate(); return START_NOT_STICKY }
        if (intent?.action != ACTION_DOWNLOAD) { finishUpdate(); return START_NOT_STICKY }
        val token = intent.getLongExtra("operation", 0)
        if (ending) { HomeUpdater.serviceFailed(this, token, "interrupted"); stopSelf(startId); return START_NOT_STICKY }
        if (foreground && operation == token) return START_NOT_STICKY
        operation = token
        try {
            val first = notification(HomeUpdater.state(this).value)
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, first, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            else startForeground(NOTIFICATION, first)
            foreground = true
            wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Mouse:AppUpdate").apply {
                setReferenceCounted(false); acquire(15 * 60 * 1000L)
            }
            if (!HomeUpdater.serviceStart(this, token)) { finishUpdate(); return START_NOT_STICKY }
            scope.launch { HomeUpdater.state(this@HomeUpdateService).collectLatest { value ->
                val now = android.os.SystemClock.elapsedRealtime()
                if (foreground && now - lastNotification >= 750) { lastNotification = now; updateNotification(value) }
            } }
        } catch (_: RuntimeException) { HomeUpdater.serviceFailed(this, token, "foreground_unavailable") }
        return START_NOT_STICKY
    }
    @SuppressLint("MissingPermission") // Android permits the required FGS notification even when the runtime notification permission is denied.
    private fun updateNotification(value: UpdateState) {
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification(value))
    }
    private fun notification(value: UpdateState): Notification {
        val open = PendingIntent.getActivity(this, 6551, Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("openUpdates", true),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val cancel = PendingIntent.getService(this, 6552, Intent(this, HomeUpdateService::class.java).setAction(ACTION_CANCEL),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val ru = getSharedPreferences("mouse-home-preferences", MODE_PRIVATE).getString("language", "ru") == "ru"
        return Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.mouse_head)
            .setContentTitle(if (ru) "Обновление Дома Мауса" else "Mouse Home update")
            .setContentText(if (value.phase == "verifying") { if (ru) "Проверяем файл и подпись…" else "Checking the file and signature…" }
                else { if (ru) "Загрузка ${value.candidate?.versionName.orEmpty()} · можно свернуть приложение" else "Downloading ${value.candidate?.versionName.orEmpty()} · you can leave the app" })
            .setContentIntent(open).setOnlyAlertOnce(true).setOngoing(true).setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setProgress(1000, if (value.total > 0) ((value.received.coerceIn(0, value.total) * 1000) / value.total).toInt() else 0, value.phase == "verifying" || value.total <= 0)
            .addAction(Notification.Action.Builder(null, if (ru) "Отменить" else "Cancel", cancel).build()).build()
    }
    internal fun finishUpdate() {
        if (ending) return
        ending = true
        if (foreground) stopForeground(STOP_FOREGROUND_REMOVE)
        foreground = false
        wakeLock?.let { if (it.isHeld) it.release() }; wakeLock = null
        scope.cancel(); stopSelf()
    }
    override fun onTimeout(startId: Int, fgsType: Int) {
        HomeUpdater.serviceFailed(this, operation, "timeout")
        finishUpdate(); stopSelf(startId)
    }
    override fun onDestroy() {
        if (!ending) HomeUpdater.serviceDestroyed(this)
        finishUpdate(); super.onDestroy()
    }
    companion object {
        internal const val ACTION_DOWNLOAD = "black.mouse.home.update.DOWNLOAD"
        internal const val ACTION_CANCEL = "black.mouse.home.update.CANCEL"
        private const val CHANNEL = "mouse-home-update"
        private const val NOTIFICATION = 6551
    }
}
