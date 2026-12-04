package black.mouse.home.engine

import android.content.Context
import android.graphics.Region
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.accessibility.AccessibilityEvent
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView

/** Keep Gecko's screen coordinates in sync with its position inside Compose.
 * AndroidViewHolder consumes gatherTransparentRegion instead of forwarding it to
 * child views. Gecko normally uses that callback to position accessibility nodes,
 * so waiting for it leaves HTML controls at the window origin under our toolbar.
 */
class HomeGeckoView(context: Context) : GeckoView(context) {
    var onViewportChanged: (() -> Unit)? = null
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
                if (plan != null) scheduleSurfaceRecovery(current, plan)
            }
        }
        true
    }

    private fun bindRecoverySession(current: GeckoSession?) {
        if (recoverySession === current) return
        cancelSurfaceRecovery()
        recoverySession = current
    }

    private fun cancelSurfaceRecovery() {
        pendingSurfaceRecovery?.let(::removeCallbacks)
        pendingSurfaceRecovery = null
        surfaceRecovery.reset()
    }

    private fun observeImeViewport(observed: WindowInsetsCompat? = ViewCompat.getRootWindowInsets(this)) {
        val insets = observed ?: return
        surfaceRecovery.observe(insets.isVisible(WindowInsetsCompat.Type.ime()), insets.getInsets(WindowInsetsCompat.Type.ime()).bottom,
            width, height, rootView.width, rootView.height)
    }

    override fun setSession(session: GeckoSession) {
        super.setSession(session)
        bindRecoverySession(this.session)
        if (isAttachedToWindow) observeImeViewport()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        bindRecoverySession(session)
        if (session != null && isAttachedToWindow) observeImeViewport()
    }

    override fun dispatchApplyWindowInsets(insets: WindowInsets): WindowInsets {
        // An initial page can attach while the URL keyboard is already closing.
        // Record the real visible IME event before the first page pre-draw too.
        bindRecoverySession(session)
        if (session != null) {
            observeImeViewport(WindowInsetsCompat.toWindowInsetsCompat(insets, this))
            observeImeViewport()
        }
        return super.dispatchApplyWindowInsets(insets)
    }

    private fun scheduleSurfaceRecovery(expected: GeckoSession, plan: ImeSurfaceRecoveryPlan) {
        // The gate consumed this observed IME cycle before posting anything.
        // Surface changes caused by recovery itself cannot request it again.
        val recovery = Runnable {
            pendingSurfaceRecovery = null
            val insets = ViewCompat.getRootWindowInsets(this)
            if (session === expected && recoverySession === expected && isAttachedToWindow && isShown && hasWindowFocus() &&
                width == plan.width && height == plan.restoredHeight && rootView.width == plan.width && rootView.height == plan.restoredHeight &&
                insets != null && !insets.isVisible(WindowInsetsCompat.Type.ime()) && insets.getInsets(WindowInsetsCompat.Type.ime()).bottom == 0) {
                surfaceRecoveryRequests++
                lastSurfaceRecovery = plan
                // Gecko's public recovery replaces only its owned Surface and
                // reports a fresh surfaceChanged; it keeps the page/session.
                requestNewSurface()
            }
        }
        pendingSurfaceRecovery = recovery
        if (!post(recovery)) pendingSurfaceRecovery = null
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
        bindRecoverySession(session)
        if (session != null) observeImeViewport()
        viewTreeObserver.addOnPreDrawListener(positionListener)
    }

    override fun onDetachedFromWindow() {
        if (viewTreeObserver.isAlive) viewTreeObserver.removeOnPreDrawListener(positionListener)
        removeCallbacks(accessibilityChange)
        pendingAccessibilitySession = null
        cancelSurfaceRecovery()
        recoverySession = null
        lastSession = null
        super.onDetachedFromWindow()
    }
}

/** Pure state: a real visible IME and reduced viewport are both required. */
internal data class ImeSurfaceRecoveryPlan(val width: Int, val reducedHeight: Int, val restoredHeight: Int, val imeBottom: Int)
internal class ImeSurfaceRecoveryGate {
    private var imeObserved = false
    private var fullWidth = 0
    private var fullHeight = 0
    private var reducedHeight = 0
    private var imeBottom = 0
    fun reset() { imeObserved = false; fullWidth = 0; fullHeight = 0; reducedHeight = 0; imeBottom = 0 }
    fun observe(visible: Boolean, bottom: Int, width: Int, height: Int, rootWidth: Int, rootHeight: Int) {
        if (rootWidth <= 0 || rootHeight <= 0) return
        if (fullWidth != 0 && (rootWidth != fullWidth || rootHeight != fullHeight)) reset()
        if (visible) {
            // Compose may already have consumed the IME padding, while the
            // dispatched visibility is still the real observed visible event.
            imeObserved = true
            fullWidth = rootWidth; fullHeight = rootHeight; imeBottom = maxOf(imeBottom, bottom)
        }
        if (imeObserved && width == fullWidth && height in 1 until fullHeight)
            reducedHeight = if (reducedHeight == 0) height else minOf(reducedHeight, height)
    }
    fun takeRestored(visible: Boolean, bottom: Int, width: Int, height: Int, rootWidth: Int, rootHeight: Int, eligible: Boolean): ImeSurfaceRecoveryPlan? {
        if (visible || bottom != 0 || width != fullWidth || height != fullHeight ||
            rootWidth != fullWidth || rootHeight != fullHeight) return null
        // A completed hidden/full pre-draw without a reduced viewport ends the
        // cycle too. It must not arm a later unrelated layout change.
        if (reducedHeight == 0) { reset(); return null }
        if (!eligible) return null
        val plan = ImeSurfaceRecoveryPlan(fullWidth, reducedHeight, fullHeight, imeBottom)
        reset()
        return plan
    }
}
