package black.mouse.home.engine

import android.content.Context
import android.graphics.Color
import android.graphics.Region
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.accessibility.AccessibilityEvent
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.PanZoomController

internal data class PageRefreshTarget(val session: GeckoSession, val document: Long)

/** Keep Gecko's screen coordinates in sync with its position inside Compose.
 * AndroidViewHolder consumes gatherTransparentRegion instead of forwarding it to
 * child views. Gecko normally uses that callback to position accessibility nodes,
 * so waiting for it leaves HTML controls at the window origin under our toolbar.
 */
class HomeGeckoView(context: Context) : GeckoView(context) {
    var onViewportChanged: (() -> Unit)? = null
    internal var onBrowserInsetsChanged: ((BrowserViewportInsets, Int) -> Unit)? = null
    internal var onPointerGestureChanged: ((Boolean) -> Unit)? = null
    internal var pointerGestureActive = false; private set
    internal var readPageRefreshTarget: (() -> PageRefreshTarget?)? = null
    internal var onPageRefresh: ((PageRefreshTarget) -> Boolean)? = null
    internal var onPagePullProgress: ((Float) -> Unit)? = null
    internal var pagePullEnabled = false
        set(value) { field = value; if (!value) cancelPageRefreshGesture() }
    private val pagePull = PagePullRefreshGesture(ViewConfiguration.get(context).scaledTouchSlop.toFloat(),
        96f * resources.displayMetrics.density, ViewConfiguration.getLongPressTimeout().toLong())
    private var pagePullTarget: PageRefreshTarget? = null
    private var pagePullBinding = -1L
    private var pagePullDownTime = -1L
    private var pagePullPointer = -1
    private var publishedPullProgress = 0f
    // Detach alone keeps pending snapshots valid; rebinding this surface does not.
    internal var sessionBindingEpoch = 0L; private set
    internal var sessionCoverColor = Color.WHITE
    internal var hasPresentedSessionFrame = false; private set
    private var handoffSession: GeckoSession? = null
    private var handoffDraw: Runnable? = null
    private var handoffQueued = false
    init { setBackgroundColor(android.graphics.Color.TRANSPARENT) }
    private var requestedBrowserInsets = BrowserViewportInsets()
    private var protectTopFade = false
    internal var browserInsets = BrowserViewportInsets(); private set

    /** The real website surface runs behind the edge fades and floating search.
     * Insets describe reachable controls, not a cropped rendering rectangle.
     * Document end spacing is supplied by the isolated built-in content script;
     * Gecko's toolbar viewport protects the page's lower edge. The separate
     * scroll overlap keeps normal-flow content reachable above native chrome.
     */
    fun setBrowserInsets(topPx: Int, leftPx: Int, rightPx: Int, bottomOverlayPx: Int,
                         endScrollGapPx: Int = 0, protectTopFade: Boolean = false,
                         scrollOverlayPx: Int = bottomOverlayPx) {
        requestedBrowserInsets = BrowserViewportInsets(topPx, leftPx, rightPx, bottomOverlayPx, endScrollGapPx, scrollOverlayPx)
        this.protectTopFade = protectTopFade
        applyBrowserInsets()
    }

