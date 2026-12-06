package black.mouse.home.ui

import android.graphics.Rect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color

internal data class PageControlsGlass(val address: GlassFrame?, val player: GlassFrame?)

/** Both controls reuse one already blurred sample, but choose ink for their own area. */
@Composable internal fun rememberPageControlsGlass(
    frame: GlassFrame?, addressBounds: Rect?, playerBounds: Rect?
): PageControlsGlass = remember(frame, addressBounds, playerBounds) {
    if (frame == null || playerBounds == null) return@remember PageControlsGlass(frame, null)
    val width = frame.image.width
    val height = frame.image.height
    val pixels = IntArray(width * height)
    frame.image.readPixels(pixels)
    fun local(bounds: Rect?): GlassFrame? {
        if (bounds == null) return null
        fun Rect.region() = GlassSampleRegion(left, top, right, bottom)
        val region = PageControlsInk.sampleRegion(frame.bounds.region(), bounds.region(), width, height) ?: return null
        return frame.copy(foreground = Color(PageControlsInk.foreground(pixels, width, height,
            region.left, region.top, region.right, region.bottom)))
    }
    PageControlsGlass(local(addressBounds), local(playerBounds))
}
