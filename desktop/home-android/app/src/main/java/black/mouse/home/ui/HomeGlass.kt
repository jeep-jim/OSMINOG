package black.mouse.home.ui

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import black.mouse.home.BuildConfig
import black.mouse.home.MainActivity
import black.mouse.home.engine.browserEdgeFadeExtent
import black.mouse.home.media.MediaGeckoSession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.math.ceil
import kotlin.math.roundToInt

/** One bounded actual page sample, drawn only inside the three floating capsules. */
internal data class GlassInk(val bounds: Rect, val foreground: Color)
internal data class GlassFrame(
    val image: ImageBitmap, val bounds: Rect, val foreground: Color,
    val regionalInk: List<GlassInk> = emptyList(),
    val sequence: Long = 0, val sampledAtNanos: Long = 0, val readyAtNanos: Long = 0,
    val signature: Long = 0,
    val copyRequestedAtNanos: Long = 0, val copyCompletedAtNanos: Long = 0,
    val processingStartedAtNanos: Long = 0, val blurStartedAtNanos: Long = 0,
    val blurFinishedAtNanos: Long = 0, val processingFinishedAtNanos: Long = 0
)
/** Keep changing pixels in the draw phase; do not recompose the browser/session
 * host, address editor and player for every copied compositor frame.
 */
@Stable internal class BrowserGlassFrames {
    val address = mutableStateOf<GlassFrame?>(null)
}
internal data class GlassPresentation(
    val sequence: Long, val sampledAtNanos: Long, val readyAtNanos: Long,
    val drawnAtNanos: Long, val pixels: Int, val signature: Long,
    val copyRequestedAtNanos: Long, val copyCompletedAtNanos: Long,
    val processingStartedAtNanos: Long, val blurStartedAtNanos: Long,
    val blurFinishedAtNanos: Long, val processingFinishedAtNanos: Long
)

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
    private val presentations = ArrayDeque<GlassPresentation>(480)
    private var lastPresented = 0L
    internal fun setPauseForFixture(paused: Boolean) {
        check(BuildConfig.DEBUG && Looper.myLooper() === Looper.getMainLooper())
        GlassSamplerTrace.fixturePauseRequested = if (paused) 1L else 0L
        if (!paused) GlassSamplerTrace.fixturePauseObserved = 0L
    }
    internal fun samplerSnapshot(): Map<String, Any> = GlassSamplerTrace.snapshot()
    internal fun presentationSnapshot(afterSequence: Long) = presentations.filter { it.sequence > afterSequence }
    internal fun presented(frame: GlassFrame) {
        if (frame.sequence <= lastPresented) return
        lastPresented = frame.sequence
        val drawnAt = SystemClock.elapsedRealtimeNanos()
        if (presentations.size == 480) presentations.removeFirst()
        presentations.addLast(GlassPresentation(frame.sequence, frame.sampledAtNanos, frame.readyAtNanos,
            drawnAt, frame.image.width * frame.image.height, frame.signature,
            frame.copyRequestedAtNanos, frame.copyCompletedAtNanos, frame.processingStartedAtNanos,
            frame.blurStartedAtNanos, frame.blurFinishedAtNanos, frame.processingFinishedAtNanos))
        GlassSamplerTrace.presented++
        GlassSamplerTrace.lastPresentedSequence = frame.sequence
        GlassSamplerTrace.lastPresentedAtNanos = drawnAt
    }
    internal fun copied(pixels: Int, before: Double, after: Double) {
        frames++; maxSamplePixels = maxOf(maxSamplePixels, pixels); lastBlurredPixels = pixels
        sourceRoughness = before; blurredRoughness = after
    }
}

/** Passive Main-thread pipeline counters. No page data, Compose state or retained resources. */
private object GlassSamplerTrace {
    var fixturePauseRequested = 0L; var fixturePauseObserved = 0L
    var loopStarts = 0L; var loopStops = 0L; var frameTicks = 0L
    var ownerRejects = 0L; var sourceMissing = 0L; var boundsMissing = 0L
    var geometryRejects = 0L; var surfaceMissing = 0L; var busySkips = 0L
    var requestsStarted = 0L; var valueCallbacks = 0L; var errorCallbacks = 0L
    var invalidBitmaps = 0L; var inactiveCallbacks = 0L; var cancelledDeliveries = 0L
    var setupErrors = 0L; var lastSetupErrorAtNanos = 0L
    var postCopyRejects = 0L; var postBlurRejects = 0L
    var published = 0L; var presented = 0L
    var activeRequestId = 0L; var activeRequestedAtNanos = 0L; var lastRequestedAtNanos = 0L
    var lastCallbackRequestId = 0L; var lastCallbackAtNanos = 0L
    var lastCallbackOutcome = ""; var lastErrorClass = ""
    var lastPixelCopyResult = -1L
    var lastPublishedSequence = 0L; var lastPublishedAtNanos = 0L
    var lastPresentedSequence = 0L; var lastPresentedAtNanos = 0L

