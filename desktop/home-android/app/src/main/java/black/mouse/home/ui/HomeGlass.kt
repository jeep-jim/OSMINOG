package black.mouse.home.ui

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.core.graphics.ColorUtils
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import black.mouse.home.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.resume
import kotlin.math.ceil
import kotlin.math.roundToInt

/** One bounded actual page sample, drawn only inside the three floating capsules. */
internal data class GlassFrame(val image: ImageBitmap, val bounds: Rect, val foreground: Color)
internal data class BrowserGlassFrames(val address: GlassFrame? = null)

internal object GlassDiagnostics {
    var frames = 0L; private set
    var maxSamplePixels = 0; private set
    var lastBlurredPixels = 0; private set
    var sourceRoughness = 0.0; private set
    var blurredRoughness = 0.0; private set
    // The physical edges are alpha drawing, never captured or blurred.
    val edgeFrames = 0L
    val maxEdgeSamplePixels = 0
    val barContrastSamples = 0L
    val lastBarSamplePixels = 0
    val maxBarSamplePixels = 0
    val topLuminance = 0.0
    val bottomLuminance = 0.0
    internal fun copied(pixels: Int, before: Double, after: Double) {
        frames++; maxSamplePixels = maxOf(maxSamplePixels, pixels); lastBlurredPixels = pixels
        sourceRoughness = before; blurredRoughness = after
    }
}

private val pageCopyPending = AtomicBoolean(false)
private val lastPageSampleAt = AtomicLong(0)
private fun reserveSample(): Boolean {
    val previous = lastPageSampleAt.get()
    val now = SystemClock.elapsedRealtime()
    return now - previous >= 200 && lastPageSampleAt.compareAndSet(previous, now)
}

@Composable internal fun rememberBrowserGlass(activity: MainActivity, bounds: Rect?, enabled: Boolean): BrowserGlassFrames {
    val state = activity.home
    val controller = activity.controller
    val page = state.current
    var frames by remember(state.profileKey, page?.id, page?.url, state.privateMode, enabled) { mutableStateOf(BrowserGlassFrames()) }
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
                            val width = surface.width; val height = surface.height
                            val target = Rect(area)
                            val intersects = target.intersect(location[0], location[1], location[0] + width, location[1] + height)
                            fun sameGeometry(): Boolean {
                                val current = IntArray(2); surface.getLocationInWindow(current)
                                val holder = surface.holder.surfaceFrame
                                return surface.width == width && surface.height == height &&
                                    holder.width() == width && holder.height() == height && current.contentEquals(location) &&
                                    latestBounds == area
                            }
                            if (intersects && sameGeometry() && reserveSample()) {
                                val source = Rect(target).apply { offset(-location[0], -location[1]) }
                                val scale = minOf(1f, 384f / target.width(), 192f / target.height())
                                val sampleWidth = ceil(target.width() * scale).toInt().coerceIn(1, 384)
                                val sampleHeight = ceil(target.height() * scale).toInt().coerceIn(1, 192)
                                // Copy the real 2D document behind search. No edge-row extension.
                                val bitmap = copySurface(surface, source, sampleWidth, sampleHeight)
                                if (bitmap != null) {
                                    var before = 0.0; var after = 0.0
                                    var foreground = Color(0xFF202126)
                                    val rendered = try { withContext(Dispatchers.Default) {
                                        val pixels = IntArray(sampleWidth * sampleHeight)
                                        bitmap.getPixels(pixels, 0, sampleWidth, 0, 0, sampleWidth, sampleHeight)
                                        before = GlassPixels.roughness(pixels, sampleWidth, sampleHeight)
                                        GlassPixels.blur(pixels, sampleWidth, sampleHeight, 3)
                                        after = GlassPixels.roughness(pixels, sampleWidth, sampleHeight)
                                        foreground = glassForeground(pixels)
                                        Bitmap.createBitmap(pixels, sampleWidth, sampleHeight, Bitmap.Config.ARGB_8888)
                                    } } finally { bitmap.recycle() }
                                    if (valid() && sameGeometry() && controller.visibleBrowserView() === view) {
                                        frames = BrowserGlassFrames(GlassFrame(rendered.asImageBitmap(), target, foreground))
                                        GlassDiagnostics.copied(sampleWidth * sampleHeight, before, after)
                                    } else { rendered.recycle(); frames = BrowserGlassFrames() }
                                }
                            } else if (!intersects || !sameGeometry()) frames = BrowserGlassFrames()
                        } else frames = BrowserGlassFrames()
                    } else frames = BrowserGlassFrames()
                    delay(200)
                }
            } finally { frames = BrowserGlassFrames() }
        }
    }
    return if (enabled && !state.privateMode) frames else BrowserGlassFrames()
}

