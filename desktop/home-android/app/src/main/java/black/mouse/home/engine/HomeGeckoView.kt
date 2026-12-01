package black.mouse.home.engine

import android.content.Context
import android.graphics.Region
import android.view.ViewTreeObserver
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
    private val positionListener = ViewTreeObserver.OnPreDrawListener {
        val current = session
        if (current != null && isAttachedToWindow && width > 0 && height > 0) {
            getLocationOnScreen(location)
            if (current !== lastSession || location[0] != lastX || location[1] != lastY || width != lastWidth || height != lastHeight) {
                // Gecko reads its actual SurfaceView origin and updates screenOriginChanged.
                // This does not move the view or compensate test coordinates.
                region.setEmpty()
                gatherTransparentRegion(region)
                lastSession = current
                lastX = location[0]; lastY = location[1]
                lastWidth = width; lastHeight = height
                onViewportChanged?.invoke()
            }
        }
        true
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        viewTreeObserver.addOnPreDrawListener(positionListener)
    }

    override fun onDetachedFromWindow() {
        if (viewTreeObserver.isAlive) viewTreeObserver.removeOnPreDrawListener(positionListener)
        lastSession = null
        super.onDetachedFromWindow()
    }
}
