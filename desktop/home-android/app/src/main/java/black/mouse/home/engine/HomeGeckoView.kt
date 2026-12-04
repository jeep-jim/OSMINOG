package black.mouse.home.engine

import android.content.Context
import android.graphics.Region
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.accessibility.AccessibilityEvent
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
        if (current != null && isAttachedToWindow && width > 0 && height > 0) {
            getLocationOnScreen(location)
            val sessionChanged = current !== lastSession
            val sizeChanged = width != lastWidth || height != lastHeight
            if (sessionChanged || location[0] != lastX || location[1] != lastY || width != lastWidth || height != lastHeight) {
                // Gecko reads its actual SurfaceView origin and updates screenOriginChanged.
                // This does not move the view or compensate test coordinates.
                region.setEmpty()
                gatherTransparentRegion(region)
                lastSession = current
                lastX = location[0]; lastY = location[1]
                lastWidth = width; lastHeight = height
                if (sizeChanged) {
                    // SurfaceView records its transparent hole into the parent
                    // drawing. Request a fresh drawing at the new measured size
                    // as well as the buffer resize, so an old IME-sized hole is
                    // not retained by the surrounding Compose drawing.
                    // Keep the same session, surface backend and IME viewport.
                    invalidateSurfaceDrawing(this)
                    postInvalidateOnAnimation()
                }
                onViewportChanged?.invoke()
                if (sessionChanged) notifyAccessibilitySubtreeChanged(current)
            }
        }
        true
    }

    private fun invalidateSurfaceDrawing(view: View) {
        if (view is SurfaceView) view.postInvalidateOnAnimation()
        else if (view is ViewGroup) for (index in 0 until view.childCount) invalidateSurfaceDrawing(view.getChildAt(index))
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
        viewTreeObserver.addOnPreDrawListener(positionListener)
    }

    override fun onDetachedFromWindow() {
        if (viewTreeObserver.isAlive) viewTreeObserver.removeOnPreDrawListener(positionListener)
        removeCallbacks(accessibilityChange)
        pendingAccessibilitySession = null
        lastSession = null
        super.onDetachedFromWindow()
    }
}
