package black.mouse.home.engine

import android.graphics.PixelFormat
import android.media.ImageReader
import android.os.Handler
import android.os.Looper
import org.mozilla.geckoview.GeckoDisplay
import org.mozilla.geckoview.GeckoSession

/** One temporary compositor target for an existing, never-selected window.
 * There is no second browsing context and no view over the user's current page.
 * ImageReader drains the producer so the small background surface cannot block
 * after its buffer queue fills. All acquire/release calls stay on the UI thread.
 */
internal class HomePreviewSurface(private val session: GeckoSession, private val width: Int, private val height: Int) : AutoCloseable {
    private val handler = Handler(Looper.getMainLooper())
    private var reader: ImageReader? = null
    private var closed = false
    private var recoveries = 0
    val display: GeckoDisplay = session.acquireDisplay()
    init {
        try { replaceSurface() }
        catch (error: Exception) { close(); throw error }
    }
    private fun replaceSurface() {
        if (closed) return
        val previous = reader
        if (previous != null) display.surfaceDestroyed()
        try {
            val next = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            next.setOnImageAvailableListener({ source -> runCatching { source.acquireLatestImage()?.close() } }, handler)
            reader = next
            display.surfaceChanged(GeckoDisplay.SurfaceInfo.Builder(next.surface).size(width, height)
                .newSurfaceProvider {
                    if (!closed) {
                        if (recoveries++ == 0) try { replaceSurface() } catch (_: Exception) { close() }
                        else close()
                    }
                }.build())
        } finally { previous?.close() }
    }
    override fun close() {
        if (closed) return
        closed = true
        try { if (reader != null) display.surfaceDestroyed() }
        finally {
            try { session.releaseDisplay(display) }
            finally { reader?.close(); reader = null }
        }
    }
}
