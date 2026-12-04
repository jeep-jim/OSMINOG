package black.mouse.home.port

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.content.res.ColorStateList
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import black.mouse.home.model.HomeUrls
import black.mouse.home.R
import black.mouse.home.tv.TvActivity

/** Explicit owner choice: TV playback/control or an independently accepted Home share. */
class PortEntryActivity : Activity() {
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = getSharedPreferences("mouse-home-preferences", MODE_PRIVATE)
        val profile = intent.getStringExtra("profileKey")
        if (profile == null || profile != prefs.getString("profile", null) || intent.getBooleanExtra("private", false)) { finish(); return }
        val ru = prefs.getString("language", "ru") == "ru"
        val dark = intent.getStringExtra("theme") != "light"
        val background = Color.parseColor(if (dark) "#111218" else "#F5F6FA")
        val foreground = Color.parseColor(if (dark) "#EFF0F8" else "#21232D")
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT; window.navigationBarColor = Color.TRANSPARENT
        WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(background) }
        ViewCompat.setOnApplyWindowInsetsListener(layout) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(dp(20) + bars.left, bars.top, dp(20) + bars.right, dp(20) + bars.bottom); insets
        }
        val header = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        header.addView(ImageButton(this).apply {
            setImageResource(R.drawable.home_back); imageTintList = ColorStateList.valueOf(foreground)
            contentDescription = if (ru) "Вернуться в Дом" else "Return to Home"
            setBackgroundColor(Color.TRANSPARENT); setPadding(dp(12), dp(16), dp(12), dp(16)); minimumWidth = 0
            setOnClickListener { finish() }
        }, LinearLayout.LayoutParams(dp(48), dp(56)))
        header.addView(TextView(this).apply { text = if (ru) "Порт" else "Port"; textSize = 24f; setTextColor(foreground) })
        layout.addView(header)
        layout.addView(TextView(this).apply {
            text = if (ru) "Что подключить?" else "What would you like to connect?"
            textSize = 19f; setTextColor(foreground); setPadding(0, dp(28), 0, dp(20))
        })
        fun launch(target: Class<out Activity>) {
            if (prefs.getString("profile", null) != profile) { finish(); return }
            val next = Intent(this, target).putExtra("profileKey", profile).putExtra("theme", if (dark) "dark" else "light")
            if (target == TvActivity::class.java) intent.getStringExtra("url")?.takeIf { HomeUrls.origin(it) != null }?.let { next.putExtra("url", it) }
            startActivity(next)
        }
        fun choice(label: String, description: String, identifier: Int, target: Class<out Activity>) {
            layout.addView(Button(this).apply {
                id = identifier; text = label; textSize = 18f; setOnClickListener { launch(target) }
            }, LinearLayout.LayoutParams(-1, dp(64)))
            layout.addView(TextView(this).apply { text = description; setTextColor(foreground); textSize = 14f; setPadding(dp(8), dp(8), dp(8), dp(24)) })
        }
        choice(if (ru) "Телевизор" else "Television", if (ru) "Кино на телевизоре, пульт и аэромышь." else "Films on your TV, remote control and air mouse.", R.id.port_television, TvActivity::class.java)
        choice(if (ru) "Показать Дом" else "Share Home", if (ru) "Покажи свой Дом и смотри Дом собеседника после подтверждения." else "Share your Home and view another Home after both owners agree.", R.id.port_home_share, PortActivity::class.java)
        setContentView(layout)
    }
    override fun onResume() {
        super.onResume()
        if (intent.getStringExtra("profileKey") != getSharedPreferences("mouse-home-preferences", MODE_PRIVATE).getString("profile", null)) finish()
    }
}
