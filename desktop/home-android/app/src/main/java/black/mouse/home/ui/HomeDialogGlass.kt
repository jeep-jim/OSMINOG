package black.mouse.home.ui

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.Window
import android.view.WindowManager
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import black.mouse.home.MainActivity
import kotlinx.coroutines.*
import java.util.function.Consumer

/** Applies compositor blur when available; otherwise a bounded, once-per-dialog
 * software blur. App-owned dialogs only: Android permission/SAF windows belong to the OS.
 */
internal class DialogGlass(private val activity: Activity, private val window: Window, private val dark: Boolean) : AutoCloseable {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val view = window.decorView
    private val oldBackground = view.background
    private val tint = if (dark) 0xB329282F.toInt() else 0xB3FFFFFF.toInt()
    private var closed = false
    private var epoch = 0
    private var blurListener: Consumer<Boolean>? = null
    private val manager = activity.getSystemService(WindowManager::class.java)
    private val lifecycle = (activity as? LifecycleOwner)?.lifecycle
    private val lifecycleObserver = LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_STOP) { epoch++; window.setBackgroundDrawable(ColorDrawable(if (dark) 0xFF29282F.toInt() else 0xFFF3F3F6.toInt())) }
        if (event == Lifecycle.Event.ON_RESUME) apply()
        if (event == Lifecycle.Event.ON_DESTROY) close()
    }
    private val attachment = object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) = Unit
        override fun onViewDetachedFromWindow(v: View) = close()
    }
    init {
        view.addOnAttachStateChangeListener(attachment)
        lifecycle?.addObserver(lifecycleObserver)
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) { window.isNavigationBarContrastEnforced = false; window.isStatusBarContrastEnforced = false }
        WindowCompat.getInsetsController(window, view).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
        if (Build.VERSION.SDK_INT >= 31) {
            blurListener = Consumer { apply() }
            manager.addCrossWindowBlurEnabledListener(blurListener!!)
        } else apply()
    }
    private fun apply() {
        if (closed) return
        val native = Build.VERSION.SDK_INT >= 31 && manager.isCrossWindowBlurEnabled
        if (native) {
            window.setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
            window.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
            window.attributes = window.attributes.apply { blurBehindRadius = (24 * activity.resources.displayMetrics.density).toInt() }
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
            snapshot()
        }
    }
    private fun snapshot() {
        val generation = ++epoch
        val owner = activity as? MainActivity
        val profile = owner?.home?.profileKey
        val document = owner?.controller?.documentEpoch
        fun valid() = !closed && epoch == generation && !activity.isFinishing && !activity.isDestroyed &&
            owner?.home?.privateMode != true && activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
            window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
            (owner == null || (owner.home.profileKey == profile && owner.controller.documentEpoch == document))
        window.setBackgroundDrawable(ColorDrawable(if (dark) 0xFF29282F.toInt() else 0xFFF3F3F6.toInt()))
        if (!valid()) return
        fun accept(bitmap: Bitmap) {
            if (!valid()) { bitmap.recycle(); return }
            val location = IntArray(2); activity.window.decorView.getLocationOnScreen(location)
            val width = activity.window.decorView.width
            val height = activity.window.decorView.height
            scope.launch {
                val blurred = try { withContext(Dispatchers.Default) {
                    val scale = minOf(1f, 384f / bitmap.width, 768f / bitmap.height)
                    val small = Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true)
                    val pixels = IntArray(small.width * small.height)
                    small.getPixels(pixels, 0, small.width, 0, 0, small.width, small.height)
                    GlassPixels.blur(pixels, small.width, small.height, 9)
                    val result = Bitmap.createBitmap(pixels, small.width, small.height, Bitmap.Config.ARGB_8888)
                    if (small !== bitmap) small.recycle()
                    result
                } } finally { bitmap.recycle() }
                if (valid()) window.setBackgroundDrawable(DialogBackdrop(blurred, view, location[0], location[1], width, height, tint))
                else blurred.recycle()
            }
        }
        val browser = owner?.controller?.visibleBrowserView()
        if (owner != null && browser != null && owner.controller.overviewVisible.not()) {
            try { browser.capturePixels().accept({ bitmap -> if (bitmap != null) accept(bitmap) }, { }) } catch (_: Exception) { }
        } else {
            val source = activity.window.decorView
            if (source.width <= 0 || source.height <= 0) return
            // Home and native dialogs have no separate page surface.
            val scale = minOf(1f, 384f / source.width, 768f / source.height)
            val bitmap = Bitmap.createBitmap((source.width * scale).toInt().coerceAtLeast(1), (source.height * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
            try { PixelCopy.request(activity.window, bitmap, { result -> if (result == PixelCopy.SUCCESS) accept(bitmap) else bitmap.recycle() }, Handler(Looper.getMainLooper())) }
            catch (_: IllegalArgumentException) { bitmap.recycle() }
        }
    }
    override fun close() {
        if (closed) return
        closed = true; epoch++; scope.cancel()
        lifecycle?.removeObserver(lifecycleObserver)
        view.removeOnAttachStateChangeListener(attachment)
        if (Build.VERSION.SDK_INT >= 31) blurListener?.let { manager.removeCrossWindowBlurEnabledListener(it) }
        window.clearFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
        window.setBackgroundDrawable(oldBackground)
    }
}

