package black.mouse.home.ui

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import black.mouse.home.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.math.ceil
import kotlin.math.roundToInt

/** A transient, already blurred copy of only the pixels underneath the address controls.
 * PixelCopy reads Gecko's SurfaceView, never the containing chrome. No full-screen
 * recording, disk cache, permission, image encoding or network path is involved.
 */
internal data class GlassFrame(val image: ImageBitmap, val bounds: Rect)

internal object GlassDiagnostics {
    var frames = 0L; private set
    var maxSamplePixels = 0; private set
    var lastBlurredPixels = 0; private set
    var sourceRoughness = 0.0; private set
    var blurredRoughness = 0.0; private set
    internal fun copied(pixels: Int, before: Double, after: Double) {
        frames++; maxSamplePixels = maxOf(maxSamplePixels, pixels); lastBlurredPixels = pixels
        sourceRoughness = before; blurredRoughness = after
    }
}

@Composable internal fun rememberPageGlass(activity: MainActivity, bounds: Rect?, enabled: Boolean): GlassFrame? {
    val state = activity.home
    val controller = activity.controller
    val page = state.current
    var frame by remember(state.profileKey, page?.id, page?.url, state.privateMode, enabled) { mutableStateOf<GlassFrame?>(null) }
    val latestBounds by rememberUpdatedState(bounds)
    LaunchedEffect(activity, state.profileKey, page?.id, page?.url, state.privateMode, enabled) {
        if (!enabled || state.privateMode) return@LaunchedEffect
        activity.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            try {
                while (isActive) {
                    val profile = state.profileKey
                    val windowId = state.activeWindowId
                    val epoch = controller.documentEpoch
                    fun valid() = enabled && !state.privateMode && state.profileKey == profile && state.activeWindowId == windowId &&
                        controller.documentEpoch == epoch && activity.accountReady && !activity.startupLocked &&
                        !controller.overviewVisible && activity.hasWindowFocus() &&
                        activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                        activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
                    val view = controller.visibleBrowserView()
                    val area = latestBounds
                    if (valid() && view != null && area != null && !area.isEmpty) {
                        val surface = findSurface(view)
                        if (surface != null && surface.holder.surface.isValid) {
                            val location = IntArray(2); surface.getLocationInWindow(location)
                            val source = Rect(area).apply { offset(-location[0], -location[1]); inset(-24, -24) }
                            if (source.intersect(0, 0, surface.width, surface.height)) {
                                // At most 384 × 192 pixels, one request in flight, at most five per second.
                                val scale = minOf(1f, 384f / source.width(), 192f / source.height())
                                val width = ceil(source.width() * scale).toInt().coerceAtLeast(1)
                                val height = ceil(source.height() * scale).toInt().coerceAtLeast(1)
                                val bitmap = copySurface(surface, source, width, height)
                                if (bitmap != null) {
                                    var before = 0.0; var after = 0.0
                                    val blurred = try { withContext(Dispatchers.Default) {
                                        val pixels = IntArray(width * height)
                                        bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
                                        before = GlassPixels.roughness(pixels, width, height)
                                        GlassPixels.blur(pixels, width, height, 7)
                                        after = GlassPixels.roughness(pixels, width, height)
                                        Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
                                    } } finally { bitmap.recycle() }
                                    if (valid() && controller.visibleBrowserView() === view) {
                                        frame = GlassFrame(blurred.asImageBitmap(), Rect(source).apply { offset(location[0], location[1]) })
                                        GlassDiagnostics.copied(width * height, before, after)
                                    } else { blurred.recycle(); frame = null }
                                } else frame = null
                            } else frame = null
                        } else frame = null
                    } else frame = null
                    delay(200)
                }
            } finally { frame = null }
        }
    }
    return if (enabled && !state.privateMode) frame else null
}

private fun findSurface(view: View): SurfaceView? {
    if (view is SurfaceView) return view
    if (view is ViewGroup) for (index in 0 until view.childCount) findSurface(view.getChildAt(index))?.let { return it }
    return null
}

private suspend fun copySurface(surface: SurfaceView, source: Rect, width: Int, height: Int): Bitmap? =
    suspendCancellableCoroutine { continuation ->
        val destination = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        try {
            PixelCopy.request(surface, source, destination, { result ->
                if (result == PixelCopy.SUCCESS && continuation.isActive) continuation.resume(destination)
                else { destination.recycle(); if (continuation.isActive) continuation.resume(null) }
            }, Handler(Looper.getMainLooper()))
        } catch (_: IllegalArgumentException) { destination.recycle(); if (continuation.isActive) continuation.resume(null) }
    }

/** Draw the right region of the same blurred frame in every separate glass capsule. */
internal fun Modifier.glassBackdrop(frame: GlassFrame?, tint: Color): Modifier = composed {
    var origin by remember { mutableStateOf(Offset.Zero) }
    onGloballyPositioned { origin = it.positionInWindow() }.drawWithContent {
        frame?.let {
            drawImage(it.image, dstOffset = IntOffset((it.bounds.left - origin.x).roundToInt(), (it.bounds.top - origin.y).roundToInt()),
                dstSize = IntSize(it.bounds.width(), it.bounds.height()))
        }
        drawRect(if (frame == null) tint.copy(alpha = 1f) else tint)
        drawContent()
    }
}

