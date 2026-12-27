package black.mouse.home.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import black.mouse.home.MainActivity
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.InstalledWebApp

/** Installed web applications remain ordinary origins in the user's existing profile. */
@Composable fun AppsPanel(activity: MainActivity, close: () -> Unit) {
    val state = activity.home
    if (state.privateMode) return
    var query by remember(state.profileKey) { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var removing by remember { mutableStateOf<InstalledWebApp?>(null) }
    val canInstall = !state.privateMode && activity.controller.manifests.containsKey(state.activeWindowId)
    LazyColumn(Modifier.fillMaxWidth().testTag("home_apps_panel"), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Text("Mouse Store", style = MaterialTheme.typography.headlineSmall)
            if (state.webApps.isNotEmpty()) OutlinedTextField(query, { query = it.take(100) }, Modifier.fillMaxWidth(),
                singleLine = true, label = { Text(state.text("Поиск в приложениях", "Search apps")) })
            Text(state.text("Сайты, которые всегда под рукой", "Your everyday web apps"), style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(16.dp))
            if (canInstall) OutlinedButton({ close(); activity.installCurrentApp() }, Modifier.fillMaxWidth().testTag("apps_install_current")) {
                Icon(Icons.Outlined.Add, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                Text(state.text("Добавить текущий сайт", "Add the current site"))
            }
            OutlinedTextField(address, { address = it.take(2048) }, Modifier.fillMaxWidth().testTag("apps_address"),
                singleLine = true, label = { Text(state.text("Адрес веб-приложения", "Web app address")) }, shape = RoundedCornerShape(14.dp))
            TextButton({
                val target = HomeUrls.address(address, state.searchEngine)
                if (target != null && target.startsWith("https://")) {
                    activity.controller.open(target, newWindow = true, isPrivate = false); close()
                    activity.notify(state.text("Открой меню сайта и нажми «Добавить приложение»", "Open the page menu and choose Add web app"))
                }
            }, Modifier.fillMaxWidth().testTag("apps_open_address"), enabled = address.isNotBlank()) {
                Text(state.text("Открыть сайт для установки", "Open the website to install"))
            }
            Spacer(Modifier.height(12.dp))
        }
        if (state.webApps.isEmpty()) item {
            ListItem(headlineContent = { Text(state.text("Твои приложения появятся здесь", "Your apps will appear here")) },
                supportingContent = { Text(state.text("Добавь приложение из меню поддерживающего его сайта.", "Add an app from a supporting website's menu.")) },
                leadingContent = { Icon(Icons.Outlined.Apps, null) },
                colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent))
        }
        items(state.webApps.filter { it.name.contains(query.trim(), true) || HomeUrls.host(it.startUrl).contains(query.trim(), true) }, key = { it.id }) { app ->
            ListItem(headlineContent = { Text(app.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                supportingContent = { Text(HomeUrls.host(app.startUrl), maxLines = 1, color = MaterialTheme.colorScheme.onSurfaceVariant) },
                leadingContent = { IconButton({ activity.controller.open(app.startUrl, true, false); close() }, Modifier.testTag("app_open_${app.id}")) {
                    Icon(Icons.AutoMirrored.Outlined.OpenInNew, state.text("Открыть ${app.name}", "Open ${app.name}"))
                } },
                trailingContent = { IconButton({ removing = app }, Modifier.testTag("app_remove_${app.id}")) {
                    Icon(Icons.Outlined.DeleteOutline, state.text("Удалить ${app.name}", "Remove ${app.name}"))
                } }, colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent))
        }
    }
    removing?.let { app ->
        AlertDialog(onDismissRequest = { removing = null }, title = { Text(state.text("Убрать приложение?", "Remove this app?")) },
            text = { Text(app.name) },
            confirmButton = { TextButton({ state.removeWebApp(app.id); removing = null }) { Text(state.text("Убрать", "Remove")) } },
            dismissButton = { TextButton({ removing = null }) { Text(state.text("Отмена", "Cancel")) } })
    }
}
