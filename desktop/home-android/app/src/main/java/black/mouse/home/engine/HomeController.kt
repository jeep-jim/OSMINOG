package black.mouse.home.engine

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.WindowManager
import android.view.ViewTreeObserver
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import black.mouse.home.BuildConfig
import black.mouse.home.HomeApplication
import black.mouse.home.MainActivity
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import black.mouse.home.media.HomeMediaController
import black.mouse.home.media.MediaGeckoSession
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.MediaSession
import org.mozilla.geckoview.WebRequestError
import org.mozilla.geckoview.WebResponse
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

data class PageStatus(val back: Boolean = false, val forward: Boolean = false, val progress: Int = 0,
                      val loading: Boolean = false, val secure: Boolean = false, val error: String? = null)

class HomeController(private val activity: Activity, val state: HomeState) {
    val runtime = (activity.application as HomeApplication).runtime
    val filter = (activity.application as HomeApplication).filters
    private val uploads = (activity.application as HomeApplication).uploads
    val media = HomeMediaController(activity.applicationContext)
    val sessions = linkedMapOf<String, GeckoSession>()
    val status = mutableStateMapOf<String, PageStatus>()
    val manifests = mutableStateMapOf<String, JSONObject>()
    val previews = mutableStateMapOf<String, Bitmap>()
    val icons = mutableStateMapOf<String, Bitmap>()
    private val siteIcons = mutableStateMapOf<String, Bitmap>()
    private val attemptedIcons = mutableSetOf<String>()
    private val previewOrder = mutableListOf<String>()
    private val previewKeys = mutableStateMapOf<String, HomePreviewKey>()
    private val previewStore = HomePreviewStore(File(activity.noBackupFilesDir, "home-previews-v1"))
    private val previewHandler = Handler(Looper.getMainLooper())
    private data class PreviewCards(val keys: List<HomePreviewKey>, val preload: Boolean)
    private val previewCards = linkedMapOf<Any, PreviewCards>()
    private var requestedCards: PreviewCards? = null
    private var previewRead: Job? = null
    private var previewBatch = 0
    private val attemptedPreviews = mutableSetOf<HomePreviewKey>()
    private val waitingPreviews = ArrayDeque<HomePreviewKey>()
    private class PreviewAudio(session: GeckoSession) : MediaSession(session)
    private class WarmPreview(val id: String, val session: GeckoSession) {
        val audio = PreviewAudio(session)
        var handle: MediaSession? = null
        var metadata: MediaSession.Metadata? = null
        var features: Long? = null
        var needsLoad = false
        var successfulLoad = false
        var loadedUrl: String? = null
        var attempts = 0
        var nullFrames = 0
        var rejectedFrames = 0
        var captureFailures = 0
        var startedElapsedMs = 0L
        var deadlineElapsedMs = 0L
    }
    // Only sessions created for still-empty cards enter this map. A user-owned
    // player/form/session is never repurposed, muted, stopped or reloaded here.
    private val warmPreviews = linkedMapOf<GeckoSession, WarmPreview>()
    private var renderingPreview: WarmPreview? = null
    private var previewSurface: HomePreviewSurface? = null
    private var renderingCapturePending = false
    private var previewTimeout: Runnable? = null
    private var previewCaptureRetry: Runnable? = null
    private enum class PagePreviewCause { EXPLICIT, PAGE_READY, SCROLL }
    private var pagePreviewPending: Runnable? = null
    private var pagePreviewPendingCause: PagePreviewCause? = null
    private class ScrollPreviewRequest(val view: HomeGeckoView, val session: MediaGeckoSession,
        val key: HomePreviewKey, val generation: Int, val document: Long, val binding: Long,
        var lastScrollElapsedMs: Long) {
        // Diagnostic scalars only; none participates in scheduling or ownership.
        var traceScrollSequence = 0L
        var traceScrollX = 0
        var traceScrollY = 0
        var traceDeliveredAtNanos = 0L
    }
    private var scrollPreviewRequest: ScrollPreviewRequest? = null
    // Automatic thumbnails can wait half a second after the viewport settles.
    // Explicit Home/window captures and page-ready deadlines stay unchanged.
    private val scrollPreviewQuietMs = 500L
    private var scrollPreviewDeferredForTouch = false
    private var previewRequestsStarted = 0L
    private var previewCompletions = 0L
    private var previewScrollRequestsStarted = 0L
    private var previewScrollDeferrals = 0L
    private var previewExplicitRequestsDuringTouch = 0L
    private data class PreviewTraceOwner(val view: Int, val session: Int, val generation: Int,
        val document: Long, val binding: Long)
    private val previewTrace = if (BuildConfig.DEBUG) ArrayDeque<Map<String, Any>>(128) else null
    private var previewTraceSequence = 0L
    private var previewScrollTraceSequence = 0L
    private var previewTouchEndOwner: PreviewTraceOwner? = null
    private var previewTouchEndAtNanos = 0L
    private val contentPainted = mutableSetOf<GeckoSession>()
    private val imagesScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val previewIo = Dispatchers.IO.limitedParallelism(1)
    private var imageGeneration = 0
    private var currentView: HomeGeckoView? = null
    private val pageScrollY = mutableMapOf<GeckoSession, Int>()
    private val controlsScroll = BrowserControlsScroll((48 * activity.resources.displayMetrics.density).toInt())
    private var controlsViewportSettlesAt = 0L
    // Optional debug instrumentation only. No addresses or page pixels.
    internal var controlsOffsetObserver: ((Int) -> Unit)? = null
    var browserControlsVisible by mutableStateOf(true)
        private set
    fun showBrowserControls() {
        controlsScroll.show(); browserControlsVisible = true
    }
    private fun resetBrowserControls(session: GeckoSession? = activeSession) {
        showBrowserControls(); controlsScroll.reset(session?.let { pageScrollY[it] } ?: 0)
    }
    private fun noteControlsScroll(y: Int) {
        val dragging = currentView?.pointerGestureActive == true
        if (disposed || fullScreen || (!dragging && (currentStatus.loading ||
                SystemClock.elapsedRealtime() < controlsViewportSettlesAt))) {
            controlsScroll.anchor(y)
            return
        }
        controlsScroll.scroll(y)
        browserControlsVisible = if (dragging) controlsScroll.visible else controlsScroll.settle()
    }
    internal val pageBottomMenu = HomePageBottomMenu(::pageBottomMenuOwner)
    private fun pageBottomMenuOwner(): HomePageBottomMenu.Owner? {
        if (disposed || overviewVisible || fullScreen || activity.isFinishing ||
            (activity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true) return null
        val window = state.current ?: return null
        val session = activeSession as? MediaGeckoSession ?: return null
        val view = currentView ?: return null
        if (sessions[window.id] !== session || window.id != state.activeWindowId || window.privateMode != state.privateMode ||
            view.session !== session || !session.isOpen || !view.isAttachedToWindow || !view.isShown ||
            !view.hasWindowFocus() || view.width <= 0 || view.height <= 0 ||
            (currentStatus.loading && session !in contentPainted)) return null
        return HomePageBottomMenu.Owner(session, view, window.id, state.profileKey, window.privateMode,
            documentEpoch, session.previewDocumentEpoch, view.sessionBindingEpoch)
    }
    private var capturePending = false
    var onVisibleViewportChanged: (() -> Unit)? = null
    var activeSession by mutableStateOf<GeckoSession?>(null)
        private set
    private var pageRefreshSession by mutableStateOf<GeckoSession?>(null)
    val pageRefreshing: Boolean get() = pageRefreshSession != null && pageRefreshSession === activeSession &&
        !overviewVisible && currentStatus.loading
    var ready by mutableStateOf(false)
        private set
    var startupError by mutableStateOf<String?>(null)
        private set
    var fullScreen by mutableStateOf(false)
    // Presentation only: returning Home never navigates, replaces a session or writes a URL.
    var overviewVisible by mutableStateOf(state.current == null || state.current?.url == HomeUrls.START)
        private set
    // Navigation state only. The URL stays with the live window (including
    // redirects) and never becomes a second persisted history entry.
    var returnWindowId by mutableStateOf<String?>(null)
        private set
    fun showOverview(fromWindowCounter: Boolean = false) {
        returnWindowId = state.current?.takeIf {
            fromWindowCounter && !overviewVisible && it.url != HomeUrls.START && it.privateMode == state.privateMode
        }?.id
        captureCurrentPreview()
        clearScrollPreviewWork()
        currentView?.cancelPageRefreshGesture()
        pageRefreshSession = null
        attemptedPreviews.clear()
        overviewVisible = true
        media.video.presentation.show(null)
        pageBottomMenu.invalidate()
        // select() and Home can run in one UI update without a GeckoView ever
        // attaching. Record the real presentation here, not only on view detach.
        // A genuinely playing/interrupted session retains its own media intent.
        sessions.values.forEach { it.setActive(false) }
        onPrivacyChanged?.invoke()
        refreshPreviewCards(force = true)
    }
    fun showCurrentPage() {
        returnWindowId = null
        // A tap can arrive during that card's first load. Transfer its display
        // to the real view without stopping/reloading the selected document.
        cancelPreviewWork(stopLoading = renderingPreview?.id != state.activeWindowId); attemptedPreviews.clear()
        overviewVisible = state.current == null || state.current?.url == HomeUrls.START
        media.video.presentation.show(if (overviewVisible) null else sessions[state.activeWindowId])
        showBrowserControls()
    }
    internal var pageEdgeColors by mutableStateOf<PageEdgeColors?>(null)
        private set
    var documentEpoch: Long = 0
        private set(value) {
            field = value
            pageEdgeColors = null
            resetBrowserControls(); pageBottomMenu.invalidate(); currentView?.cancelPageRefreshGesture()
        }
    private var disposed = false
    private var starting = false
    private var privateContext = "private-${UUID.randomUUID()}"
    val privateSessionId: String get() = privateContext
    var promptDelegate: GeckoSession.PromptDelegate? = null
    var permissionDelegate: GeckoSession.PermissionDelegate? = null
    var onDownload: ((GeckoSession, WebResponse) -> Unit)? = null
    var onContextMenu: ((GeckoSession, GeckoSession.ContentDelegate.ContextElement) -> Unit)? = null
    var onExternalLink: ((String) -> Unit)? = null
    var onPrivacyChanged: (() -> Unit)? = null
    var onDocumentChanged: (() -> Unit)? = null
    var onNotice: ((String) -> Unit)? = null
    val currentStatus get() = status[state.activeWindowId] ?: PageStatus()
    private val previewLifecycle = LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
            pageBottomMenu.invalidate()
            clearPagePreviewWork()
            cancelPreviewWork()
        }
        if (event == Lifecycle.Event.ON_RESUME) { pageBottomMenu.refresh(); attemptedPreviews.clear(); refreshPreviewCards(force = true) }
    }
    private val previewFocus = ViewTreeObserver.OnWindowFocusChangeListener { focused ->
        if (focused) {
            pageBottomMenu.refresh(); attemptedPreviews.clear(); refreshPreviewCards(force = true)
            if (pageEdgeColors == null) refreshPageEdges()
        }
        else { pageBottomMenu.invalidate(); clearPagePreviewWork(); cancelPreviewWork() }
    }
    init {
        filter.setProfile(state.profileKey)
        (activity as? LifecycleOwner)?.lifecycle?.addObserver(previewLifecycle)
        activity.window.decorView.viewTreeObserver.addOnWindowFocusChangeListener(previewFocus)
    }

    fun attachView(view: HomeGeckoView) {
        if (currentView === view) return
        run {
            currentView?.onPointerGestureChanged = null
            currentView?.onControlsReveal = null
            currentView?.cancelPageRefreshGesture()
            currentView?.readPageRefreshTarget = null
            currentView?.onPageRefresh = null
            clearPagePreviewWork()
            pageBottomMenu.invalidate()
            currentView = view
            view.onPointerGestureChanged = { onPreviewPointerGestureChanged(view) }
            view.onControlsReveal = {
                if (!disposed && !fullScreen && !browserControlsVisible && visibleBrowserView() === view)
                    showBrowserControls()
            }
            view.readPageRefreshTarget = { pageRefreshTarget(view) }
            view.onPageRefresh = { target -> requestPageRefresh(view, target.session, target.document) }
            schedulePagePreview(350)
        }
        view.onViewportChanged = {
            // The Surface stays attached below Home. Gecko can reactivate a
            // session when its Surface first appears or changes size.
            if (currentView === view && (overviewVisible || !view.isEnabled)) view.session?.setActive(false)
            // Resizing for our own controls/IME can clamp root scrollY at the
            // document bottom. It is layout, not a reverse browsing gesture.
            controlsViewportSettlesAt = SystemClock.elapsedRealtime() + 250L
            controlsScroll.anchor(activeSession?.let { pageScrollY[it] } ?: 0)
            pageBottomMenu.refresh(); onVisibleViewportChanged?.invoke()
        }
    }
    fun detachView(view: HomeGeckoView) {
        view.cancelPageRefreshGesture()
        view.readPageRefreshTarget = null; view.onPageRefresh = null
        view.onViewportChanged = null; view.onPointerGestureChanged = null
        view.onControlsReveal = null
        if (currentView === view) { pageBottomMenu.invalidate(); clearPagePreviewWork(); currentView = null; onVisibleViewportChanged?.invoke() }
    }
    fun visibleBrowserView(): HomeGeckoView? = currentView?.takeIf {
        !overviewVisible && it.isEnabled && it.isAttachedToWindow && it.isShown && it.session != null && it.session === activeSession
    }
    fun browserBounds(): Rect? = visibleBrowserView()?.let { view -> Rect().takeIf { view.getGlobalVisibleRect(it) && !it.isEmpty } }
    fun captureCurrentPreview() { visibleBrowserView()?.let(::capturePreview) }
    fun capturePreview(view: HomeGeckoView) = capturePreview(view, PagePreviewCause.EXPLICIT)
    private fun capturePreview(view: HomeGeckoView, cause: PagePreviewCause) {
        if (cause == PagePreviewCause.SCROLL) {
            val request = scrollPreviewRequest ?: return
            if (view !== request.view || !ownsScrollPreview(request)) { clearScrollPreviewWork(); return }
            if (view.pointerGestureActive || SystemClock.elapsedRealtime() - request.lastScrollElapsedMs < scrollPreviewQuietMs) {
                scheduleScrollPreview(); return
            }
        }
        val window = state.current ?: return
        val session = activeSession ?: return
        val key = previewKey(window) ?: return
        if (!previewOwnerReady() || capturePending || !view.hasPresentedSessionFrame || view.session !== session || view.width <= 0 || view.height <= 0 ||
            (currentStatus.loading && session !in contentPainted) || warmPreviews.containsKey(session)) return
        val mediaSession = session as? MediaGeckoSession ?: return
        if (mediaSession.captureDisplay() == null) return
        val sourceBounds = Rect().also { session.getSurfaceBounds(it) }
        if (sourceBounds.width() <= 0 || sourceBounds.height() <= 0) return
        // Read only the thumbnail's eventual size from the real page surface.
        // PixelCopy delivers on a worker; Gecko's screenshot readback can wait
        // for a hardware-buffer fence on Main even for a small destination.
        val scale = minOf(1f, 360f / sourceBounds.width(), 720f / sourceBounds.height())
        val captureWidth = (sourceBounds.width() * scale).toInt().coerceIn(1, 360)
        val captureHeight = (sourceBounds.height() * scale).toInt().coerceIn(1, 720)
        val generation = imageGeneration
        val epoch = mediaSession.previewDocumentEpoch
        val document = documentEpoch
        val binding = view.sessionBindingEpoch
        val traceContext = if (BuildConfig.DEBUG) {
            val owner = previewTraceOwner(view, mediaSession)
            val scroll = scrollPreviewRequest?.takeIf { it.view === view && it.session === session && it.key == key }
            previewTraceOwnerFields(owner).apply {
                put("requestId", previewRequestsStarted + 1)
                put("cause", cause.name)
                put("triggerScrollSequence", scroll?.traceScrollSequence ?: 0L)
                put("scrollX", scroll?.traceScrollX ?: 0)
                put("scrollY", scroll?.traceScrollY ?: 0)
                put("scrollDeliveredAtNanos", scroll?.traceDeliveredAtNanos ?: 0L)
                put("lastScrollElapsedMs", scroll?.lastScrollElapsedMs ?: 0L)
                put("quietDeadlineElapsedMs", scroll?.let { it.lastScrollElapsedMs + scrollPreviewQuietMs } ?: 0L)
                put("lastTouchEndAtNanos", if (previewTouchEndOwner == owner) previewTouchEndAtNanos else 0L)
                put("touchActive", view.pointerGestureActive)
            }
        } else null
        // This request includes the latest scroll already observed on this
        // document. A subsequent callback creates one new final snapshot.
        if (scrollPreviewRequest?.let { it.view === view && it.session === session && it.key == key } == true)
            clearScrollPreviewWork()
        capturePending = true
        previewRequestsStarted++
        if (cause == PagePreviewCause.SCROLL) previewScrollRequestsStarted++
        if (cause == PagePreviewCause.EXPLICIT && view.pointerGestureActive) previewExplicitRequestsDuringTouch++
        if (traceContext != null) {
            val startedAt = SystemClock.elapsedRealtimeNanos()
            traceContext["requestStartedAtNanos"] = startedAt
            recordPreviewTrace("copy-start", startedAt, traceContext)
        }
        var completed = false
        fun completeRequest(outcome: String) {
            if (completed) return
            completed = true; capturePending = false; previewCompletions++
            if (traceContext != null) {
                val completedAt = SystemClock.elapsedRealtimeNanos()
                recordPreviewTrace("copy-end", completedAt, traceContext + mapOf(
                    "mainCompletedAtNanos" to completedAt, "outcome" to outcome))
            }
            // A quiet scroll request may have met the existing in-flight copy.
            // Keep it until completion instead of dropping its final viewport.
            scheduleScrollPreview()
        }
        try {
            HomePagePreviewCapture.capture(view, sourceBounds, captureWidth, captureHeight) { bitmap ->
                completeRequest(if (bitmap != null) "bitmap-delivered" else "no-bitmap")
                if (bitmap != null) {
                    try {
                        // Switching windows or returning Home does not navigate
                        // the source document. Allow its completed copy after
                        // detach, but reject a reused view or a new document in
                        // the same session, including a same-URL reload.
                        if (bitmap.width == captureWidth && bitmap.height == captureHeight &&
                            generation == imageGeneration && epoch == mediaSession.previewDocumentEpoch &&
                            binding == view.sessionBindingEpoch &&
                            ownsPreview(key) && sessions[window.id] === session) {
                            val current = document == documentEpoch && !fullScreen && visibleBrowserView() === view &&
                                state.activeWindowId == window.id && activeSession === session && currentStatus.error == null
                            retainPreview(key, bitmap, persist = true, updateEdges = current)
                        }
                    } finally { bitmap.recycle() }
                }
            }
        } catch (_: Exception) { completeRequest("capture-exception") }
    }

    private fun previewTraceOwner(view: HomeGeckoView, session: MediaGeckoSession) = PreviewTraceOwner(
        System.identityHashCode(view), System.identityHashCode(session), imageGeneration,
        session.previewDocumentEpoch, view.sessionBindingEpoch)

    private fun previewTraceOwnerFields(owner: PreviewTraceOwner): MutableMap<String, Any> = linkedMapOf(
        "viewId" to owner.view, "sessionId" to owner.session, "generation" to owner.generation,
        "documentEpoch" to owner.document, "bindingEpoch" to owner.binding)

    /** Bounded DEBUG observations on Main. No page bytes, URLs, profiles, I/O or scheduling. */
    private fun recordPreviewTrace(event: String, atNanos: Long, fields: Map<String, Any>) {
        val trace = previewTrace ?: return
        if (trace.size == 128) trace.removeFirst()
        trace.addLast(linkedMapOf<String, Any>("sequence" to ++previewTraceSequence,
            "event" to event, "observedAtNanos" to atNanos).apply { putAll(fields) })
    }

    /** Passive Main-thread facts for the existing fixture; never captures a page. */
    internal fun previewSamplerSnapshot(): Map<String, Any> {
        check(Looper.myLooper() == Looper.getMainLooper())
        return linkedMapOf<String, Any>(
            "observedAtNanos" to SystemClock.elapsedRealtimeNanos(),
            "requestsStarted" to previewRequestsStarted, "completions" to previewCompletions,
            "scrollRequestsStarted" to previewScrollRequestsStarted, "scrollDeferrals" to previewScrollDeferrals,
            "explicitRequestsDuringTouch" to previewExplicitRequestsDuringTouch,
            "inFlight" to capturePending, "pending" to (pagePreviewPending != null || scrollPreviewRequest != null),
            "pendingFromScroll" to (scrollPreviewRequest != null),
            "touchActive" to (currentView?.pointerGestureActive == true),
            "scrollDeferredForTouch" to scrollPreviewDeferredForTouch).apply {
            previewTrace?.let { trace -> put("trace", linkedMapOf(
                "schema" to "mouse-home63-preview-trace/v1", "diagnosticOnly" to true,
                "capacity" to 128, "lastSequence" to previewTraceSequence,
                "copyStartMeaning" to "Controller capture attempt before calling the existing helper",
                "copyEndMeaning" to "Main completion before retained-preview validation; not a worker or GPU timestamp",
                "touchEndMeaning" to "Pointer became inactive: UP, CANCEL or an unhandled DOWN",
                "events" to trace.toList())) }
        }
    }

    private fun previewKey(window: HomeWindow) = HomePreviewKey.of(state.profileKey, window)
    private fun previewOwnerAllowed(): Boolean = !disposed && !activity.isFinishing && !activity.isDestroyed &&
        !state.privateMode && state.welcomeComplete &&
        (activity as? MainActivity)?.let { it.accountReady && !it.startupLocked } == true &&
        (activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) == 0
    private fun previewOwnerReady(): Boolean = previewOwnerAllowed() && activity.hasWindowFocus() &&
        (activity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true
    private fun ownsStoredPreview(key: HomePreviewKey): Boolean = previewOwnerAllowed() && key.profile == state.profileKey &&
        state.windows.firstOrNull { it.id == key.window }?.let(::previewKey) == key
    private fun ownsPreview(key: HomePreviewKey): Boolean = previewOwnerReady() && ownsStoredPreview(key)

    fun previewFor(window: HomeWindow): Bitmap? = if (previewOwnerAllowed() && previewKeys[window.id] == previewKey(window)) previews[window.id] else null

    internal data class PreviewAttemptStatus(val attempts: Int, val nullFrames: Int, val rejectedFrames: Int,
        val captureFailures: Int, val retained: Boolean, val startedElapsedMs: Long, val deadlineElapsedMs: Long,
        val running: Boolean, val inFlight: Boolean, val retryPending: Boolean)
    internal fun previewAttemptStatus(profile: String, windowId: String): PreviewAttemptStatus? {
        if (profile != state.profileKey || !previewOwnerAllowed()) return null
        val window = state.windows.firstOrNull { it.id == windowId } ?: return null
        val key = previewKey(window) ?: return null
        val session = sessions[windowId] ?: return null
        val warm = warmPreviews[session] ?: return null
        if (warm.id != windowId || session.settings.contextId != profile || !ownsStoredPreview(key)) return null
        val running = renderingPreview === warm
        return PreviewAttemptStatus(warm.attempts, warm.nullFrames, warm.rejectedFrames, warm.captureFailures,
            previewKeys[windowId] == key && previews[windowId] != null, warm.startedElapsedMs, warm.deadlineElapsedMs,
            running, running && renderingCapturePending, running && previewCaptureRetry != null)
    }

    /** Restore only real pixels saved from an already viewed page. Missing cards
     * remain placeholders; observing Home never starts a hidden page load.
     * Adjacent pager pages never register, and only twelve cards are considered.
     */
    fun observePreviewCards(owner: Any, windows: List<HomeWindow>) {
        // Gecko161 SWGL keeps its first native window after a surface transfer.
        // An offscreen ImageReader would strand the later visible page there.
        previewCards[owner] = PreviewCards(windows.take(12).mapNotNull(::previewKey), preload = false)
        refreshPreviewCards()
    }
    fun releasePreviewCards(owner: Any) { previewCards.remove(owner); refreshPreviewCards() }
    private fun refreshPreviewCards(force: Boolean = false) {
        val request = previewCards.values.lastOrNull()
        if (!force && request == requestedCards) return
        val rendering = renderingPreview?.id
        val previous = requestedCards
        // A normal redirect updates this same window's committed URL while its
        // first page is loading. Keep that compositor, and bind the saved frame
        // to the final URL instead of cancelling/reloading the real session.
        if (!force && rendering != null && request != null && previous != null && request.preload == previous.preload &&
            request.keys.size == previous.keys.size && request.keys.zip(previous.keys).all { (a, b) ->
                a == b || (a.window == rendering && b.window == rendering && a.profile == b.profile && a.desktop == b.desktop)
            }) { requestedCards = request; return }
        cancelPreviewWork()
        requestedCards = request
        if (request == null || !previewOwnerReady()) return
        val batch = previewBatch
        previewRead = imagesScope.launch {
            for (key in request.keys) {
                if (batch != previewBatch || !ownsPreview(key)) return@launch
                if (previewKeys[key.window] != key || previews[key.window] == null) {
                    val bitmap = withContext(previewIo) {
                        previewStore.read(key)?.let { bytes ->
                            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                            if (bounds.outWidth in 1..360 && bounds.outHeight in 1..720)
                                BitmapFactory.decodeByteArray(bytes, 0, bytes.size) else null
                        }
                    }
                    if (bitmap != null) try {
                        if (batch == previewBatch && ownsPreview(key)) retainPreview(key, bitmap, persist = false)
                    } finally { bitmap.recycle() }
                }
            }
            if (batch != previewBatch || !request.preload || !overviewVisible || !previewOwnerReady()) return@launch
            waitingPreviews.addAll(request.keys.filter { previewKeys[it.window] != it || previews[it.window] == null })
            startNextPreview()
        }
    }

    private fun retainPreview(key: HomePreviewKey, bitmap: Bitmap, persist: Boolean,
        updateEdges: Boolean = false): Boolean {
        if (!ownsPreview(key) || bitmap.isRecycled || bitmap.width < 2 || bitmap.height < 2) return false
        val scale = minOf(1f, 360f / bitmap.width, 720f / bitmap.height)
        val width = (bitmap.width * scale).toInt().coerceAtLeast(1)
        val height = (bitmap.height * scale).toInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(bitmap, width, height, true)
        // The source callback owns and recycles its bitmap. Compose keeps its
        // own immutable copy until the cache entry naturally leaves memory.
        val preview = try {
            val pixels = IntArray(width * height)
            scaled.getPixels(pixels, 0, width, 0, 0, width, height)
            if (!previewHasContent(pixels)) return false
            if (updateEdges) pageEdgeColors = PageEdgeColors.fromPreview(pixels, width, height, pageEdgeColors)
            scaled.copy(Bitmap.Config.ARGB_8888, false) ?: return false
        } finally { if (scaled !== bitmap) scaled.recycle() }
        previews[key.window] = preview; previewKeys[key.window] = key
        previewOrder.remove(key.window); previewOrder.add(key.window)
        while (previewOrder.size > 32) {
            val id = previewOrder.removeAt(0); previews.remove(id); previewKeys.remove(id)
        }
        if (persist) {
            val generation = imageGeneration
            imagesScope.launch {
                // Encoding has its own immutable source so memory eviction never
                // recycles a bitmap while the IO dispatcher is reading it.
                val bytes = withContext(previewIo) { ByteArrayOutputStream().use { out ->
                    if (preview.compress(Bitmap.CompressFormat.PNG, 100, out)) out.toByteArray() else null
                } }
                if (bytes != null && generation == imageGeneration && ownsStoredPreview(key))
                    withContext(previewIo) { previewStore.write(key, bytes) }
            }
        }
        return true
    }

    private fun cancelPendingPagePreview() {
        pagePreviewPending?.let(previewHandler::removeCallbacks)
        pagePreviewPending = null; pagePreviewPendingCause = null
    }
    private fun clearPagePreviewWork() {
        cancelPendingPagePreview(); clearScrollPreviewWork()
        currentView?.clearPointerGestureObservation()
    }
    private fun clearScrollPreviewWork() {
        if (pagePreviewPendingCause == PagePreviewCause.SCROLL) cancelPendingPagePreview()
        scrollPreviewRequest = null; scrollPreviewDeferredForTouch = false
    }
    private fun ownsScrollPreview(request: ScrollPreviewRequest): Boolean =
        !overviewVisible && previewOwnerReady() && currentView === request.view && activeSession === request.session &&
        request.view.session === request.session && sessions[request.key.window] === request.session &&
        imageGeneration == request.generation && request.session.previewDocumentEpoch == request.document &&
        request.view.sessionBindingEpoch == request.binding && state.current?.let(::previewKey) == request.key
    private fun notePageScroll(session: GeckoSession, scrollX: Int, scrollY: Int) {
        val deliveredAt = if (BuildConfig.DEBUG) SystemClock.elapsedRealtimeNanos() else 0L
        val view = currentView ?: return
        val mediaSession = session as? MediaGeckoSession ?: return
        if (view.session !== session || activeSession !== session || overviewVisible || !previewOwnerReady()) {
            clearScrollPreviewWork(); return
        }
        val now = SystemClock.elapsedRealtime()
        val previous = scrollPreviewRequest
        if (previous != null && ownsScrollPreview(previous)) previous.lastScrollElapsedMs = now
        else {
            clearScrollPreviewWork()
            scrollPreviewRequest = ScrollPreviewRequest(view, mediaSession,
                state.current?.let(::previewKey) ?: return, imageGeneration,
                mediaSession.previewDocumentEpoch, view.sessionBindingEpoch, now)
        }
        if (BuildConfig.DEBUG) scrollPreviewRequest?.let { request ->
            request.traceScrollSequence = ++previewScrollTraceSequence
            request.traceScrollX = scrollX; request.traceScrollY = scrollY
            request.traceDeliveredAtNanos = deliveredAt
            recordPreviewTrace("scroll", deliveredAt, previewTraceOwnerFields(previewTraceOwner(view, mediaSession)).apply {
                put("scrollSequence", request.traceScrollSequence)
                put("scrollX", scrollX); put("scrollY", scrollY)
                put("lastScrollElapsedMs", now)
                put("quietDeadlineElapsedMs", now + scrollPreviewQuietMs)
                put("touchActive", view.pointerGestureActive)
            })
        }
        scheduleScrollPreview()
    }
    private fun onPreviewPointerGestureChanged(view: HomeGeckoView) {
        if (currentView !== view) return
        if (!view.pointerGestureActive && !disposed && !fullScreen && visibleBrowserView() === view)
            browserControlsVisible = controlsScroll.settle()
        if (BuildConfig.DEBUG) (view.session as? MediaGeckoSession)?.let { session ->
            val at = SystemClock.elapsedRealtimeNanos()
            val owner = previewTraceOwner(view, session)
            if (!view.pointerGestureActive) {
                previewTouchEndOwner = owner; previewTouchEndAtNanos = at
            }
            recordPreviewTrace("touch", at, previewTraceOwnerFields(owner).apply {
                put("touchActive", view.pointerGestureActive)
                put("lastTouchEndAtNanos", if (previewTouchEndOwner == owner) previewTouchEndAtNanos else 0L)
            })
        }
        if (scrollPreviewRequest != null) scheduleScrollPreview()
    }
    private fun scheduleScrollPreview() {
        val request = scrollPreviewRequest ?: return
        if (!ownsScrollPreview(request)) { clearScrollPreviewWork(); return }
        // Gecko continues reporting actual viewport changes after UP during a
        // fling. Only those callbacks move the quiet deadline, never UP itself.
        if (request.view.pointerGestureActive) {
            if (pagePreviewPendingCause == PagePreviewCause.SCROLL) cancelPendingPagePreview()
            scrollPreviewDeferredForTouch = true; previewScrollDeferrals++; return
        }
        scrollPreviewDeferredForTouch = false
        // A first-paint deadline stays prompt. Its completion or runnable will
        // resume any scroll request that arrives after that page-ready capture.
        if (pagePreviewPendingCause == PagePreviewCause.PAGE_READY) return
        // One timer per sequence. capturePreview checks the latest deadline
        // and re-arms itself if scrolling continued while this timer was pending.
        if (pagePreviewPendingCause == PagePreviewCause.SCROLL) return
        if (capturePending) return // Completion-driven; never poll the readback.
        val remaining = (scrollPreviewQuietMs - (SystemClock.elapsedRealtime() - request.lastScrollElapsedMs)).coerceAtLeast(0L)
        pagePreviewPendingCause = PagePreviewCause.SCROLL
        pagePreviewPending = Runnable {
            pagePreviewPending = null; pagePreviewPendingCause = null
            if (scrollPreviewRequest === request) capturePreview(request.view, PagePreviewCause.SCROLL)
        }.also { previewHandler.postDelayed(it, remaining) }
    }
    // A retained page can be revealed or change its CSS color scheme without
    // loading. Coalesce this with the usual foreground preview, never poll.
    internal fun refreshPageEdges() {
        if (!overviewVisible && !fullScreen && previewOwnerReady() && activeSession != null &&
            currentStatus.error == null && state.current?.let(::previewKey) != null)
            schedulePagePreview(350)
    }
    private fun schedulePagePreview(delayMs: Long = 180) {
        cancelPendingPagePreview()
        pagePreviewPendingCause = PagePreviewCause.PAGE_READY
        pagePreviewPending = Runnable {
            pagePreviewPending = null; pagePreviewPendingCause = null
            if (!overviewVisible) currentView?.let { capturePreview(it, PagePreviewCause.PAGE_READY) }
            scheduleScrollPreview()
        }
            .also { previewHandler.postDelayed(it, delayMs) }
    }

    private fun startNextPreview() {
        if (renderingPreview != null || !ready || !overviewVisible || !previewOwnerReady()) return
        while (waitingPreviews.isNotEmpty()) {
            val key = waitingPreviews.removeFirst()
            if (!ownsPreview(key) || !attemptedPreviews.add(key) || previewKeys[key.window] == key) continue
            val existing = sessions[key.window]
            // An existing user session may contain a form, scroll position or a
            // playing video. Only untouched preview sessions can use this path.
            if (existing != null && !warmPreviews.containsKey(existing)) continue
            while (warmPreviews.size >= 12 && existing == null) {
                val oldest = warmPreviews.entries.first()
                sessions.remove(oldest.value.id); closeSession(oldest.key)
            }
            val window = state.windows.firstOrNull { it.id == key.window } ?: continue
            if (window.roomId != state.activeRoomId) continue
            val session = existing ?: create(window, true, forPreview = true)
            val warm = warmPreviews[session] ?: continue
            try {
                val metrics = activity.resources.displayMetrics
                val width = metrics.widthPixels.coerceIn(240, 1080)
                val height = (metrics.heightPixels.toLong() * width / metrics.widthPixels.coerceAtLeast(1)).toInt().coerceIn(320, 2160)
                renderingPreview = warm
                previewSurface = HomePreviewSurface(session, width, height)
                val batch = previewBatch
                warm.attempts = 0; warm.nullFrames = 0; warm.rejectedFrames = 0; warm.captureFailures = 0
                warm.startedElapsedMs = SystemClock.elapsedRealtime()
                warm.deadlineElapsedMs = warm.startedElapsedMs + 12000
                previewTimeout = Runnable { if (batch == previewBatch && renderingPreview === warm) finishPreview(stopLoading = true) }
                    .also { previewHandler.postDelayed(it, 12000) }
                session.setFocused(false)
                warm.audio.muteAudio(true)
                session.setActive(true)
                if (existing == null || warm.needsLoad) { warm.needsLoad = false; session.loadUri(window.url) }
                else scheduleRenderedPreview(session)
                return
            } catch (_: Exception) { finishPreview(stopLoading = true, advance = false) }
        }
    }
    private fun ownedRenderingKey(warm: WarmPreview): HomePreviewKey? {
        if (!ready || !overviewVisible || warmPreviews[warm.session] !== warm || sessions[warm.id] !== warm.session) return null
        val window = state.windows.firstOrNull { it.id == warm.id } ?: return null
        val key = previewKey(window) ?: return null
        return key.takeIf { window.roomId == state.activeRoomId && it.profile == warm.session.settings.contextId && ownsPreview(it) }
    }
    private fun scheduleRenderedPreview(session: GeckoSession, delayMs: Long = 250) {
        val warm = renderingPreview ?: return
        val surface = previewSurface ?: return
        if (warm.session !== session || renderingCapturePending || previewCaptureRetry != null) return
        if (ownedRenderingKey(warm) == null) { finishPreview(stopLoading = true); return }
        val remaining = warm.deadlineElapsedMs - SystemClock.elapsedRealtime()
        if (remaining <= 0) { finishPreview(stopLoading = true); return }
        val batch = previewBatch
        previewCaptureRetry = Runnable {
            if (batch == previewBatch && renderingPreview === warm && previewSurface === surface) {
                previewCaptureRetry = null
                captureRenderedPreview(session)
            }
        }.also { previewHandler.postDelayed(it, minOf(delayMs, remaining)) }
    }
    private fun captureRenderedPreview(session: GeckoSession) {
        val warm = renderingPreview ?: return
        if (warm.session !== session || renderingCapturePending) return
        val surface = previewSurface
        val key = ownedRenderingKey(warm)
        if (surface == null || key == null || SystemClock.elapsedRealtime() >= warm.deadlineElapsedMs) {
            finishPreview(stopLoading = true); return
        }
        if (status[warm.id]?.loading != false) { scheduleRenderedPreview(session); return }
        renderingCapturePending = true
        warm.attempts++
        val batch = previewBatch
        fun current() = batch == previewBatch && renderingPreview === warm && previewSurface === surface
        fun completed(retained: Boolean) {
            if (!current()) return
            renderingCapturePending = false
            if (ownedRenderingKey(warm) == null) finishPreview(stopLoading = true)
            else if (retained) finishPreview(stopLoading = false)
            else scheduleRenderedPreview(session)
        }
        try { surface.display.screenshot().aspectPreservingSize(360).capture().accept({ bitmap ->
            var retained = false
            try {
                if (current() && ownedRenderingKey(warm) != null && SystemClock.elapsedRealtime() < warm.deadlineElapsedMs) {
                    if (bitmap == null) warm.nullFrames++
                    else {
                        // A redirect can change the key while this capture is in flight.
                        // Discard that old frame and retry the same current session.
                        retained = ownedRenderingKey(warm) == key && status[warm.id]?.loading == false &&
                            retainPreview(key, bitmap, persist = true)
                        if (!retained) warm.rejectedFrames++
                    }
                }
            } catch (_: Exception) { if (current()) warm.captureFailures++ }
            finally { bitmap?.recycle(); completed(retained) }
        }, { if (current()) { warm.captureFailures++; completed(false) } }) }
        catch (_: Exception) { if (current()) { warm.captureFailures++; completed(false) } }
    }
    private fun finishPreview(stopLoading: Boolean, advance: Boolean = true) {
        previewTimeout?.let(previewHandler::removeCallbacks); previewTimeout = null
        previewCaptureRetry?.let(previewHandler::removeCallbacks); previewCaptureRetry = null
        val warm = renderingPreview
        renderingPreview = null; renderingCapturePending = false
        runCatching { previewSurface?.close() }; previewSurface = null
        if (warm != null && warmPreviews[warm.session] === warm) {
            warm.audio.pause(); warm.audio.muteAudio(true)
            if (stopLoading) { warm.needsLoad = true; warm.session.stop() }
            warm.session.setActive(false)
        }
        if (advance) previewHandler.post { startNextPreview() }
    }
    private fun cancelPreviewWork(stopLoading: Boolean = true) {
        previewBatch++; previewRead?.cancel(); previewRead = null; waitingPreviews.clear()
        finishPreview(stopLoading = stopLoading, advance = false)
    }
    private fun promotePreview(window: HomeWindow, session: GeckoSession, recordVisit: Boolean) {
        if (renderingPreview?.session === session) cancelPreviewWork(stopLoading = false)
        val warm = warmPreviews.remove(session) ?: return
        session.settings.setSuspendMediaWhenInactive(false)
        session.promptDelegate = promptDelegate; session.permissionDelegate = permissionDelegate
        media.attach(session, window.id, window.privateMode, window.title, window.url)
        val delegate = session.mediaSessionDelegate
        warm.features?.let { features -> warm.handle?.let { delegate?.onFeatures(session, it, features) } }
        warm.handle?.takeIf { it.isActive }?.let { handle ->
            delegate?.onActivated(session, handle)
            warm.metadata?.let { delegate?.onMetadata(session, handle, it) }
        }
        // Background loads are not visits. Selection of an already completed
        // page is; an unfinished page records its visit in ordinary onPageStop.
        // open(input) opts out because it may already have replaced window.url.
        if (recordVisit && warm.successfulLoad && warm.loadedUrl == window.url && !window.privateMode &&
            state.activeWindowId == window.id && sessions[window.id] === session && status[window.id]?.loading == false)
            state.rememberVisit(window)
        // Selecting a card restores ordinary playback policy, but never sends
        // Play. The page and all of its retained state are the same session.
        warm.audio.muteAudio(false)
        // A timed-out preview owns a stopped session, so merely attaching it
        // cannot finish its first page. Explicit selection retries that same
        // page once; open(input) already supplies its own navigation below.
        if (recordVisit && warm.needsLoad && !warm.successfulLoad && warm.id == window.id &&
            previewOwnerAllowed() && !overviewVisible && state.current == window &&
            session.settings.contextId == state.profileKey && sessions[window.id] === session) {
            warm.needsLoad = false
            session.loadUri(window.url)
        }
    }
    fun iconForUrl(url: String): Bitmap? = HomeUrls.origin(url)?.let(siteIcons::get)
    fun requestIcon(url: String, candidate: String? = null) {
        if (disposed || state.privateMode) return
        val origin = HomeUrls.origin(url) ?: return
        val key = candidate ?: origin
        if (!origin.startsWith("https://") || attemptedIcons.size >= 256 || !attemptedIcons.add(key)) return
        val generation = imageGeneration
        imagesScope.launch {
            val bitmap = withContext(Dispatchers.IO) { HomeSiteIcons.load(url, candidate) }
            if (bitmap != null && !disposed && generation == imageGeneration) {
                siteIcons[origin] = bitmap
                state.windows.filter { !it.privateMode && HomeUrls.origin(it.url) == origin }.forEach { icons[it.id] = bitmap }
            }
        }
    }
    private fun forgetImages(id: String) {
        previews.remove(id); previewKeys.remove(id); icons.remove(id); previewOrder.remove(id)
        val profile = state.profileKey
        imagesScope.launch(previewIo) { previewStore.remove(profile, id) }
    }

    fun start() {
        if (disposed || ready || starting) return
        starting = true
        applyTheme()
        filter.setEnabled(state.blockAds)
        filter.install(runtime).accept({
            starting = false
            if (disposed) return@accept
            ready = true; startupError = null; activate(); refreshPreviewCards(force = true)
        }, {
            starting = false
            if (disposed) return@accept
            startupError = state.text("Защита не загрузилась. Закрой Дом и открой снова.", "Protection could not start. Close Home and reopen it.")
        })
    }
    fun applyTheme() {
        runtime.settings.preferredColorScheme = when (state.theme) {
            "light" -> GeckoRuntimeSettings.COLOR_SCHEME_LIGHT
            "dark" -> GeckoRuntimeSettings.COLOR_SCHEME_DARK
            else -> GeckoRuntimeSettings.COLOR_SCHEME_SYSTEM
        }
    }
    fun activate() {
        if (disposed) return
        val w = state.current
        if (!ready || w == null || w.url == HomeUrls.START) {
            media.video.presentation.show(null)
            clearScrollPreviewWork()
            sessions.values.forEach { it.setActive(false) }
            activeSession = null; fullScreen = false; return
        }
        val session = sessions[w.id] ?: create(w, true).also { it.loadUri(w.url) }
        media.video.presentation.show(if (overviewVisible) null else session)
        if (!overviewVisible) promotePreview(w, session, recordVisit = true)
        // Only hidden sessions become inactive. Do not suspend the selected
        // document immediately after loadUri, before its native host attaches.
        sessions.values.filter { it !== session }.forEach { it.setActive(false) }
        if (activeSession !== session) { clearScrollPreviewWork(); resetBrowserControls(session); fullScreen = false }
        session.setActive(!overviewVisible); activeSession = session
        pageBottomMenu.refresh()
    }
    fun open(input: String, newWindow: Boolean = false, isPrivate: Boolean = state.privateMode) {
        val url = HomeUrls.address(input, state.searchEngine)
        if (url == null) { status[state.activeWindowId] = currentStatus.copy(error = state.text("Этот адрес нельзя открыть", "This address cannot be opened")); return }
        captureCurrentPreview(); cancelPreviewWork(); attemptedPreviews.clear()
        if (newWindow || state.current == null || state.current?.privateMode != isPrivate) {
            if (!canAddWindow()) return
            state.newWindow(isPrivate, url)
        }
        documentEpoch++; onPrivacyChanged?.invoke()
        val id = state.activeWindowId
        val oldUrl = state.current?.url
        state.updateWindow(id) { it.copy(url = url, title = "") }
        returnWindowId = null
        overviewVisible = url == HomeUrls.START
        if (overviewVisible) media.video.presentation.show(null)
        if (oldUrl != url) forgetImages(id)
        manifests.remove(id)
        status[id] = PageStatus(loading = url != HomeUrls.START)
        if (url == HomeUrls.START) { sessions.remove(id)?.let(::closeSession); activeSession = null; fullScreen = false; return }
        if (!ready) return
        val w = state.current ?: return
        val session = sessions[id] ?: create(w, true)
        promotePreview(w, session, recordVisit = false)
        session.loadUri(url); activate()
    }
    fun newWindow(privateMode: Boolean = state.privateMode) { if (!canAddWindow()) return; captureCurrentPreview(); cancelPreviewWork(); attemptedPreviews.clear(); state.newWindow(privateMode); returnWindowId = null; overviewVisible = true; documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    fun select(id: String) { captureCurrentPreview(); state.selectWindow(id); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    /** Reveal the exact existing player. A stale source never creates or reloads a window. */
    fun openMediaSource(sourceId: String): Boolean {
        if (disposed || !ready) return false
        val source = media.source(sourceId) ?: return false
        val window = state.windows.firstOrNull { it.id == source.windowId } ?: return false
        if (window.url == HomeUrls.START || sessions[window.id] !== source.session || !source.session.isOpen) return false
        select(window.id)
        return state.activeWindowId == window.id && activeSession === source.session && !overviewVisible
    }
    fun selectRoom(id: String) {
        if (state.windows.none { !it.privateMode && it.roomId == id } && !canAddWindow()) return
        captureCurrentPreview()
        state.selectRoom(id); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun close(id: String) {
        if (returnWindowId == id) returnWindowId = null
        if (renderingPreview?.id == id) cancelPreviewWork()
        sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id); forgetImages(id)
        val wasPrivate = state.windows.any { it.id == id && it.privateMode }
        state.closeWindow(id)
        if (wasPrivate && state.windows.none { it.privateMode }) resetPrivateContext()
        if (!overviewVisible) showCurrentPage()
        documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun closePrivate() {
        cancelPreviewWork()
        state.windows.filter { it.privateMode }.map { it.id }.forEach { id -> sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id); forgetImages(id) }
        resetPrivateContext()
        state.endPrivate(); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun switchProfile(key: String) {
        if (disposed) return
        clearScrollPreviewWork()
        cancelPreviewWork(); previewCards.clear(); requestedCards = null; attemptedPreviews.clear()
        val closing = sessions.values.toList()
        sessions.clear(); activeSession = null; status.clear(); manifests.clear()
        imageGeneration++; previews.clear(); previewKeys.clear(); icons.clear(); siteIcons.clear(); attemptedIcons.clear(); previewOrder.clear()
        closing.forEach(::closeSession)
        resetPrivateContext()
        state.switchProfile(key); showCurrentPage(); filter.setProfile(state.profileKey); filter.setEnabled(state.blockAds); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    private fun resetPrivateContext() {
        runtime.storageController.clearDataForSessionContext(privateContext)
        privateContext = "private-${UUID.randomUUID()}"
    }
    fun reload() { status[state.activeWindowId] = currentStatus.copy(error = null); activeSession?.reload() }
    private fun pageRefreshTarget(view: HomeGeckoView): PageRefreshTarget? {
        if (disposed || !ready || overviewVisible || fullScreen || currentStatus.loading || currentStatus.error != null ||
            activity.isFinishing || (activity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true)
            return null
        val window = state.current ?: return null
        val session = activeSession ?: return null
        if (currentView !== view || view.session !== session || !session.isOpen ||
            window.id != state.activeWindowId || window.privateMode != state.privateMode || sessions[window.id] !== session ||
            !view.isAttachedToWindow || !view.isShown || !view.hasWindowFocus() || view.width <= 0 || view.height <= 0) return null
        return PageRefreshTarget(session, documentEpoch)
    }

    /** Commit only the same foreground document that owned the initial DOWN. */
    fun requestPageRefresh(view: HomeGeckoView, expectedSession: GeckoSession, expectedDocument: Long): Boolean {
        val owner = pageRefreshTarget(view) ?: return false
        if (!view.pagePullEnabled || owner.session !== expectedSession || owner.document != expectedDocument) return false
        val id = state.activeWindowId
        val previous = currentStatus
        pageRefreshSession = owner.session
        status[id] = previous.copy(loading = true, progress = 0, error = null)
        return try {
            owner.session.reload()
            true
        } catch (_: RuntimeException) {
            pageRefreshSession = null
            status[id] = previous
            false
        }
    }
    fun stop() { activeSession?.stop() }
    fun back() { if (fullScreen) activeSession?.exitFullScreen() else activeSession?.goBack() }
    fun forward() { activeSession?.goForward() }
    fun desktopMode(enabled: Boolean) {
        val id = state.activeWindowId; state.updateWindow(id) { it.copy(desktopMode = enabled) }
        forgetImages(id)
        activeSession?.settings?.let { settings ->
            settings.userAgentMode = if (enabled) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
            settings.viewportMode = if (enabled) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        }
        reload()
    }
    fun dispose() {
        pageBottomMenu.close()
        controlsOffsetObserver = null
        currentView?.onControlsReveal = null
        cancelPreviewWork(); clearPagePreviewWork(); currentView?.onPointerGestureChanged = null
        (activity as? LifecycleOwner)?.lifecycle?.removeObserver(previewLifecycle)
        activity.window.decorView.viewTreeObserver.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(previewFocus)
        disposed = true
        media.dispose()
        imageGeneration++; imagesScope.cancel(); previews.clear(); previewKeys.clear(); previewCards.clear(); icons.clear(); siteIcons.clear(); currentView = null
        val closing = sessions.values.toList()
        state.persist(); sessions.clear(); activeSession = null
        closing.forEach(::closeSession)
        runtime.storageController.clearDataForSessionContext(privateContext)
    }
    private fun create(w: HomeWindow, openNow: Boolean, forPreview: Boolean = false): GeckoSession {
        val settings = GeckoSessionSettings.Builder()
            .contextId(if (w.privateMode) privateContext else state.profileKey)
            .usePrivateMode(w.privateMode)
            // Let music continue. Video is paused per element, not per tab.
            .suspendMediaWhenInactive(forPreview)
            .userAgentMode(if (w.desktopMode) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE)
            .viewportMode(if (w.desktopMode) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
            .build()
        val session = MediaGeckoSession(settings)
        sessions[w.id] = session
        filter.geometryExtension()?.let { media.video.bind(session, it) }
        if (forPreview) {
            // Include the native accessibility provider when Gecko opens this
            // background session. Its real view is bound only on selection.
            session.accessibility
            val warm = WarmPreview(w.id, session)
            warmPreviews[session] = warm
            // Queue muting before loadUri, not after an autoplay event. The
            // delegate additionally pauses any script which attempts playback.
            warm.audio.muteAudio(true)
            session.mediaSessionDelegate = object : MediaSession.Delegate {
                override fun onActivated(s: GeckoSession, media: MediaSession) {
                    if (warmPreviews[s] === warm) { warm.handle = media; media.muteAudio(true); media.pause() }
                }
                override fun onDeactivated(s: GeckoSession, media: MediaSession) { if (warmPreviews[s] === warm) warm.handle = media }
                override fun onPlay(s: GeckoSession, media: MediaSession) { if (warmPreviews[s] === warm) { media.muteAudio(true); media.pause() } }
                override fun onMetadata(s: GeckoSession, media: MediaSession, meta: MediaSession.Metadata) { if (warmPreviews[s] === warm) warm.metadata = meta }
                override fun onFeatures(s: GeckoSession, media: MediaSession, features: Long) { if (warmPreviews[s] === warm) warm.features = features }
            }
        } else media.attach(session, w.id, w.privateMode, w.title, w.url)
        fun owns(s: GeckoSession) = !disposed && sessions[w.id] === s
        // No user-facing prompt or permission decision can originate in the
        // preview queue. Normal delegates are restored only by selection.
        session.promptDelegate = if (forPreview) null else promptDelegate
        session.permissionDelegate = if (forPreview) null else permissionDelegate
        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(s: GeckoSession, url: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                if (owns(s) && url != null && HomeUrls.origin(url) != null) {
                    state.updateWindow(w.id) { it.copy(url = url) }
                    media.updateSource(s, state.windows.firstOrNull { it.id == w.id }?.title.orEmpty(), url)
                }
            }
            override fun onCanGoBack(s: GeckoSession, canGoBack: Boolean) { if (owns(s)) update(w.id) { it.copy(back = canGoBack) } }
            override fun onCanGoForward(s: GeckoSession, canGoForward: Boolean) { if (owns(s)) update(w.id) { it.copy(forward = canGoForward) } }
            override fun onLoadRequest(s: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> {
                if (!owns(s)) return GeckoResult.fromValue(AllowOrDeny.DENY)
                if (warmPreviews.containsKey(s) && request.uri != "about:blank" && !HomeUrls.safeToRemember(request.uri))
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                val scheme = Uri.parse(request.uri).scheme?.lowercase()
                if (scheme in setOf("https", "http") && HomeUrls.origin(request.uri) != null) return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                if (request.uri == "about:blank") return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                if (!warmPreviews.containsKey(s) && request.hasUserGesture && scheme in setOf("tel", "mailto", "sms", "geo", "market")) onExternalLink?.invoke(request.uri)
                return GeckoResult.fromValue(AllowOrDeny.DENY)
            }
            override fun onNewSession(s: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
                if (!owns(s) || warmPreviews.containsKey(s) || (uri != "about:blank" && HomeUrls.origin(uri) == null) || state.windows.size >= 1000) return null
                val next = state.newWindow(w.privateMode, uri)
                overviewVisible = false
                documentEpoch++; onPrivacyChanged?.invoke()
                val openedByGecko = create(next, false)
                media.video.presentation.show(openedByGecko)
                // Include the accessibility provider when Gecko opens the popup, before Compose attaches its view.
                openedByGecko.accessibility
                sessions.values.filter { it !== openedByGecko && it.isOpen }.forEach { it.setActive(false) }
                // Gecko opens this new session after the delegate returns. The
                // visibility request is queued; never open or load it ourselves.
                openedByGecko.setActive(true)
                clearScrollPreviewWork()
                activeSession = openedByGecko; resetBrowserControls(openedByGecko); fullScreen = false
                return GeckoResult.fromValue(openedByGecko)
            }
            override fun onLoadError(s: GeckoSession, uri: String?, error: WebRequestError): GeckoResult<String>? {
                if (!owns(s)) return null
                if (pageRefreshSession === s) pageRefreshSession = null
                update(w.id) { it.copy(loading = false, error = state.text("Не удалось открыть страницу. Проверь адрес и соединение.", "Could not open this page. Check the address and connection.")) }
                return null // Never suppress certificate validation or add certificate exceptions.
            }
        }
        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(s: GeckoSession, url: String) {
                if (!owns(s)) return
                (s as? MediaGeckoSession)?.notePreviewDocumentStart()
                pageBottomMenu.documentStarted(s); pageScrollY[s] = 0
                contentPainted.remove(s)
                warmPreviews[s]?.let { it.successfulLoad = false; it.loadedUrl = null }
                if (state.activeWindowId == w.id) { clearScrollPreviewWork(); documentEpoch++; onDocumentChanged?.invoke() }
                update(w.id) { it.copy(loading = true, progress = 0, error = null, secure = false) }
            }
            override fun onProgressChange(s: GeckoSession, progress: Int) { if (owns(s)) update(w.id) { it.copy(progress = progress) } }
            override fun onPageStop(s: GeckoSession, success: Boolean) {
                if (!owns(s)) return
                if (pageRefreshSession === s) pageRefreshSession = null
                update(w.id) { it.copy(loading = false, progress = 100) }
                pageBottomMenu.refresh()
                warmPreviews[s]?.let { warm ->
                    warm.successfulLoad = success
                    warm.loadedUrl = if (success) state.windows.firstOrNull { it.id == w.id }?.url else null
                }
                if (success) state.windows.firstOrNull { it.id == w.id }?.let {
                    if (!warmPreviews.containsKey(s)) state.rememberVisit(it)
                    if (!it.privateMode) requestIcon(it.url)
                    if (renderingPreview?.session === s) scheduleRenderedPreview(s, 350)
                    else if (s === activeSession) schedulePagePreview(350)
                }
                if (!success && renderingPreview?.session === s) finishPreview(stopLoading = true)
            }
            override fun onSecurityChange(s: GeckoSession, securityInfo: GeckoSession.ProgressDelegate.SecurityInformation) { if (owns(s)) update(w.id) { it.copy(secure = securityInfo.isSecure && !securityInfo.isException) } }
        }
        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onFirstComposite(s: GeckoSession) {
                if (owns(s) && s === activeSession) {
                    currentView?.onSessionFirstComposite(s)
                    currentView?.notifyAccessibilitySubtreeChanged(s); schedulePagePreview(350)
                }
                if (owns(s) && renderingPreview?.session === s) scheduleRenderedPreview(s, 350)
            }
            override fun onFirstContentfulPaint(s: GeckoSession) {
                if (owns(s)) { contentPainted.add(s); pageBottomMenu.refresh() }
                if (owns(s) && s === activeSession) { currentView?.notifyAccessibilitySubtreeChanged(s); schedulePagePreview(350) }
                if (owns(s) && renderingPreview?.session === s) scheduleRenderedPreview(s, 350)
            }
            override fun onTitleChange(s: GeckoSession, title: String?) {
                if (owns(s)) {
                    state.updateWindow(w.id) { it.copy(title = title.orEmpty().take(500)) }
                    media.updateSource(s, title.orEmpty(), state.windows.firstOrNull { it.id == w.id }?.url.orEmpty())
                }
            }
            override fun onCloseRequest(s: GeckoSession) { if (owns(s) && !warmPreviews.containsKey(s)) close(w.id) }
            override fun onFullScreen(s: GeckoSession, enabled: Boolean) {
                if (owns(s) && s === activeSession) { fullScreen = enabled; pageBottomMenu.invalidate(); if (!enabled) pageBottomMenu.refresh() }
            }
            override fun onExternalResponse(s: GeckoSession, response: WebResponse) {
                val callback = onDownload
                if (owns(s) && !warmPreviews.containsKey(s) && callback != null) callback(s, response) else response.body?.close()
            }
            override fun onContextMenu(s: GeckoSession, screenX: Int, screenY: Int, element: GeckoSession.ContentDelegate.ContextElement) { if (owns(s) && s === activeSession) onContextMenu?.invoke(s, element) }
            override fun onWebAppManifest(s: GeckoSession, manifest: JSONObject) {
                if (owns(s) && !w.privateMode) {
                    manifests[w.id] = manifest
                    val page = state.windows.firstOrNull { it.id == w.id }?.url ?: return
                    val declared = manifest.optJSONArray("icons")
                    for (i in 0 until minOf(declared?.length() ?: 0, 8)) {
                        val src = declared!!.optJSONObject(i)?.optString("src") ?: continue
                        val candidate = runCatching { java.net.URI(page).resolve(src).toString() }.getOrNull() ?: continue
                        if (HomeUrls.origin(candidate) == HomeUrls.origin(page)) { requestIcon(page, candidate); break }
                    }
                }
            }
            override fun onCrash(s: GeckoSession) { if (owns(s)) broken(w.id) }
            override fun onKill(s: GeckoSession) { if (owns(s)) broken(w.id) }
        }
        session.scrollDelegate = object : GeckoSession.ScrollDelegate {
            override fun onScrollChanged(s: GeckoSession, scrollX: Int, scrollY: Int) {
                if (owns(s)) {
                    pageScrollY[s] = scrollY
                    if (s === activeSession && !overviewVisible) {
                        noteControlsScroll(scrollY)
                        notePageScroll(s, scrollX, scrollY)
                    }
                }
            }
        }
        if (openNow) session.open(runtime)
        return session
    }
    private fun broken(id: String) {
        if (renderingPreview?.id == id) finishPreview(stopLoading = false)
        sessions.remove(id)?.let {
            if (pageRefreshSession === it) pageRefreshSession = null
            pageBottomMenu.forget(it); pageScrollY.remove(it); contentPainted.remove(it); warmPreviews.remove(it); media.detach(it); uploads.release(it)
        }
        update(id) { it.copy(loading = false, error = state.text("Окно было выгружено. Нажми «Повторить».", "This window was unloaded. Tap Retry.")) }
        if (state.activeWindowId == id) { clearScrollPreviewWork(); activeSession = null; fullScreen = false }
    }
    private fun closeSession(session: GeckoSession) {
        if (pageRefreshSession === session) pageRefreshSession = null
        pageBottomMenu.forget(session); pageScrollY.remove(session)
        if (scrollPreviewRequest?.session === session) clearScrollPreviewWork()
        if (renderingPreview?.session === session) finishPreview(stopLoading = true, advance = false)
        warmPreviews.remove(session)
        contentPainted.remove(session)
        media.detach(session)
        session.close()
        uploads.release(session)
    }
    fun retry() {
        if (sessions[state.activeWindowId] == null) activate() else reload()
    }
    private fun update(id: String, f: (PageStatus) -> PageStatus) { status[id] = f(status[id] ?: PageStatus()) }
    private fun canAddWindow(): Boolean {
        if (state.windows.size < 1000) return true
        onNotice?.invoke(state.text("Открыто слишком много окон. Закрой несколько окон и попробуй снова.", "Too many open windows. Close some windows and try again."))
        return false
    }
}
