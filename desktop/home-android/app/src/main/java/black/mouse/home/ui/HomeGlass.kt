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
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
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

/** Transient bounded page-edge strips shared by chrome and progressive blur,
 * plus two tiny once-per-second samples for legible system icons.
 * PixelCopy reads Gecko's SurfaceView, never the containing chrome. No full-screen
 * recording, disk cache, permission, image encoding or network path is involved.
 */
internal data class GlassFrame(val image: ImageBitmap, val bounds: Rect)
internal data class BrowserGlassFrames(val address: GlassFrame? = null, val top: GlassFrame? = null, val bottom: GlassFrame? = null)
internal const val BROWSER_GLASS_FADE_DP = 32

internal object GlassDiagnostics {
    var frames = 0L; private set
    var maxSamplePixels = 0; private set
    var lastBlurredPixels = 0; private set
    var sourceRoughness = 0.0; private set
    var blurredRoughness = 0.0; private set
    var barContrastSamples = 0L; private set
    var lastBarSamplePixels = 0; private set
    var maxBarSamplePixels = 0; private set
    var topLuminance = 0.0; private set
    var bottomLuminance = 0.0; private set
    var edgeFrames = 0L; private set
    var maxEdgeSamplePixels = 0; private set
    internal fun copied(pixels: Int, before: Double, after: Double) {
        frames++; maxSamplePixels = maxOf(maxSamplePixels, pixels); lastBlurredPixels = pixels
        sourceRoughness = before; blurredRoughness = after
    }
    internal fun barsSampled(pixels: Int, top: Double, bottom: Double) {
        barContrastSamples++; lastBarSamplePixels = pixels; maxBarSamplePixels = maxOf(maxBarSamplePixels, pixels)
        topLuminance = top; bottomLuminance = bottom
    }
    internal fun edgesCopied(pixels: Int) { edgeFrames++; maxEdgeSamplePixels = maxOf(maxEdgeSamplePixels, pixels) }
}

