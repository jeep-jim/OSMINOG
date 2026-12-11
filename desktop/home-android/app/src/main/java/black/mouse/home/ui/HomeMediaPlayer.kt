package black.mouse.home.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import black.mouse.home.MainActivity
import kotlin.math.PI
import kotlin.math.sin

/** Only a link to the live source. Transport remains with Android's MediaSession. */
@Composable internal fun HomeMediaShortcut(activity: MainActivity, tint: Color) {
    val state = activity.home
    val controller = activity.controller
    // Position callbacks do not redraw the bar. Never surface a private source
    // or a stale window across user/profile boundaries.
    val active by remember(controller, state, state.profileKey) {
        derivedStateOf {
            controller.media.nowPlaying?.takeIf { source ->
                source.privateMode == state.privateMode &&
                    state.windows.any { it.id == source.windowId && it.privateMode == source.privateMode }
            }?.let { it.sourceId to it.playing }
        }
    }
    val current = active
    if (current == null) {
        Spacer(Modifier.width(16.dp))
        return
    }
    val (sourceId, playing) = current
    val description = state.text("Вернуться к музыке", "Return to music")
    val status = if (playing) state.text("Играет", "Playing") else state.text("На паузе", "Paused")
    IconButton(onClick = {
        if (active?.first == sourceId && controller.overviewVisible) controller.openMediaSource(sourceId)
    }, modifier = Modifier.size(48.dp).clip(CircleShape)
        .testTag("home_media_source").semantics { contentDescription = description; stateDescription = status }) {
        // The indicator reflects playback, without a microphone or audio sampling.
        val phase = if (playing) rememberInfiniteTransition(label = "playing").animateFloat(
            initialValue = 0f, targetValue = (PI * 2).toFloat(),
            animationSpec = infiniteRepeatable(tween(1520, easing = LinearEasing)), label = "levels"
        ) else null
        val flag = remember { Path().apply {
            moveTo(8f, 4.4f); lineTo(15.5f, 2.5f); lineTo(15.5f, 6.6f)
            lineTo(10.7f, 7.8f); lineTo(10.7f, 16.9f); lineTo(8f, 16.9f); close()
        } }
        Canvas(Modifier.size(28.dp, 24.dp)) {
            scale(size.width / 28f, size.height / 24f, pivot = Offset.Zero) {
                drawPath(flag, tint)
                drawCircle(tint, 3.95f, Offset(6.75f, 16.9f))
                val t = phase?.value ?: 0f
                repeat(3) { index ->
                    val x = 17f + 4f * index
                    val height = if (phase == null) 2.5f else
                        6.8f + 3.5f * sin(t * (index + 2) + index * 1.7f) + 1.4f * sin(t + index)
                    drawLine(tint, Offset(x, 19f), Offset(x, 19f - height), 2.25f, StrokeCap.Round)
                }
            }
        }
    }
}