private class DialogBackdrop(private val bitmap: Bitmap, private val view: View, private val x: Int, private val y: Int,
    private val width: Int, private val height: Int, private val tint: Int) : Drawable() {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    override fun draw(canvas: Canvas) {
        val position = IntArray(2); view.getLocationOnScreen(position)
        canvas.drawBitmap(bitmap, null, RectF((x - position[0]).toFloat(), (y - position[1]).toFloat(), (x + width - position[0]).toFloat(), (y + height - position[1]).toFloat()), paint)
        canvas.drawColor(tint)
    }
    override fun setAlpha(alpha: Int) { paint.alpha = alpha }
    override fun setColorFilter(filter: ColorFilter?) { paint.colorFilter = filter }
    @Deprecated("Deprecated in Android") override fun getOpacity() = PixelFormat.TRANSLUCENT
}

internal fun showGlassDialog(activity: Activity, dialog: Dialog) {
    dialog.show()
    val selected = (activity as? MainActivity)?.home?.theme
        ?: activity.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE).getString("theme", "system")
    val dark = selected == "dark" || (selected == "system" && activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
    dialog.window?.let { DialogGlass(activity, it, dark) }
}

@Composable internal fun GlassDialogWindow() {
    val view = LocalView.current
    val activity = generateSequence(LocalContext.current) { (it as? ContextWrapper)?.baseContext }.filterIsInstance<Activity>().firstOrNull()
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val home = (activity as? MainActivity)?.home
    DisposableEffect(view, activity, dark, home?.profileKey, home?.privateMode, home?.current?.id, home?.current?.url) {
        val window = generateSequence(view) { it.parent as? View }.filterIsInstance<DialogWindowProvider>().firstOrNull()?.window
        val glass = if (activity != null && window != null) DialogGlass(activity, window, dark) else null
        onDispose { glass?.close() }
    }
}

/** Same Material interaction and secure policy; only the window material changes. */
@Composable internal fun GlassAlertDialog(onDismissRequest: () -> Unit, confirmButton: @Composable () -> Unit,
    modifier: Modifier = Modifier, dismissButton: (@Composable () -> Unit)? = null, title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null, properties: DialogProperties = DialogProperties()) {
    androidx.compose.material3.AlertDialog(onDismissRequest = onDismissRequest, confirmButton = confirmButton,
        modifier = modifier, dismissButton = dismissButton, title = { GlassDialogWindow(); title?.invoke() }, text = text,
        properties = properties, containerColor = MaterialTheme.colorScheme.surface.copy(alpha = .68f), tonalElevation = androidx.compose.ui.unit.Dp(0f))
}
