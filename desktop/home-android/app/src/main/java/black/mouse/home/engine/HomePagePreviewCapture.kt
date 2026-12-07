package black.mouse.home.engine

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import java.util.concurrent.atomic.AtomicBoolean

/** A visible page thumbnail without Gecko's Main-thread hardware-buffer readback.
 * The caller keeps one request in flight and owns a successful bitmap on Main.
 * This helper never copies the app window or its private/native controls.
 */
internal object HomePagePreviewCapture {
    private val main = Handler(Looper.getMainLooper())
    // Process-owned: a detached Activity must not terminate a pending native copy.
    private val copies by lazy { Handler(HandlerThread("MousePreviewCopy").apply { start() }.looper) }

    fun capture(view: HomeGeckoView, source: Rect, width: Int, height: Int, complete: (Bitmap?) -> Unit) {
        check(Looper.myLooper() === Looper.getMainLooper())
        val surface = findSurface(view)
        val frame = surface?.holder?.surfaceFrame
        if (surface == null || frame == null || !surface.isShown || !surface.holder.surface.isValid ||
            width !in 1..360 || height !in 1..720 || source.isEmpty || source.left < 0 || source.top < 0 ||
            source.right > surface.width || source.bottom > surface.height ||
            frame.width() != surface.width || frame.height() != surface.height) {
            complete(null)
            return
        }
        val bitmap = try { Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888) }
        catch (_: OutOfMemoryError) { complete(null); return }
        catch (_: Exception) { complete(null); return }
        val settled = AtomicBoolean(false)
        fun finish(success: Boolean) {
            if (!settled.compareAndSet(false, true)) return
            val result = if (success) bitmap else { bitmap.recycle(); null }
            if (Looper.myLooper() === Looper.getMainLooper()) complete(result)
            else if (!main.post { complete(result) }) {
                // The process's Main looper is exiting; no consumer can own it.
                result?.recycle()
            }
        }
        try {
            PixelCopy.request(surface, Rect(source), bitmap, { result ->
                finish(result == PixelCopy.SUCCESS)
            }, copies)
        } catch (_: Exception) { finish(false) }
    }

    private fun findSurface(view: View): SurfaceView? {
        if (view is SurfaceView) return view
        if (view is ViewGroup) for (index in 0 until view.childCount)
            findSurface(view.getChildAt(index))?.let { return it }
        return null
    }
}