    private fun applyBrowserInsets(hostWidth: Int = width, hostHeight: Int = height): Boolean {
        if (hostWidth <= 0 || hostHeight <= 0) return false
        val next = requestedBrowserInsets.copy(top = if (protectTopFade)
            kotlin.math.ceil(browserEdgeFadeExtent(hostHeight.toFloat(), requestedBrowserInsets.top).toDouble()).toInt()
            else requestedBrowserInsets.top).fit(hostWidth, hostHeight)
        onBrowserInsetsChanged?.invoke(next, hostWidth - next.left - next.right)
        if (next == browserInsets) return false
        cancelPageRefreshGesture()
        browserInsets = next
        setPadding(next.left, 0, next.right, 0)
        setDynamicToolbarMaxHeight(next.bottom)
        setVerticalClipping(0)
        lastWidth = -1 // Re-report the child surface's changed screen origin.
        return true
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        // Insets can arrive before this host has its first size. FrameLayout
        // must see them before measuring Gecko's MATCH_PARENT SurfaceView;
        // applying them only in onSizeChanged moves an already full-height
        // child below the status area without shortening its actual buffer.
        if (MeasureSpec.getMode(widthMeasureSpec) != MeasureSpec.UNSPECIFIED &&
            MeasureSpec.getMode(heightMeasureSpec) != MeasureSpec.UNSPECIFIED) {
            applyBrowserInsets(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        // AT_MOST/UNSPECIFIED parents may resolve to a smaller actual host.
        // One bounded remeasure keeps the child and fitted insets consistent.
        if (applyBrowserInsets(measuredWidth, measuredHeight))
            super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    /** Gecko's PanZoomController explicitly requires surface-local coordinates.
     * MotionEvent.offsetLocation preserves raw screen positions and all pointers;
     * forwarding unadjusted host coordinates would overwrite the surface origin
     * and move real page taps by the safe-area inset.
     */
    private inline fun <T> inSurfaceCoordinates(event: MotionEvent, action: (MotionEvent) -> T): T {
        if (paddingLeft == 0 && paddingTop == 0) return action(event)
        val local = MotionEvent.obtain(event)
        local.offsetLocation(-paddingLeft.toFloat(), -paddingTop.toFloat())
        // Gecko161 can retain this exact event in its pre-compositor queue.
        // Ownership therefore leaves this call: an immediate recycle would
        // invalidate delayed input. MotionEvent's native allocation is released
        // when the engine no longer retains this owned copy and GC collects it.
        return action(local)
    }

    /** Observe the real gesture without replacing listeners or changing input. */
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        val action = event.actionMasked
        if (action == MotionEvent.ACTION_DOWN && !pointerGestureActive) {
            pointerGestureActive = true
            onPointerGestureChanged?.invoke(true)
        }
        var handled = false
        try {
            handled = super.dispatchTouchEvent(event)
            return handled
        } finally {
            if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL ||
                (action == MotionEvent.ACTION_DOWN && !handled)) {
                val wasActive = pointerGestureActive
                pointerGestureActive = false
                if (wasActive) onPointerGestureChanged?.invoke(false)
            }
        }
    }

    internal fun clearPointerGestureObservation() {
        pointerGestureActive = false
        cancelPageRefreshGesture()
    }

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        if (!hasWindowFocus) clearPointerGestureObservation()
        super.onWindowFocusChanged(hasWindowFocus)
    }

    internal fun cancelPageRefreshGesture() {
        pagePull.cancel()
        pagePullTarget = null
        pagePullBinding = -1L
        pagePullDownTime = -1L
        pagePullPointer = -1
        publishPullProgress()
    }

    private fun publishPullProgress() {
        val progress = pagePull.progress
        if (progress != publishedPullProgress) {
            publishedPullProgress = progress
            onPagePullProgress?.invoke(progress)
        }
    }

    private fun ownsPagePull(target: PageRefreshTarget): Boolean {
        if (!pagePullEnabled || pagePullTarget !== target || session !== target.session ||
            sessionBindingEpoch != pagePullBinding || !isAttachedToWindow || !isShown || !hasWindowFocus()) return false
        val current = readPageRefreshTarget?.invoke() ?: return false
        return current.session === target.session && current.document == target.document
    }