// Shared across effect/page restarts. Cancellation must not let a new request
// overlap a PixelCopy that is still owned by the compositor's pending callback.
private val pageCopyPending = AtomicBoolean(false)
private val lastPageSampleAt = AtomicLong(0)
private val lastBarSampleAt = AtomicLong(0)
private fun reserveSample(clock: AtomicLong, interval: Long): Boolean {
    val previous = clock.get()
    val now = SystemClock.elapsedRealtime()
    return now - previous >= interval && clock.compareAndSet(previous, now)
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
                            val hostLocation = IntArray(2); view.getLocationInWindow(hostLocation)
                            val safe = view.browserInsets
                            val hostWidth = view.width; val hostHeight = view.height
                            val surfaceWidth = hostWidth - safe.left - safe.right
                            val surfaceHeight = hostHeight - safe.top
                            fun sameGeometry(): Boolean {
                                val current = IntArray(2); surface.getLocationInWindow(current)
                                val holder = surface.holder.surfaceFrame
                                return surfaceWidth > 0 && surfaceHeight > 0 &&
                                    view.browserInsets == safe && view.width == hostWidth && view.height == hostHeight &&
                                    surface.width == surfaceWidth && surface.height == surfaceHeight &&
                                    holder.width() == surfaceWidth && holder.height() == surfaceHeight &&
                                    location[0] == hostLocation[0] + safe.left && location[1] == hostLocation[1] + safe.top &&
                                    current.contentEquals(location)
                            }
                            if (!sameGeometry()) {
                                frames = BrowserGlassFrames()
                                delay(200)
                                continue
                            }
                            val strip = bottomPageEdge(surfaceHeight, safe.bottom)
                            if (strip != null) {
                                val source = Rect(0, strip.sourceTop, surfaceWidth, strip.sourceBottom)
                                val target = Rect(location[0], location[1] + strip.targetTop,
                                    location[0] + surfaceWidth, location[1] + strip.targetBottom)
                                // One shared bottom strip supplies both capsules and the progressive
                                // edge. Continue the real last document row, since Gecko clears the
                                // expanded native toolbar area below it. Top adds at most 384×96.
                                val scale = minOf(1f, 384f / target.width(), 192f / target.height())
                                val width = ceil(target.width() * scale).toInt().coerceIn(1, 384)
                                val height = ceil(target.height() * scale).toInt().coerceIn(1, 192)
                                val bitmap = if (reserveSample(lastPageSampleAt, 200)) copySurface(surface, source, width, 1) else null
                                if (bitmap != null) {
                                    var before = 0.0; var after = 0.0
                                    val rendered = try { withContext(Dispatchers.Default) {
                                        val row = IntArray(width)
                                        bitmap.getPixels(row, 0, width, 0, 0, width, 1)
                                        val pixels = GlassPixels.extendEdgeRow(row, height)
                                        before = GlassPixels.roughness(pixels, width, height)
                                        val edge = Bitmap.createBitmap(GlassPixels.progressive(pixels, width, height, false), width, height, Bitmap.Config.ARGB_8888)
                                        GlassPixels.blur(pixels, width, height, 7)
                                        after = GlassPixels.roughness(pixels, width, height)
                                        Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888) to edge
                                    } } finally { bitmap.recycle() }
                                    val top = if (valid() && sameGeometry()) copyTopEdge(surface, location[0], location[1]) else null
                                    if (valid() && sameGeometry() && controller.visibleBrowserView() === view) {
                                        frames = BrowserGlassFrames(GlassFrame(rendered.first.asImageBitmap(), target), top,
                                            GlassFrame(rendered.second.asImageBitmap(), Rect(target)))
                                        GlassDiagnostics.copied(width * height, before, after)
                                        if (top != null) GlassDiagnostics.edgesCopied(top.image.width * top.image.height + width * height)
                                    } else { rendered.first.recycle(); rendered.second.recycle(); frames = BrowserGlassFrames() }
                                }
                            } else frames = BrowserGlassFrames()
                            // Transparent bars follow their actual page backdrop,
                            // independently of the app's chosen theme. Read only
                            // two tiny edge samples, at most once per second.
                            if (valid() && sameGeometry() && reserveSample(lastBarSampleAt, 1000)) {
                                val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
                                val topHeight = insets?.getInsets(WindowInsetsCompat.Type.statusBars())?.top ?: 0
                                val bottomHeight = insets?.getInsets(WindowInsetsCompat.Type.navigationBars())?.bottom ?: 0
                                // The protected status region uses an extension of the actual
                                // first page row, not an app-theme fill. Sample that same edge.
                                val top = Rect(0, 0, surface.width, 1)
                                val documentBottom = surfaceHeight - safe.bottom
                                val bottom = Rect(0, documentBottom - 1, surface.width, documentBottom)
                                if (topHeight > 0 && bottomHeight > 0 &&
                                    top.intersect(0, 0, surface.width, surface.height) && bottom.intersect(0, 0, surface.width, surface.height)) {
                                    val topLight = sampleLuminance(surface, top)
                                    val bottomLight = if (topLight != null && valid() && sameGeometry()) sampleLuminance(surface, bottom) else null
                                    if (topLight != null && bottomLight != null && valid() && sameGeometry() && controller.visibleBrowserView() === view) {
                                        WindowCompat.getInsetsController(activity.window, activity.window.decorView).apply {
                                            isAppearanceLightStatusBars = darkBarIcons(isAppearanceLightStatusBars, topLight)
                                            isAppearanceLightNavigationBars = darkBarIcons(isAppearanceLightNavigationBars, bottomLight)
                                        }
                                        GlassDiagnostics.barsSampled(64 * 2, topLight, bottomLight)
                                    }
                                }
                            }
                        } else frames = BrowserGlassFrames()
                    } else frames = BrowserGlassFrames()
                    delay(200)
                }
            } finally {
                frames = BrowserGlassFrames()
                // Home/private/background no longer uses a sampled page ink.
                // Restore only this Activity window; app dialogs own their bars.
                if (!activity.isFinishing && !activity.isDestroyed) activity.applyAppearance()
            }
        }
    }
    return if (enabled && !state.privateMode) frames else BrowserGlassFrames()
}