/** Opacity only at physical edges. No blur, copied website strips, hit targets,
 * or cutoff at the search's upper edge. The reference masks are 70/1280 high.
 */
@Composable internal fun PageEdgeFade(topSafe: Int, bottomSafe: Int, modifier: Modifier = Modifier) {
    val background = MaterialTheme.colorScheme.background
    val color = if (background.luminance() < .3f) background else Color.White
    Box(modifier.testTag("home_page_edge_fade").drawBehind {
        val reference = size.height * (70f / 1280f)
        val top = maxOf(reference, topSafe * 1.4f).coerceAtMost(size.height / 3f)
        val bottom = maxOf(reference, bottomSafe * 1.4f).coerceAtMost(size.height / 3f)
        drawRect(Brush.verticalGradient(0f to color, .5f to color, 1f to color.copy(alpha = 0f), endY = top), size = Size(size.width, top))
        drawRect(Brush.verticalGradient(0f to color.copy(alpha = 0f), .5f to color, 1f to color,
            startY = size.height - bottom, endY = size.height), topLeft = Offset(0f, size.height - bottom), size = Size(size.width, bottom))
    })
}

private fun findSurface(view: View): SurfaceView? {
    if (view is SurfaceView) return view
    if (view is ViewGroup) for (index in 0 until view.childCount) findSurface(view.getChildAt(index))?.let { return it }
    return null
}

private suspend fun copySurface(surface: SurfaceView, source: Rect, width: Int, height: Int): Bitmap? =
    suspendCancellableCoroutine { continuation ->
        if (!pageCopyPending.compareAndSet(false, true)) {
            continuation.resume(null); return@suspendCancellableCoroutine
        }
        val destination = try { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }
            catch (failure: Throwable) { pageCopyPending.set(false); throw failure }
        try {
            PixelCopy.request(surface, source, destination, { result ->
                pageCopyPending.set(false)
                if (result == PixelCopy.SUCCESS && continuation.isActive)
                    continuation.resume(destination) { _, resource, _ -> resource?.recycle() }
                else { destination.recycle(); if (continuation.isActive) continuation.resume(null) }
            }, Handler(Looper.getMainLooper()))
        } catch (failure: Throwable) {
            pageCopyPending.set(false); destination.recycle()
            if (failure is IllegalArgumentException) { if (continuation.isActive) continuation.resume(null) }
            else throw failure
        }
    }

/** The same ten-percent fill and directional edge as the Home glass. */
internal fun Modifier.glassBackdrop(frame: GlassFrame?, tint: Color, radius: Dp = 0.dp): Modifier = composed {
    var origin by remember { mutableStateOf(Offset.Zero) }
    val radiusPx = with(LocalDensity.current) { radius.toPx() }
    val fallback = MaterialTheme.colorScheme.background.copy(alpha = .78f)
    onGloballyPositioned { origin = it.positionInWindow() }.drawWithContent {
        frame?.let {
            drawImage(it.image, dstOffset = IntOffset((it.bounds.left - origin.x).roundToInt(), (it.bounds.top - origin.y).roundToInt()),
                dstSize = IntSize(it.bounds.width(), it.bounds.height()))
        }
        // A private/secure or not-yet-painted frame cannot be sampled. A translucent
        // theme tint then keeps theme ink legible even on an opposite-color website.
        drawRect(if (frame == null) fallback else tint.copy(alpha = .10f))
        if (radiusPx > 0f) drawRoundRect(Brush.linearGradient(listOf(Color.White.copy(alpha = .52f),
            Color.White.copy(alpha = .02f), Color.White.copy(alpha = .16f))),
            cornerRadius = CornerRadius(radiusPx), style = Stroke(width = .7.dp.toPx()))
        drawContent()
    }
}

/** Reuse the already blurred capsule pixels; no extra capture is performed. */
private fun glassForeground(pixels: IntArray): Color {
    var red = 0L; var green = 0L; var blue = 0L
    for (pixel in pixels) {
        red += pixel ushr 16 and 255; green += pixel ushr 8 and 255; blue += pixel and 255
    }
    val count = pixels.size.toDouble().coerceAtLeast(1.0)
    fun filled(sum: Long) = (sum / count * .9 + 25.5).roundToInt().coerceIn(0, 255)
    val background = android.graphics.Color.rgb(filled(red), filled(green), filled(blue))
    val dark = 0xFF202126.toInt(); val light = 0xFFF0F0F4.toInt()
    return Color(if (ColorUtils.calculateContrast(dark, background) >= ColorUtils.calculateContrast(light, background)) dark else light)
}