    /** Observe only the current page's touch stream. Gecko decides whether its
     * actual scroll container and touch listeners permit a browser refresh.
     * DOWN goes through the detail API once; every MOVE/UP still reaches Gecko.
     * Pending or stale APZ responses never authorize a deferred refresh.
     */
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val action = event.actionMasked
        if (action == MotionEvent.ACTION_DOWN) {
            cancelPageRefreshGesture()
            val target = if (pagePullEnabled && event.pointerCount == 1 &&
                event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN) && isAttachedToWindow && isShown && hasWindowFocus())
                readPageRefreshTarget?.invoke() else null
            if (target != null && session === target.session) {
                pagePullTarget = target
                pagePullBinding = sessionBindingEpoch
                pagePullDownTime = event.downTime
                pagePullPointer = event.getPointerId(0)
                val token = pagePull.begin(event.x, event.y, event.eventTime)
                // This existing override applies the surface-coordinate offset
                // exactly once. Calling super.onTouchEvent as well would send
                // a duplicate DOWN and break Gecko's input block ownership.
                onTouchEventForDetailResult(event).accept({ detail ->
                    post {
                        val handled = detail?.handledResult()
                        val allowed = ownsPagePull(target) && detail != null &&
                            (handled == PanZoomController.INPUT_RESULT_HANDLED ||
                             handled == PanZoomController.INPUT_RESULT_UNHANDLED) &&
                            (detail.scrollableDirections() and PanZoomController.SCROLLABLE_FLAG_TOP) == 0 &&
                            (detail.overscrollDirections() and PanZoomController.OVERSCROLL_FLAG_VERTICAL) != 0
                        pagePull.resolve(token, allowed)
                        publishPullProgress()
                    }
                }, { _ -> post { pagePull.resolve(token, false); publishPullProgress() } })
                return true
            }
        }
        val target = pagePullTarget
        if (target != null && (!ownsPagePull(target) || event.pointerCount != 1 ||
                event.downTime != pagePullDownTime || event.getPointerId(0) != pagePullPointer ||
                action == MotionEvent.ACTION_POINTER_DOWN || action == MotionEvent.ACTION_POINTER_UP ||
                action == MotionEvent.ACTION_CANCEL)) cancelPageRefreshGesture()
        when (action) {
            MotionEvent.ACTION_MOVE -> {
                pagePull.move(event.x, event.y, event.eventTime, event.pointerCount)
                publishPullProgress()
            }
            MotionEvent.ACTION_CANCEL -> cancelPageRefreshGesture()
        }
        val refresh = action == MotionEvent.ACTION_UP && pagePullTarget != null &&
            pagePull.release(event.x, event.y, event.eventTime)
        // The page receives its final event before a reload can begin.
        val handled = inSurfaceCoordinates(event) { super.onTouchEvent(it) }
        if (action == MotionEvent.ACTION_UP) {
            publishPullProgress()
            if (refresh && target != null && ownsPagePull(target)) onPageRefresh?.invoke(target)
            cancelPageRefreshGesture()
        }
        return handled
    }
    override fun onGenericMotionEvent(event: MotionEvent): Boolean = inSurfaceCoordinates(event) { super.onGenericMotionEvent(it) }
    override fun onTouchEventForDetailResult(event: MotionEvent): GeckoResult<PanZoomController.InputResultDetail> =
        inSurfaceCoordinates(event) { super.onTouchEventForDetailResult(it) }
    private val location = IntArray(2)
    private val region = Region()
    private var lastX = Int.MIN_VALUE
    private var lastY = Int.MIN_VALUE
    private var lastWidth = -1
    private var lastHeight = -1
    private var lastSession: GeckoSession? = null
    private var pendingAccessibilitySession: GeckoSession? = null
    private val surfaceRecovery = ImeSurfaceRecoveryGate()
    private var recoverySession: GeckoSession? = null
    private var pendingSurfaceRecovery: Runnable? = null
    internal var surfaceRecoveryRequests = 0; private set
    internal var lastSurfaceRecovery: ImeSurfaceRecoveryPlan? = null; private set
    private val recoveryTrace = ArrayDeque<ImeSurfaceRecoveryObservation>(16)
    private var lastGeometryObservation: ImeSurfaceRecoveryObservation? = null
    internal val surfaceRecoveryTrace: List<ImeSurfaceRecoveryObservation> get() = recoveryTrace.toList()
    private val accessibilityChange = Runnable {
        val expected = pendingAccessibilitySession
        pendingAccessibilitySession = null
        if (expected != null && session === expected && lastSession === expected && isAttachedToWindow && isShown &&
            width > 0 && height > 0 && expected.accessibility.view === this) {
            parent?.notifySubtreeAccessibilityStateChanged(
                this, this, AccessibilityEvent.CONTENT_CHANGE_TYPE_SUBTREE)
        }
    }
    private val positionListener = ViewTreeObserver.OnPreDrawListener {
        val current = session
        bindRecoverySession(current)
        if (current != null && isAttachedToWindow && width > 0 && height > 0) {
            getLocationOnScreen(location)
            val sessionChanged = current !== lastSession
            if (sessionChanged || location[0] != lastX || location[1] != lastY || width != lastWidth || height != lastHeight) {
                // Gecko reads its actual SurfaceView origin and updates screenOriginChanged.
                // This does not move the view or compensate test coordinates.
                region.setEmpty()
                gatherTransparentRegion(region)
                lastSession = current
                lastX = location[0]; lastY = location[1]
                lastWidth = width; lastHeight = height
                onViewportChanged?.invoke()
                if (sessionChanged) notifyAccessibilitySubtreeChanged(current)
            }
            observeImeViewport()
            val insets = ViewCompat.getRootWindowInsets(this)
            if (insets != null && pendingSurfaceRecovery == null) {
                val plan = surfaceRecovery.takeRestored(
                    insets.isVisible(WindowInsetsCompat.Type.ime()), insets.getInsets(WindowInsetsCompat.Type.ime()).bottom,
                    width, height, rootView.width, rootView.height, isShown && hasWindowFocus())
                if (plan != null) {
                    recordSurfaceRecovery(4, insets)
                    scheduleSurfaceRecovery(current, plan)
                }
            }
        }
        true
    }

    private fun bindRecoverySession(current: GeckoSession?) {
        if (recoverySession === current) return
        cancelSurfaceRecovery()
        recoverySession = current
        recoveryTrace.clear()
        lastGeometryObservation = null
        recordSurfaceRecovery(2)
    }

    private fun cancelSurfaceRecovery() {
        pendingSurfaceRecovery?.let(::removeCallbacks)
        pendingSurfaceRecovery = null
        surfaceRecovery.reset()
    }

    private fun observeImeViewport(observed: WindowInsetsCompat? = ViewCompat.getRootWindowInsets(this)) {
        // The actual reduced viewport can arrive after Compose has consumed
        // the IME insets, or before root insets are available to this child.
        if (surfaceRecovery.observe(width, height, rootView.width, rootView.height,
                observed?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: -1)) {
            pendingSurfaceRecovery?.let(::removeCallbacks)
            pendingSurfaceRecovery = null
        }
        recordSurfaceRecovery(1, observed)
    }

    private fun recordSurfaceRecovery(eventCode: Int, insets: WindowInsetsCompat? = ViewCompat.getRootWindowInsets(this)) {
        val observation = ImeSurfaceRecoveryObservation(eventCode, width, height, rootView.width, rootView.height,
            insets?.let { if (it.isVisible(WindowInsetsCompat.Type.ime())) 1 else 0 } ?: -1,
            insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: -1,
            if (session != null && isAttachedToWindow && isShown && hasWindowFocus()) 1 else 0,
            if (surfaceRecovery.isArmed) 1 else 0)
        if (eventCode == 1) {
            if (observation == lastGeometryObservation) return
            lastGeometryObservation = observation
        } else if (recoveryTrace.lastOrNull() == observation) return
        if (recoveryTrace.size == 16) recoveryTrace.removeFirst()
        recoveryTrace.addLast(observation)
    }

    private fun cancelSessionHandoff() {
        val owner = handoffSession
        val callback = handoffDraw
        handoffSession = null; handoffDraw = null; handoffQueued = false
        if (owner != null && callback != null) owner.compositorController.removeDrawCallback(callback)
    }

    override fun releaseSession(): GeckoSession? {
        cancelSessionHandoff()
        hasPresentedSessionFrame = false
        return super.releaseSession()
    }

    private fun awaitSessionFrame(session: GeckoSession) {
        val binding = sessionBindingEpoch
        handoffSession = session
        val callback = Runnable {
            if (handoffSession === session && this.session === session &&
                binding == sessionBindingEpoch && !handoffQueued) {
                handoffQueued = true
                // The compositor iterates its callback list while notifying;
                // remove ours only after that iteration has completed.
                post {
                    if (handoffSession === session && this.session === session && binding == sessionBindingEpoch) {
                        cancelSessionHandoff()
                        hasPresentedSessionFrame = true
                        coverUntilFirstPaint(Color.TRANSPARENT)
                        session.compositorController.setClearColor(sessionCoverColor)
                    }
                }
            }
        }
        handoffDraw = callback
        session.compositorController.addDrawCallback(callback)
    }

    override fun setSession(session: GeckoSession) {
        if (this.session === session) return
        cancelPageRefreshGesture(); sessionBindingEpoch++
        // A persistent Surface can still contain the previous window's pixels.
        // Cover the handoff, including private-to-ordinary changes, until this
        // session actually draws. First-document-paint alone is insufficient
        // when returning to an already loaded page.
        coverUntilFirstPaint(sessionCoverColor)
        super.setSession(session)
        awaitSessionFrame(session)
        bindRecoverySession(this.session)
        if (isAttachedToWindow) observeImeViewport()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        if (w != oldw || h != oldh) cancelPageRefreshGesture()
        super.onSizeChanged(w, h, oldw, oldh)
        applyBrowserInsets()
        bindRecoverySession(session)
        if (session != null && isAttachedToWindow) observeImeViewport()
    }

    override fun dispatchApplyWindowInsets(insets: WindowInsets): WindowInsets {
        // An initial page can attach while the URL keyboard is already closing.
        // Record the actual viewport before the first page pre-draw too.
        bindRecoverySession(session)
        if (session != null) {
            observeImeViewport(WindowInsetsCompat.toWindowInsetsCompat(insets, this))
            observeImeViewport()
        }
        return super.dispatchApplyWindowInsets(insets)
    }

    private fun scheduleSurfaceRecovery(expected: GeckoSession, plan: ImeSurfaceRecoveryPlan) {
        // Reserve first; a temporary focus/insets change after posting must
        // not lose the observed restoration. Commit only at the final guard.
        val recovery = Runnable {
            pendingSurfaceRecovery = null
            val insets = ViewCompat.getRootWindowInsets(this)
            if (session === expected && recoverySession === expected && isAttachedToWindow) observeImeViewport(insets)
            if (session === expected && recoverySession === expected && isAttachedToWindow && isShown && hasWindowFocus() &&
                width == plan.width && height == plan.restoredHeight && rootView.width == plan.width && rootView.height == plan.restoredHeight &&
                insets != null && surfaceRecovery.commitRestored(plan,
                    insets.isVisible(WindowInsetsCompat.Type.ime()), insets.getInsets(WindowInsetsCompat.Type.ime()).bottom,
                    width, height, rootView.width, rootView.height, true)) {
                surfaceRecoveryRequests++
                lastSurfaceRecovery = plan
                recordSurfaceRecovery(6, insets)
                // Gecko's public recovery replaces only its owned Surface and
                // reports a fresh surfaceChanged; it keeps the page/session.
                requestNewSurface()
            } else recordSurfaceRecovery(7, insets)
        }
        pendingSurfaceRecovery = recovery
        if (post(recovery)) recordSurfaceRecovery(5) else {
            pendingSurfaceRecovery = null
            recordSurfaceRecovery(8)
        }
    }

    /** Compose leaves AndroidView subtree notifications to the native child.
     * Gecko's view binding does not announce a new virtual tree, and native
     * events emitted before a popup's host binds cannot reach Android. Announce
     * the actual bound/painted subtree once, after the current UI update; this
     * does not replace Gecko's provider or synthesize page nodes.
     */
    internal fun notifyAccessibilitySubtreeChanged(expected: GeckoSession) {
        if (session !== expected || !isAttachedToWindow || pendingAccessibilitySession === expected) return
        removeCallbacks(accessibilityChange)
        pendingAccessibilitySession = expected
        if (!post(accessibilityChange)) pendingAccessibilitySession = null
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (!hasPresentedSessionFrame && handoffSession == null) session?.let(::awaitSessionFrame)
        bindRecoverySession(session)
        if (session != null) observeImeViewport()
        viewTreeObserver.addOnPreDrawListener(positionListener)
    }

    override fun onDetachedFromWindow() {
        cancelSessionHandoff()
        clearPointerGestureObservation()
        if (viewTreeObserver.isAlive) viewTreeObserver.removeOnPreDrawListener(positionListener)
        removeCallbacks(accessibilityChange)
        pendingAccessibilitySession = null
        cancelSurfaceRecovery()
        recoverySession = null
        recordSurfaceRecovery(3)
        lastSession = null
        super.onDetachedFromWindow()
    }
}