    fun requested(at: Long): Long {
        requestsStarted++
        activeRequestId = requestsStarted
        activeRequestedAtNanos = at
        lastRequestedAtNanos = at
        return activeRequestId
    }
    fun settled(id: Long) {
        if (activeRequestId == id) { activeRequestId = 0; activeRequestedAtNanos = 0 }
    }
    fun callback(id: Long, at: Long, outcome: String) {
        lastCallbackRequestId = id; lastCallbackAtNanos = at; lastCallbackOutcome = outcome
        settled(id)
    }
    fun cancelledDelivery() {
        // A cancelled continuation may release its resource on another dispatcher.
        if (Looper.myLooper() === Looper.getMainLooper()) cancelledDeliveries++
        else glassMainHandler.post { cancelledDeliveries++ }
    }
    fun snapshot(): Map<String, Any> = linkedMapOf(
        "observedAtNanos" to SystemClock.elapsedRealtimeNanos(),
        "fixturePauseRequested" to fixturePauseRequested, "fixturePauseObserved" to fixturePauseObserved,
        "loopStarts" to loopStarts, "loopStops" to loopStops, "frameTicks" to frameTicks,
        "ownerRejects" to ownerRejects, "sourceMissing" to sourceMissing, "boundsMissing" to boundsMissing,
        "geometryRejects" to geometryRejects, "surfaceMissing" to surfaceMissing, "busySkips" to busySkips,
        "requestsStarted" to requestsStarted, "valueCallbacks" to valueCallbacks, "errorCallbacks" to errorCallbacks,
        "invalidBitmaps" to invalidBitmaps, "inactiveCallbacks" to inactiveCallbacks,
        "cancelledDeliveries" to cancelledDeliveries, "setupErrors" to setupErrors,
        "lastSetupErrorAtNanos" to lastSetupErrorAtNanos,
        "postCopyRejects" to postCopyRejects, "postBlurRejects" to postBlurRejects,
        "published" to published, "presented" to presented,
        "activeRequestId" to activeRequestId, "activeRequestedAtNanos" to activeRequestedAtNanos,
        "lastRequestedAtNanos" to lastRequestedAtNanos, "lastCallbackRequestId" to lastCallbackRequestId,
        "lastCallbackAtNanos" to lastCallbackAtNanos, "lastCallbackOutcome" to lastCallbackOutcome,
        "lastErrorClass" to lastErrorClass, "lastPixelCopyResult" to lastPixelCopyResult,
        "lastPublishedSequence" to lastPublishedSequence,
        "lastPublishedAtNanos" to lastPublishedAtNanos, "lastPresentedSequence" to lastPresentedSequence,
        "lastPresentedAtNanos" to lastPresentedAtNanos
    )
}

private val pageCopyPending = AtomicBoolean(false)
private const val MIN_SAMPLE_FRAME_NANOS = 16_666_666L
private val glassMainHandler = Handler(Looper.getMainLooper())
// One process-owned callback thread; no Activity, View or bitmap is retained by it.
// Keep it alive while a cancelled sampler's actual PixelCopy can still complete.
private val glassCopyHandler by lazy {
    Handler(HandlerThread("MouseGlassCopy").apply { start() }.looper)
}

/** Observe the actual Android display clock, including under native UI tests.
 * A Compose test clock must not advance an endless sampler ahead of the real
 * Gecko compositor. Cancellation removes the one outstanding callback.
 */
private suspend fun nextBrowserFrameNanos(): Long = suspendCancellableCoroutine { continuation ->
    val choreographer = Choreographer.getInstance()
    val callback = Choreographer.FrameCallback { time ->
        if (continuation.isActive) continuation.resume(time)
    }
    choreographer.postFrameCallback(callback)
    continuation.invokeOnCancellation {
        if (Looper.myLooper() === Looper.getMainLooper()) choreographer.removeFrameCallback(callback)
        else glassMainHandler.post { choreographer.removeFrameCallback(callback) }
    }
}

