package black.mouse.home.ui

import android.graphics.Rect
import android.os.SystemClock
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.SkipNext
import androidx.compose.material.icons.outlined.SkipPrevious
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.media.HomeMediaController
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.roundToInt

/** Controls the original live page. No artwork fetch, player, or refresh timer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun HomeMediaPlayer(
    activity: MainActivity,
    media: HomeMediaController.NowPlaying,
    overview: Boolean,
    glassFrame: GlassFrame? = null,
    onBoundsChanged: (Rect) -> Unit = {}
) {
    val state = activity.home
    val controller = activity.controller
    val sourceId = media.sourceId
    // Pause also cancels a bounded focus resume or natural handoff.
    val pauseAction = media.playing || media.interrupted || media.transitioning
    val toggleEnabled = media.interrupted || media.transitioning || (if (media.playing) media.canPause else media.canPlay)
    val ink = (if (!overview) glassFrame?.foreground else null) ?: MaterialTheme.colorScheme.onSurface
    val source = if (media.privateMode) state.text("Инкогнито", "Incognito")
        else listOf(media.sourceHost, media.sourceTitle).filter { it.isNotBlank() }
            .distinct().joinToString(" · ").ifBlank { "Mouse" }
    val title = if (media.privateMode) state.text("Воспроизведение инкогнито", "Private playback")
        else media.title.ifBlank { media.sourceTitle }.ifBlank { source }
    val seekDuration = media.durationMs?.takeIf { media.canSeek && it > 0L }
    val playbackState = when {
        media.playing -> state.text("Воспроизводится", "Playing")
        media.transitioning -> state.text("Следующий трек…", "Next track…")
        media.interrupted -> state.text("Прервано", "Interrupted")
        else -> state.text("На паузе", "Paused")
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        // Use the same horizontal reference as the floating search controls.
        val radius = (maxWidth * (40f / 1080f)).coerceIn(12.dp, 20.dp)
        Column(Modifier.fillMaxWidth()
            .padding(start = maxWidth * (53f / 1080f), end = maxWidth * (51f / 1080f), bottom = 4.dp)
            .heightIn(min = 64.dp).clip(RoundedCornerShape(radius))
            .then(if (overview) Modifier.homeMaterialGlass(radius)
                else Modifier.glassBackdrop(glassFrame, Color.White.copy(alpha = .10f), radius))
            .testTag("home_media_player").semantics { stateDescription = playbackState }
            .onGloballyPositioned { coordinates ->
                val bounds = coordinates.boundsInWindow()
                onBoundsChanged(Rect(bounds.left.roundToInt(), bounds.top.roundToInt(),
                    bounds.right.roundToInt(), bounds.bottom.roundToInt()))
            }.padding(horizontal = 4.dp, vertical = 6.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).heightIn(min = 48.dp)
                    .testTag("home_media_source")
                    .clickable(role = Role.Button, onClickLabel = state.text("Открыть источник", "Open source")) {
                        controller.openMediaSource(sourceId)
                    }.padding(start = 8.dp, end = 4.dp),
                    verticalArrangement = Arrangement.Center) {
                    Text(title, Modifier.testTag("home_media_title"), color = ink,
                        fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(source, Modifier.testTag("home_media_source_identity"), color = ink,
                        fontSize = 12.sp, lineHeight = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (media.canPrevious) MediaPlayerAction(Icons.Outlined.SkipPrevious,
                    state.text("Предыдущий трек", "Previous track"), "home_media_previous", ink) {
                    controller.media.previousTrack(sourceId)
                }
                MediaPlayerAction(if (pauseAction) Icons.Outlined.Pause else Icons.Outlined.PlayArrow,
                    if (pauseAction) state.text("Пауза", "Pause") else state.text("Воспроизвести", "Play"),
                    "home_media_toggle", ink, enabled = toggleEnabled,
                    prominent = true) { controller.media.togglePlayback(sourceId) }
                if (media.canNext) MediaPlayerAction(Icons.Outlined.SkipNext,
                    state.text("Следующий трек", "Next track"), "home_media_next", ink) {
                    controller.media.nextTrack(sourceId)
                }
                MediaPlayerAction(Icons.Outlined.Stop, state.text("Остановить воспроизведение", "Stop playback"),
                    "home_media_stop", ink) { controller.media.stopPlayback(sourceId) }
            }
            seekDuration?.let { duration ->
                var proposed by remember(sourceId, duration) { mutableStateOf<Float?>(null) }
                val interaction = remember(sourceId, duration) { MutableInteractionSource() }
                var displayTimeMs by remember(sourceId) { mutableLongStateOf(SystemClock.elapsedRealtime()) }
                LaunchedEffect(activity, sourceId, media.playing) {
                    if (!media.playing) return@LaunchedEffect
                    activity.repeatOnLifecycle(Lifecycle.State.STARTED) {
                        while (isActive) {
                            displayTimeMs = SystemClock.elapsedRealtime()
                            delay(1_000L)
                        }
                    }
                }
                // Gecko reports position changes, not a continuous UI clock.
                // Project the visible value only; reports remain playback truth.
                val reportedPosition = mediaDisplayPosition(media.positionMs, duration,
                    media.positionUpdatedAtMs, displayTimeMs, media.playbackRate, media.playing)
                val position = (proposed ?: reportedPosition.toFloat()).coerceIn(0f, duration.toFloat())
                val sliderColors = SliderDefaults.colors(thumbColor = ink, activeTrackColor = ink,
                    inactiveTrackColor = ink.copy(alpha = .24f))
                // A drag previews its position locally; only release/keyboard or
                // accessibility commit sends one seek to this exact live source.
                Slider(value = position, onValueChange = { if (it.isFinite()) proposed = it },
                    onValueChangeFinished = {
                        proposed?.let { controller.media.seekTo(sourceId, it.toLong().coerceIn(0L, duration)) }
                        proposed = null
                    }, valueRange = 0f..duration.toFloat(),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 8.dp)
                        .testTag("home_media_seek").semantics {
                            contentDescription = state.text("Позиция воспроизведения", "Playback position")
                            stateDescription = "${mediaTime(position.toLong())} / ${mediaTime(duration)}"
                        },
                    colors = sliderColors, interactionSource = interaction,
                    thumb = {
                        Box(Modifier.size(width = 12.dp, height = 48.dp), contentAlignment = Alignment.Center) {
                            SliderDefaults.Thumb(interactionSource = interaction, colors = sliderColors,
                                thumbSize = DpSize(12.dp, 12.dp))
                        }
                    },
                    track = { slider ->
                        SliderDefaults.Track(sliderState = slider, modifier = Modifier.height(4.dp),
                            colors = sliderColors, drawStopIndicator = null, thumbTrackGapSize = 0.dp)
                    })
            }
        }
    }
}

private fun mediaTime(milliseconds: Long): String {
    val seconds = milliseconds.coerceAtLeast(0L) / 1000L
    return "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
}

@Composable private fun MediaPlayerAction(
    icon: ImageVector, label: String, tag: String, ink: Color,
    enabled: Boolean = true, prominent: Boolean = false, action: () -> Unit
) {
    // Shared Mouse theme removes touch ripple while retaining keyboard focus.
    IconButton(onClick = action, modifier = Modifier.size(48.dp).testTag(tag), enabled = enabled,
        colors = IconButtonDefaults.iconButtonColors(contentColor = ink, disabledContentColor = ink.copy(alpha = .38f))) {
        Icon(icon, label, Modifier.size(if (prominent) 28.dp else 22.dp))
    }
}