/** Pure state: an actual reduced viewport must restore under the same root. */
internal data class ImeSurfaceRecoveryPlan(val width: Int, val reducedHeight: Int, val restoredHeight: Int, val imeBottom: Int)
/** Bounded geometry/lifecycle facts only; no page, account or session identifiers. */
internal data class ImeSurfaceRecoveryObservation(
    val eventCode: Int, val width: Int, val height: Int, val rootWidth: Int, val rootHeight: Int,
    val imeVisible: Int, val imeBottom: Int, val eligible: Int, val armed: Int)
internal class ImeSurfaceRecoveryGate {
    private var fullWidth = 0
    private var fullHeight = 0
    private var reducedHeight = 0
    private var imeBottom = 0
    private var reservedPlan: ImeSurfaceRecoveryPlan? = null
    val isArmed: Boolean get() = reducedHeight > 0
    fun reset() { fullWidth = 0; fullHeight = 0; reducedHeight = 0; imeBottom = 0; reservedPlan = null }

    /** Returns true when a previously reserved callback must be cancelled. */
    fun observe(width: Int, height: Int, rootWidth: Int, rootHeight: Int, bottom: Int): Boolean {
        val previousPlan = reservedPlan
        if (rootWidth <= 0 || rootHeight <= 0 || width != rootWidth || height <= 0 || height > rootHeight) {
            reset()
            return previousPlan != null
        }
        if (fullWidth != 0 && (rootWidth != fullWidth || rootHeight != fullHeight)) reset()
        fullWidth = rootWidth
        fullHeight = rootHeight
        if (height < fullHeight) {
            reducedHeight = if (reducedHeight == 0) height else minOf(reducedHeight, height)
            reservedPlan = null
        }
        if (isArmed) imeBottom = maxOf(imeBottom, bottom)
        return previousPlan != null && reservedPlan !== previousPlan
    }

