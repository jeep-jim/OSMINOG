package black.mouse.home.flash

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** Compact visible host. The foreground service owns active transfer state. */
class FlashActivity : Activity() {
    private var runtime: FlashRuntime? = null
    private var bound = false
    private lateinit var body: LinearLayout
    private var pendingPicker: Triple<Int, Int, Intent?>? = null
    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            try {
                val session = (binder as FlashService.LocalBinder).service.open(intent)
                runtime = session
                body.removeAllViews()
                session.attach(this@FlashActivity)
                body.addView(session.content, LinearLayout.LayoutParams(-1, -1))
                pendingPicker?.let { (request, result, data) -> session.pickerResult(request, result, data) }
                pendingPicker = null
            } catch (error: Exception) {
                AlertDialog.Builder(this@FlashActivity).setMessage(error.message ?: "Не удалось открыть Флэш.")
                    .setPositiveButton("Закрыть") { _, _ -> finish() }.show()
            }
        }
        override fun onServiceDisconnected(name: ComponentName?) { runtime = null; finish() }
    }
    private fun dp(value: Int) = (resources.displayMetrics.density * value).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getBooleanExtra("private", false)) { finish(); return }
        val dark = intent.getStringExtra("theme")?.let { it == "dark" }
            ?: ((resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES)
        val background = Color.parseColor(if (dark) "#111218" else "#F5F6FA")
        val foreground = Color.parseColor(if (dark) "#EFF0F8" else "#21232D")
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(background) }
        ViewCompat.setOnApplyWindowInsetsListener(layout) { view, insets ->
            val system = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(system.left, system.top, system.right, maxOf(system.bottom, ime.bottom))
            insets
        }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(4), 0, dp(16), 0) }
        bar.addView(Button(this).apply {
            text = "‹"; textSize = 28f; contentDescription = "Вернуться в Дом"; setTextColor(foreground)
            setBackgroundColor(Color.TRANSPARENT); minWidth = 0; minimumWidth = 0
            setPadding(0, 0, 0, 0); setOnClickListener { requestClose() }
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
        bar.addView(TextView(this).apply { text = "Флэш"; textSize = 18f; setTextColor(foreground); gravity = Gravity.CENTER_VERTICAL; typeface = android.graphics.Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(0, dp(48), 1f))
        layout.addView(bar)
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(TextView(this).apply { text = "Подготавливаем передачу…"; setTextColor(foreground); setPadding(dp(16), dp(20), dp(16), 0) })
        layout.addView(body, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(layout)
        bound = bindService(Intent(this, FlashService::class.java).putExtras(intent), connection, Context.BIND_AUTO_CREATE)
        if (!bound) finish()
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !getPreferences(MODE_PRIVATE).getBoolean("notificationAsked", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notificationAsked", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 655)
        }
    }

    private fun requestClose() {
        val session = runtime
        if (session?.activeTransfer == true && !session.backgroundActive) {
            AlertDialog.Builder(this).setTitle("Приостановить передачу?")
                .setMessage("Для передачи в фоне разрешите уведомления Дома Мауса. Полученные части сохранены, их можно продолжить позже.")
                .setNegativeButton("Продолжить", null)
                .setPositiveButton("Приостановить") { _, _ -> session.requestPause(); finish() }.show()
        } else finish()
    }

    @Deprecated("Back returns to the browser; active background transfers remain in the notification")
    override fun onBackPressed() = requestClose()

    @Deprecated("A single SAF result host keeps compatibility with API 26")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val session = runtime
        if (session == null) pendingPicker = Triple(requestCode, resultCode, data)
        else session.pickerResult(requestCode, resultCode, data)
    }

    override fun onDestroy() {
        runtime?.detach(this)
        runtime = null
        if (bound) { unbindService(connection); bound = false }
        super.onDestroy()
    }
}