@Composable internal fun rememberBrowserGlass(
    activity: MainActivity, bounds: Rect?, enabled: Boolean, inkBounds: List<Rect> = emptyList()
): BrowserGlassFrames {
    val state = activity.home
    val controller = activity.controller
    val page = state.current
    val frames = remember(state.profileKey, page?.id, page?.url, state.privateMode, enabled) { BrowserGlassFrames() }
    val latestBounds by rememberUpdatedState(bounds)
    val latestInkBounds by rememberUpdatedState(inkBounds)
    LaunchedEffect(activity, state.profileKey, page?.id, page?.url, state.privateMode, enabled) {
        if (!enabled || state.privateMode) return@LaunchedEffect
        // Lifecycle blocks retain the caller's coroutine context. Bind every
        // View/Choreographer access and post-blur publication to Android Main,
        // including when a Compose test continuation resumes on a worker.
        withContext(Dispatchers.Main.immediate) {
            activity.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                GlassSamplerTrace.loopStarts++
                try {
                    var lastSampleFrame = 0L
                    while (isActive) {
                        // The display clock paces work; one awaited page copy and one
                        // bounded blur are in flight. Slow devices drop work instead
                        // of queuing old frames. There is no 200ms sample/delay cycle.
                        val frameTime = nextBrowserFrameNanos()
                        GlassSamplerTrace.frameTicks++
                        if (BuildConfig.DEBUG && GlassSamplerTrace.fixturePauseRequested == 1L) {
                            // Reaching the next loop frame means this sampler's
                            // previous awaited copy, processing and publish finished.
                            // An older cancelled sampler may still own the global copy.
                            GlassSamplerTrace.fixturePauseObserved = if (pageCopyPending.get()) 0L else 1L
                            delay(100)
                            continue
                        }
                        if (BuildConfig.DEBUG) GlassSamplerTrace.fixturePauseObserved = 0L
                        if (frameTime - lastSampleFrame < MIN_SAMPLE_FRAME_NANOS) continue
                        val profile = state.profileKey
                        val windowId = state.activeWindowId
                        val epoch = controller.documentEpoch
                        fun valid() = enabled && !state.privateMode && state.profileKey == profile && state.activeWindowId == windowId &&
                            controller.documentEpoch == epoch && activity.accountReady && !activity.startupLocked &&
                            !controller.overviewVisible && activity.hasWindowFocus() &&
                            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                            activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
                        val view = controller.visibleBrowserView()
                        val session = view?.session as? MediaGeckoSession
                        val display = session?.captureDisplay()
                        val area = latestBounds
                        val regions = latestInkBounds
                        val ownerValid = valid()
                        if (ownerValid && view != null && session != null && session.isOpen && display != null && area != null && !area.isEmpty) {
                            val surface = findSurface(view)
                            if (surface != null && surface.holder.surface.isValid) {
                                val location = IntArray(2); surface.getLocationInWindow(location)
                                val width = surface.width; val height = surface.height
                                val target = Rect(area)
                                val intersects = target.intersect(location[0], location[1], location[0] + width, location[1] + height)
                                fun sameGeometry(): Boolean {
                                    val current = IntArray(2); surface.getLocationInWindow(current)
                                    val holder = surface.holder.surfaceFrame
                                    val painted = Rect(); session.getSurfaceBounds(painted)
                                    return view.session === session && session.isOpen && session.captureDisplay() === display &&
                                        painted.left == 0 && painted.right == width && painted.bottom == height &&
                                        target.top - location[1] >= painted.top &&
                                        surface.width == width && surface.height == height &&
                                        holder.width() == width && holder.height() == height && current.contentEquals(location) &&
                                        latestBounds == area && latestInkBounds == regions
                                }
                                if (intersects && sameGeometry()) {
                                    lastSampleFrame = frameTime
                                    val sampledAt = SystemClock.elapsedRealtimeNanos()
                                    val source = Rect(target).apply { offset(-location[0], -location[1]) }
                                    val scale = minOf(1f, 384f / target.width(), 192f / target.height())
                                    val sampleWidth = ceil(target.width() * scale).toInt().coerceIn(1, 384)
                                    val sampleHeight = ceil(target.height() * scale).toInt().coerceIn(1, 192)
                                    // Copy the real 2D document behind search. No edge-row extension.
                                    val copied = copySurface(surface, source, sampleWidth, sampleHeight)
                                    if (copied != null) {
                                        val bitmap = copied.bitmap
                                        if (!valid() || !sameGeometry() || controller.visibleBrowserView() !== view) {
                                            GlassSamplerTrace.postCopyRejects++
                                            bitmap.recycle(); frames.address.value = null; continue
                                        }
                                        var before = 0.0; var after = 0.0
                                        var foreground = Color(0xFF202126)
                                        var regionalInk = emptyList<GlassInk>()
                                        var signature = 1L
                                        var processingStartedAt = 0L; var processingFinishedAt = 0L
                                        var blurStartedAt = 0L; var blurFinishedAt = 0L
                                        val rendered = try { withContext(Dispatchers.Default) {
                                            processingStartedAt = SystemClock.elapsedRealtimeNanos()
                                            val pixels = IntArray(sampleWidth * sampleHeight)
                                            bitmap.getPixels(pixels, 0, sampleWidth, 0, 0, sampleWidth, sampleHeight)
                                            before = GlassPixels.roughness(pixels, sampleWidth, sampleHeight)
                                            blurStartedAt = SystemClock.elapsedRealtimeNanos()
                                            GlassPixels.blur(pixels, sampleWidth, sampleHeight, 3)
                                            blurFinishedAt = SystemClock.elapsedRealtimeNanos()
                                            after = GlassPixels.roughness(pixels, sampleWidth, sampleHeight)
                                            foreground = glassForeground(pixels)
                                            for (index in pixels.indices step maxOf(1, pixels.size / 64))
                                                signature = signature * 31 + pixels[index]
                                            fun Rect.region() = GlassSampleRegion(left, top, right, bottom)
                                            regionalInk = regions.mapNotNull { regionBounds ->
                                                val region = PageControlsInk.sampleRegion(target.region(), regionBounds.region(), sampleWidth, sampleHeight)
                                                    ?: return@mapNotNull null
                                                GlassInk(Rect(regionBounds), Color(PageControlsInk.foreground(pixels, sampleWidth, sampleHeight,
                                                    region.left, region.top, region.right, region.bottom)))
                                            }
                                            // Reuse the copy destination. Once published it is immutable;
                                            // Compose/Android retain it until their old display list is done.
                                            bitmap.setPixels(pixels, 0, sampleWidth, 0, 0, sampleWidth, sampleHeight)
                                            processingFinishedAt = SystemClock.elapsedRealtimeNanos()
                                            bitmap
                                        } } catch (failure: Throwable) { bitmap.recycle(); throw failure }
                                        if (valid() && sameGeometry() && controller.visibleBrowserView() === view) {
                                            GlassDiagnostics.copied(sampleWidth * sampleHeight, before, after)
                                            val readyAt = SystemClock.elapsedRealtimeNanos()
                                            frames.address.value = GlassFrame(rendered.asImageBitmap(), target, foreground, regionalInk,
                                                GlassDiagnostics.frames, sampledAt, readyAt, signature,
                                                copied.requestedAtNanos, copied.completedAtNanos, processingStartedAt,
                                                blurStartedAt, blurFinishedAt, processingFinishedAt)
                                            GlassSamplerTrace.published++
                                            GlassSamplerTrace.lastPublishedSequence = GlassDiagnostics.frames
                                            GlassSamplerTrace.lastPublishedAtNanos = readyAt
                                        } else { GlassSamplerTrace.postBlurRejects++; rendered.recycle(); frames.address.value = null }
                                    }
                                } else { GlassSamplerTrace.geometryRejects++; frames.address.value = null }
                            } else { GlassSamplerTrace.surfaceMissing++; frames.address.value = null; delay(100) }
                        } else {
                            when {
                                !ownerValid -> GlassSamplerTrace.ownerRejects++
                                view == null || session == null || !session.isOpen || display == null -> GlassSamplerTrace.sourceMissing++
                                else -> GlassSamplerTrace.boundsMissing++
                            }
                            frames.address.value = null; delay(100)
                        }
                    }
                } finally { GlassSamplerTrace.loopStops++; frames.address.value = null }
            }
        }
    }
    return frames
}

