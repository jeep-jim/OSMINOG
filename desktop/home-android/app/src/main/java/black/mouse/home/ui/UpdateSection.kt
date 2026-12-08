@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
package black.mouse.home.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.SystemUpdate
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import black.mouse.home.BuildConfig
import black.mouse.home.MainActivity
import black.mouse.home.update.HomeUpdater

@Composable internal fun UpdateSection(activity: MainActivity) {
    val s = activity.home
    val update by HomeUpdater.state(activity).collectAsStateWithLifecycle()
    val candidate = update.candidate
    val busy = update.phase in setOf("checking", "downloading", "verifying")
    val reveal = remember { BringIntoViewRequester() }
    LaunchedEffect(activity.openUpdatesRequested) {
        if (activity.openUpdatesRequested) {
            withFrameNanos { }
            reveal.bringIntoView()
            activity.consumeUpdatePanelRequest()
        }
    }
    Column(Modifier.fillMaxWidth().bringIntoViewRequester(reveal).testTag("update_section")) {
    Text(s.text("Обновление Mouse", "Mouse updates"), style = MaterialTheme.typography.titleSmall)
    Text(s.text("Установлена ${BuildConfig.VERSION_NAME}", "Installed ${BuildConfig.VERSION_NAME}"),
        Modifier.padding(top = 4.dp, bottom = 10.dp), style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    val message = when (update.phase) {
        "checking" -> s.text("Проверяю новые версии…", "Checking for updates…")
        "current" -> s.text("Установлена актуальная версия", "You have the latest version")
        "available" -> s.text("Доступна версия ${candidate?.versionName.orEmpty()}", "Version ${candidate?.versionName.orEmpty()} is available")
        "downloading" -> s.text("Скачивание: ${update.received / 1000000} / ${update.total / 1000000} МБ", "Downloading: ${update.received / 1000000} / ${update.total / 1000000} MB")
        "verifying" -> s.text("Проверяю файл обновления…", "Verifying the update…")
        "ready" -> if (update.installPermissionRequired)
            s.text("Разреши установку обновлений для Mouse в настройках Android, затем нажми «Установить».", "Allow updates from Mouse in Android settings, then tap Install.")
            else s.text("Версия ${candidate?.versionName.orEmpty()} готова к установке", "Version ${candidate?.versionName.orEmpty()} is ready to install")
        "cancelled" -> s.text("Скачивание отменено", "Download cancelled")
        "error" -> when (update.errorCode) {
            "wrong_signer", "wrong_package", "hash_mismatch", "archive_invalid", "version_mismatch", "feed_invalid", "host_not_allowed", "size_mismatch" ->
                s.text("Обновление не прошло проверку. Файл не будет установлен.", "The update failed verification. The file will not be installed.")
            "sdk_unsupported" -> s.text("Для этой версии Mouse нужен более новый Android.", "This Mouse version requires a newer Android version.")
            "no_space", "storage" -> s.text("Не удалось сохранить обновление. Проверь свободное место и повтори.", "The update could not be saved. Check free space and try again.")
            else -> s.text("Не удалось подготовить обновление. Проверь подключение и повтори.", "The update could not be prepared. Check your connection and try again.")
        }
        else -> ""
    }
    if (message.isNotEmpty()) Text(message, Modifier.fillMaxWidth().padding(bottom = 8.dp).testTag("update_status"),
        style = MaterialTheme.typography.bodySmall,
        color = if (update.phase == "error") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
    if (update.phase == "downloading" && update.total > 0) LinearProgressIndicator(
        progress = { (update.received.toDouble() / update.total).toFloat().coerceIn(0f, 1f) },
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp).testTag("update_progress"))
    else if (busy) LinearProgressIndicator(Modifier.fillMaxWidth().padding(bottom = 8.dp))
    if (candidate != null && update.phase == "available" && candidate.notes.isNotBlank()) Text(candidate.notes,
        Modifier.padding(bottom = 8.dp), style = MaterialTheme.typography.bodySmall, maxLines = 5,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    val ready = update.phase == "ready"
    val available = update.phase == "available"
    OutlinedButton(onClick = {
        when {
            ready -> { activity.home.persist(); HomeUpdater.install(activity) }
            available -> HomeUpdater.download(activity)
            else -> HomeUpdater.check(activity)
        }
    }, enabled = !busy, modifier = Modifier.fillMaxWidth().testTag(
        if (ready) "update_install" else if (available) "update_download" else "update_check")) {
        Icon(Icons.Outlined.SystemUpdate, null, Modifier.size(19.dp))
        Spacer(Modifier.width(8.dp))
        Text(when {
            ready -> s.text("Установить обновление", "Install update")
            available -> s.text("Скачать обновление", "Download update")
            else -> s.text("Проверить обновления", "Check for updates")
        })
    }
    if (update.phase == "downloading") TextButton(onClick = { HomeUpdater.cancel(activity) },
        modifier = Modifier.testTag("update_cancel")) { Text(s.text("Отменить скачивание", "Cancel download")) }
    Spacer(Modifier.height(8.dp))
    }
}
