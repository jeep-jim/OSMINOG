package black.mouse.home.ui

import android.graphics.Rect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.structuralEqualityPolicy

@Stable internal class PageGlass(val frame: State<GlassFrame?>) {
    // Only an actual black/white ink change invalidates the controls' composition.
    val foreground by derivedStateOf(structuralEqualityPolicy()) { frame.value?.foreground }
}
internal data class PageControlsGlass(val address: PageGlass, val player: PageGlass?)

/** Both controls reuse one already blurred sample, but choose ink for their own area. */
@Composable internal fun rememberPageControlsGlass(
    frame: State<GlassFrame?>, addressBounds: Rect?, playerBounds: Rect?
): PageControlsGlass = remember(frame, addressBounds, playerBounds) {
    fun local(bounds: Rect?) = PageGlass(derivedStateOf {
        frame.value?.let { current ->
            val ink = current.regionalInk.firstOrNull { it.bounds == bounds }?.foreground ?: current.foreground
            current.copy(foreground = ink)
        }
    })
    PageControlsGlass(local(addressBounds), playerBounds?.let(::local))
}