/** Opacity only at physical edges. No blur, copied website strips, hit targets,
 * or cutoff at the search's upper edge. The reference masks are 70/1280 high.
 */
@Composable internal fun PageEdgeFade(topSafe: Int, bottomSafe: Int, modifier: Modifier = Modifier) {
    val background = MaterialTheme.colorScheme.background
    val color = if (background.luminance() < .3f) background else Color.White
    Box(modifier.testTag("home_page_edge_fade").drawBehind {
        val top = browserEdgeFadeExtent(size.height, topSafe)
        val bottom = browserEdgeFadeExtent(size.height, bottomSafe)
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

/** The callback time includes PixelCopy's worker-handler dispatch, not just GPU work. */
private data class GlassSurfaceCopy(val bitmap: Bitmap, val requestedAtNanos: Long, val completedAtNanos: Long)

private suspend fun copySurface(surface: SurfaceView, source: Rect, width: Int, height: Int): GlassSurfaceCopy? =
    suspendCancellableCoroutine { continuation ->
        if (!continuation.isActive) return@suspendCancellableCoroutine
        if (!pageCopyPending.compareAndSet(false, true)) {
            GlassSamplerTrace.busySkips++
            continuation.resume(null); return@suspendCancellableCoroutine
        }
        // Cancelling our coroutine does not cancel PixelCopy. Keep the global
        // flight and destination until the actual callback has reached Main.
        // The worker timestamp separates copy completion from Main dispatch.
        val requestedAt = SystemClock.elapsedRealtimeNanos()
        val requestId = GlassSamplerTrace.requested(requestedAt)
        var destination: Bitmap? = null
        try {
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            destination = bitmap
            PixelCopy.request(surface, source, bitmap, { result ->
                val completedAt = SystemClock.elapsedRealtimeNanos()
                // Diagnostics and continuation delivery share Main; no Compose
                // state or plain diagnostic counter is touched by this worker.
                val delivered = glassMainHandler.post {
                    pageCopyPending.set(false)
                    GlassSamplerTrace.lastPixelCopyResult = result.toLong()
                    if (result == PixelCopy.SUCCESS) GlassSamplerTrace.valueCallbacks++
                    else GlassSamplerTrace.errorCallbacks++
                    GlassSamplerTrace.callback(requestId, completedAt, if (result == PixelCopy.SUCCESS) "value" else "error")
                    if (bitmap.width != width || bitmap.height != height) GlassSamplerTrace.invalidBitmaps++
                    if (!continuation.isActive) GlassSamplerTrace.inactiveCallbacks++
                    if (result == PixelCopy.SUCCESS && bitmap.width == width && bitmap.height == height && continuation.isActive)
                        continuation.resume(GlassSurfaceCopy(bitmap, requestedAt, completedAt)) { _, resource, _ ->
                            resource?.bitmap?.recycle(); GlassSamplerTrace.cancelledDelivery()
                        }
                    else { bitmap.recycle(); if (continuation.isActive) continuation.resume(null) }
                }
                if (!delivered) {
                    // The Main looper is shutting down; no consumer can own this result.
                    pageCopyPending.set(false); bitmap.recycle(); continuation.cancel()
                }
            }, glassCopyHandler)
        } catch (failure: Throwable) {
            pageCopyPending.set(false); destination?.recycle()
            GlassSamplerTrace.setupErrors++
            GlassSamplerTrace.lastSetupErrorAtNanos = SystemClock.elapsedRealtimeNanos()
            GlassSamplerTrace.lastErrorClass = failure.javaClass.name.take(160)
            GlassSamplerTrace.settled(requestId)
            if (failure is IllegalArgumentException) { if (continuation.isActive) continuation.resume(null) }
            else throw failure
        }
    }

/** The same ten-percent fill and directional edge as the Home glass. */
internal fun Modifier.glassBackdrop(frame: PageGlass?, tint: Color, radius: Dp = 0.dp): Modifier = composed {
    var origin by remember { mutableStateOf(Offset.Zero) }
    val radiusPx = with(LocalDensity.current) { radius.toPx() }
    val fallback = MaterialTheme.colorScheme.background.copy(alpha = .78f)
    onGloballyPositioned { origin = it.positionInWindow() }.drawWithContent {
        val current = frame?.frame?.value
        current?.let {
            drawImage(it.image, dstOffset = IntOffset((it.bounds.left - origin.x).roundToInt(), (it.bounds.top - origin.y).roundToInt()),
                dstSize = IntSize(it.bounds.width(), it.bounds.height()))
            GlassDiagnostics.presented(it)
        }
        // A private/secure or not-yet-painted frame cannot be sampled. A translucent
        // theme tint then keeps theme ink legible even on an opposite-color website.
        drawRect(if (current == null) fallback else tint.copy(alpha = .10f))
        if (radiusPx > 0f) drawRoundRect(Brush.linearGradient(listOf(Color.White.copy(alpha = .52f),
            Color.White.copy(alpha = .02f), Color.White.copy(alpha = .16f))),
            cornerRadius = CornerRadius(radiusPx), style = Stroke(width = .7.dp.toPx()))
        drawContent()
    }
}

/** Reuse the already blurred capsule pixels; no extra capture is performed. */
private fun glassForeground(pixels: IntArray): Color {
    return Color(PageControlsInk.foreground(pixels, pixels.size, 1))
}

