package black.mouse.home.ui

import androidx.compose.foundation.LocalIndication
import androidx.compose.material.ripple.RippleAlpha
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalRippleConfiguration
import androidx.compose.material3.RippleConfiguration
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider

// Pinned Material3 1.4.0 reads this configuration in both its own controls and
// the ripple supplied to Foundation clickables. A null configuration would
// also remove keyboard-focus/hover indication, so only touch alpha is zeroed.
@OptIn(ExperimentalMaterial3Api::class)
private val NoPressConfiguration = RippleConfiguration(
    rippleAlpha = RippleAlpha(pressedAlpha = 0f, draggedAlpha = 0f, focusedAlpha = .12f, hoveredAlpha = .08f)
)
private val NoPressIndication = ripple()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WithoutPressIndication(content: @Composable () -> Unit) {
    CompositionLocalProvider(
        LocalIndication provides NoPressIndication,
        LocalRippleConfiguration provides NoPressConfiguration,
        content = content
    )
}