    fun takeRestored(visible: Boolean, bottom: Int, width: Int, height: Int, rootWidth: Int, rootHeight: Int, eligible: Boolean): ImeSurfaceRecoveryPlan? {
        observe(width, height, rootWidth, rootHeight, bottom)
        if (!isRestored(visible, bottom, width, height, rootWidth, rootHeight, eligible)) return null
        return reservedPlan ?: ImeSurfaceRecoveryPlan(fullWidth, reducedHeight, fullHeight, imeBottom).also { reservedPlan = it }
    }

    fun commitRestored(plan: ImeSurfaceRecoveryPlan, visible: Boolean, bottom: Int, width: Int, height: Int,
                       rootWidth: Int, rootHeight: Int, eligible: Boolean): Boolean {
        observe(width, height, rootWidth, rootHeight, bottom)
        if (reservedPlan !== plan || !isRestored(visible, bottom, width, height, rootWidth, rootHeight, eligible)) return false
        reset()
        return true
    }

    private fun isRestored(visible: Boolean, bottom: Int, width: Int, height: Int,
                           rootWidth: Int, rootHeight: Int, eligible: Boolean): Boolean {
        if (visible || bottom != 0 || width != fullWidth || height != fullHeight ||
            rootWidth != fullWidth || rootHeight != fullHeight) return false
        return isArmed && eligible
    }
}