/** Extend only the page's edge into the status/cutout protection. Rows that
 * overlap actual page content keep their original position. The top sample is
 * bounded separately and never captures the containing window/chrome.
 */
private suspend fun copyTopEdge(surface: SurfaceView, x: Int, y: Int): GlassFrame? {
    if (y <= 0) return null
    val targetHeight = y
    val scale = minOf(1f, 384f / surface.width, 96f / targetHeight)
    val width = ceil(surface.width * scale).toInt().coerceIn(1, 384)
    val height = ceil(targetHeight * scale).toInt().coerceIn(1, 96)
    val source = copySurface(surface, Rect(0, 0, surface.width, 1), width, 1) ?: return null
    val blurred = try { withContext(Dispatchers.Default) {
        val sample = IntArray(width)
        source.getPixels(sample, 0, width, 0, 0, width, 1)
        val pixels = GlassPixels.extendEdgeRow(sample, height)
        Bitmap.createBitmap(GlassPixels.progressive(pixels, width, height, true), width, height, Bitmap.Config.ARGB_8888)
    } } finally { source.recycle() }
    return GlassFrame(blurred.asImageBitmap(), Rect(x, 0, x + surface.width, targetHeight))
}

/** Pure drawing layer: it cannot take focus, consume touches or move the page. */
@Composable internal fun PageEdgeGlass(frames: BrowserGlassFrames, modifier: Modifier = Modifier) {
    var origin by remember { mutableStateOf(Offset.Zero) }
    Box(modifier.onGloballyPositioned { origin = it.positionInWindow() }.drawBehind {
        for (frame in listOfNotNull(frames.top, frames.bottom)) {
            drawImage(frame.image, dstOffset = IntOffset((frame.bounds.left - origin.x).roundToInt(), (frame.bounds.top - origin.y).roundToInt()),
                dstSize = IntSize(frame.bounds.width(), frame.bounds.height()))
        }
    })
}

// Relative luminance near .18 is where black/white contrast crosses. A small
// dead band preserves the previous ink choice as text or video moves beneath it.
private fun darkBarIcons(current: Boolean, luminance: Double): Boolean =
    if (current) luminance >= .16 else luminance > .20

private suspend fun sampleLuminance(surface: SurfaceView, source: Rect): Double? {
    // Both source rectangles are one actual document row. Keep that height:
    // PixelCopy's linear scaling can otherwise mix the last row with Gecko's
    // cleared toolbar pixels immediately outside the requested rectangle.
    val bitmap = copySurface(surface, source, 64, 1) ?: return null
    return try {
        val pixels = IntArray(64)
        bitmap.getPixels(pixels, 0, 64, 0, 0, 64, 1)
        val opaque = pixels.filter { it ushr 24 >= 128 }
        if (opaque.isEmpty()) null else opaque.sumOf { ColorUtils.calculateLuminance(it) } / opaque.size
    } finally { bitmap.recycle() }
}

private fun findSurface(view: View): SurfaceView? {
    if (view is SurfaceView) return view
    if (view is ViewGroup) for (index in 0 until view.childCount) findSurface(view.getChildAt(index))?.let { return it }
    return null
}

private suspend fun copySurface(surface: SurfaceView, source: Rect, width: Int, height: Int): Bitmap? =
    suspendCancellableCoroutine { continuation ->
        if (!pageCopyPending.compareAndSet(false, true)) {
            continuation.resume(null)
            return@suspendCancellableCoroutine
        }
        val destination = try { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }
            catch (failure: Throwable) { pageCopyPending.set(false); throw failure }
        try {
            PixelCopy.request(surface, source, destination, { result ->
                // Release on actual native completion, including cancelled
                // callers. Never release just because their coroutine stopped.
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

