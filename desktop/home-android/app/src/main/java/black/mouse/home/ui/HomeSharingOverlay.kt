package black.mouse.home.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import black.mouse.home.MainActivity
import black.mouse.home.flash.HomeShareProvider

/** Sits above Gecko, so neither the peer preview nor the stop affordance is captured. */
@Composable fun HomeSharingOverlay(activity: MainActivity, modifier: Modifier = Modifier) {
    val state = activity.home
    if (state.privateMode) return
    val sharing = HomeShareProvider.sharing && HomeShareProvider.activeProfile == state.profileKey
    val preview = HomeShareProvider.previewFor(state.profileKey)
    if (!sharing && preview == null) return
    Column(modifier, horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (sharing) Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surface.copy(alpha = .9f),
            border = androidx.compose.foundation.BorderStroke(.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = .4f))) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(state.text("Показ Дома", "Sharing Home"), Modifier.padding(start = 12.dp), fontSize = 12.sp)
                IconButton(onClick = { HomeShareProvider.stop(state.profileKey) }, modifier = Modifier.size(48.dp).testTag("home_share_stop")) {
                    Icon(Icons.Outlined.Stop, state.text("Остановить мой показ", "Stop sharing my Home"), Modifier.size(20.dp), tint = MaterialTheme.colorScheme.error)
                }
            }
        }
        if (preview != null) Surface(modifier = Modifier.width(112.dp).testTag("home_peer_preview").clickable { activity.openFlash() },
            shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.surface.copy(alpha = .9f),
            border = androidx.compose.foundation.BorderStroke(.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = .4f))) {
            Column {
                Image(preview.asImageBitmap(), state.text("Дом собеседника. Открыть Флэш", "Peer Home. Open Flash"),
                    Modifier.fillMaxWidth().heightIn(min = 48.dp, max = 168.dp).aspectRatio(preview.width.toFloat() / preview.height), contentScale = ContentScale.Fit)
                Text(state.text("Дом собеседника", "Peer Home"), Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                    maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 10.sp)
            }
        }
    }
}
