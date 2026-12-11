@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
package black.mouse.home.ui

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.SecureFlagPolicy
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import black.mouse.home.BuildConfig
import black.mouse.home.MainActivity
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.media.BackgroundAudioPowerState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.SearchEngines
import black.mouse.home.vault.SiteLogin
import kotlinx.coroutines.launch
import org.mozilla.geckoview.GeckoSession

/** Only actions for the current page. App destinations live in Home and Settings. */
@Composable internal fun MenuPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    var find by remember { mutableStateOf(false) }
    val hasPage = HomeUrls.origin(s.current?.url.orEmpty()) != null
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        if (hasPage) {
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant)
                .testTag("site_info").clickable { open(HomePanel.SITE) }.heightIn(min = 52.dp)
                .padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (c.currentStatus.secure) Icons.Outlined.Lock else Icons.Outlined.Info,
                    s.text("О странице", "Page information"), Modifier.size(20.dp))
                Text(HomeUrls.host(s.current!!.url), Modifier.weight(1f).padding(horizontal = 12.dp).testTag("menu_site_host"),
                    style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Icon(Icons.Outlined.ChevronRight, null, Modifier.size(22.dp))
            }
        }
        Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { c.back(); open(HomePanel.NONE) }, enabled = c.currentStatus.back, modifier = Modifier.testTag("menu_back")) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, s.text("Назад", "Back"), Modifier.size(24.dp))
            }
            IconButton(onClick = { c.forward(); open(HomePanel.NONE) }, enabled = c.currentStatus.forward, modifier = Modifier.testTag("home_forward")) {
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, s.text("Вперёд", "Forward"), Modifier.size(24.dp))
            }
            IconButton(onClick = { c.reload(); open(HomePanel.NONE) }, enabled = hasPage, modifier = Modifier.testTag("menu_reload")) {
                Icon(Icons.Outlined.Refresh, s.text("Обновить", "Reload"), Modifier.size(24.dp))
            }
            IconButton(onClick = { activity.shareCurrent(); open(HomePanel.NONE) }, enabled = hasPage, modifier = Modifier.testTag("menu_share")) {
                Icon(Icons.Outlined.Share, s.text("Поделиться страницей", "Share page"), Modifier.size(23.dp))
            }
        }
        if (hasPage) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
            if (!s.privateMode) {
                if (s.blockAds) SiteProtectionSwitch(activity, s.current!!.url, "page_filter")
                else MenuAction(Icons.Outlined.Shield, s.text("Включить защиту", "Enable protection"), "page_protection") {
                    open(HomePanel.PROTECTION)
                }
            }
            ToggleRow(s.text("Версия для компьютера", "Desktop version"), s.current?.desktopMode == true, "desktop_site") {
                c.desktopMode(it); open(HomePanel.NONE)
            }
            HorizontalDivider(Modifier.padding(vertical = 6.dp), color = MaterialTheme.colorScheme.outlineVariant)
            if (!s.privateMode) MenuAction(Icons.Outlined.BookmarkAdd, s.text("В избранное", "Add bookmark"), "add_bookmark") {
                s.current?.let { s.bookmark(it.url, it.title.ifBlank { HomeUrls.host(it.url) }) }; open(HomePanel.NONE)
            }
            MenuAction(Icons.Outlined.FindInPage, s.text("Найти на странице", "Find in page"), "find_page") { find = true }
        }
        if (s.current != null) MenuAction(Icons.Outlined.Close,
            s.text("Закрыть окно", "Close window"), "close_window") {
            s.current?.let { c.close(it.id) }; open(HomePanel.NONE)
        }
        if (s.privateMode) MenuAction(Icons.Outlined.LayersClear,
            s.text("Закрыть окна инкогнито", "Close incognito windows"), "close_private") {
            c.closePrivate(); open(HomePanel.NONE)
        }
    }
    if (find) FindPageDialog(activity) { find = false; open(HomePanel.NONE) }
}

/** One settings entry, with short rows and explicit nested destinations. */
@Composable internal fun SettingsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).testTag("settings_destinations")) {
        SettingsAction(Icons.Outlined.Palette, s.text("Оформление и язык", "Appearance and language"), "home_customize") { open(HomePanel.CUSTOMIZE) }
        SettingsAction(Icons.Outlined.Search, s.text("Поиск", "Search"), "search_engine") { open(HomePanel.SEARCH) }
        SettingsAction(Icons.Outlined.Shield, s.text("Защита сайтов", "Site protection"), "settings_protection") { open(HomePanel.PROTECTION) }
        SettingsAction(Icons.Outlined.Headphones, s.text("Музыка в фоне", "Background audio"), "settings_background_audio") { open(HomePanel.BACKGROUND_AUDIO) }
        HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
        SettingsAction(Icons.Outlined.CollectionsBookmark, s.text("Сохранённое", "Saved"), "settings_saved") { open(HomePanel.SAVED) }
        if (!s.privateMode) SettingsAction(Icons.Outlined.Tv, s.text("Пульт", "Remote"), "home_tv") { activity.openTv() }
        HorizontalDivider(Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outlineVariant)
        SettingsAction(Icons.Outlined.SystemUpdate, s.text("Обновление Mouse", "Mouse updates"), "settings_updates") { open(HomePanel.UPDATES) }
        Text("Mouse ${BuildConfig.VERSION_NAME}", Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable internal fun ProtectionPanel(activity: MainActivity, openReference: (String) -> Unit) {
    val s = activity.home
    val currentUrl = s.current?.url.orEmpty()
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        ToggleRow(s.text("Блокировать рекламу и трекеры", "Block ads and trackers"), s.blockAds,
            "filter_enabled", enabled = !s.privateMode) {
            s.blockAds = it; s.changed(); activity.controller.filter.setEnabled(it)
        }
        Text(s.text("Исключение для текущего сайта — в сведениях о странице.",
            "Change protection for the current site in page information."),
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (s.blockAds && activity.controller.filter.isSiteExcluded(currentUrl)) Text(
            s.text("Для ${HomeUrls.host(currentUrl)} защита выключена: сайт добавлен в исключения.",
                "Protection is off for ${HomeUrls.host(currentUrl)}: this site is excluded."),
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (s.privateMode) Text(s.text("Общие настройки защиты меняются в обычном окне.",
            "Change global protection settings in a normal window."), Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        ProtectionExplanation(activity, openReference)
    }
}

@Composable private fun ProtectionExplanation(activity: MainActivity, openReference: (String) -> Unit) {
    val s = activity.home
    var expanded by remember { mutableStateOf(false) }
    TextButton(onClick = { expanded = !expanded }, modifier = Modifier.fillMaxWidth()
        .testTag("filter_how_it_works").semantics {
            stateDescription = if (expanded) s.text("Развёрнуто", "Expanded") else s.text("Свёрнуто", "Collapsed")
        }) {
        Text(s.text("Как устроено", "How it works"), Modifier.weight(1f))
        Icon(if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
    }
    if (expanded) Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp)
        .testTag("filter_how_it_works_details")) {
        Text(s.text(
            "Mouse проверяет сетевые запросы на устройстве по поддерживаемым правилам EasyList и RU AdList. Совпавшие запросы отменяются. Это может затронуть рекламу и трекеры, в том числе на самом сайте.\n\n" +
                "На YouTube в Android применяется дополнительная обработка: Mouse удаляет распознанные рекламные записи из локально полученных данных плеера и ленты. Если рекламный Shorts уже показан и рядом есть следующий ролик, Mouse может прокрутить к нему. Поэтому полученные данные и то, что ты видишь на странице, могут изменяться.\n\n" +
                "Фильтрация выполняется в Mouse и не меняет исходные файлы на серверах сайтов. Эти фильтры не обходят DRM или платный доступ и не предоставляют подписку YouTube Premium.\n\n" +
                "Защиту можно выключить полностью или для отдельного сайта. Она не гарантирует удаление всей рекламы и может нарушить работу страницы. После изменения настройки при необходимости обнови страницу.\n\n" +
                "YouTube указывает, что блокировка рекламы нарушает его Условия использования, и может ограничивать воспроизведение при включённом блокировщике.\n\n" +
                "Списки фильтров распространяются с указанием авторов: EasyList — CC BY-SA 3.0, RU AdList — CC BY 3.0. Исходные уведомления и тексты лицензий включены в приложение.",
            "Mouse checks network requests on your device against supported rules from EasyList and RU AdList. Matching requests are cancelled. This can affect ads and trackers, including requests to the website itself.\n\n" +
                "On YouTube, Mouse for Android also removes recognized advertising entries from locally received player and feed data. If an advertising Short is already visible and a next video is available, Mouse may scroll to it. This can change the received data and what you see on the page.\n\n" +
                "Filtering takes place in Mouse and does not change the original files on websites' servers. These filters do not bypass DRM or paid access and do not provide a YouTube Premium subscription.\n\n" +
                "You can turn protection off completely or for an individual site. It does not guarantee removal of every ad and may affect how a page works. Reload the page after changing the setting if needed.\n\n" +
                "YouTube states that ad blocking violates its Terms of Service and may restrict playback while an ad blocker is enabled.\n\n" +
                "Filter lists are distributed with attribution: EasyList under CC BY-SA 3.0, and RU AdList under CC BY 3.0. Original notices and license texts are included in the app."),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        val references = listOf(
            s.text("Правила YouTube о блокировке рекламы", "YouTube's guidance on ad blocking") to "https://support.google.com/youtube/answer/14129599",
            s.text("Условия использования YouTube", "YouTube Terms of Service") to "https://www.youtube.com/static?template=terms",
            s.text("Лицензия EasyList — CC BY-SA 3.0", "EasyList license — CC BY-SA 3.0") to "https://creativecommons.org/licenses/by-sa/3.0/",
            s.text("Лицензия RU AdList — CC BY 3.0", "RU AdList license — CC BY 3.0") to "https://creativecommons.org/licenses/by/3.0/"
        )
        references.forEachIndexed { index, (label, url) ->
            TextButton(onClick = { openReference(url) }, modifier = Modifier.fillMaxWidth()
                .testTag("filter_reference_$index")) {
                Text(label, Modifier.weight(1f))
                Icon(Icons.Outlined.OpenInNew, s.text("Открыть в новом окне", "Open in a new window"), Modifier.size(18.dp))
            }
        }
    }
}

@Composable internal fun BackgroundAudioPanel(activity: MainActivity) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 8.dp)) {
        BackgroundAudioSettings(activity)
    }
}

@Composable internal fun SavedPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        if (!s.privateMode) {
            SettingsAction(Icons.Outlined.BookmarkBorder, s.text("Избранное", "Bookmarks"), "home_bookmarks") { open(HomePanel.BOOKMARKS) }
            SettingsAction(Icons.Outlined.History, s.text("История окон", "Window history"), "home_history") { open(HomePanel.HISTORY) }
        }
        SettingsAction(Icons.Outlined.Download, s.text("Загрузки", "Downloads"), "home_downloads") { open(HomePanel.DOWNLOADS) }
        if (s.privateMode) Text(s.text("Просмотренные страницы инкогнито не добавляются в историю.",
            "Incognito pages are not added to history."), Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable internal fun UpdatesPanel(activity: MainActivity) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 8.dp, vertical = 12.dp)) {
        UpdateSection(activity)
    }
}

@Composable private fun BackgroundAudioSettings(activity: MainActivity) {
    val s = activity.home
    var powerState by remember(activity) { mutableStateOf(BackgroundAudioPowerState.read(activity)) }
    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) powerState = BackgroundAudioPowerState.read(activity)
        }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer) }
    }
    val power = powerState
    Text(when {
        power == null -> s.text("Не удалось прочитать настройки батареи Android.", "Android battery settings could not be read.")
        power.optimizationExempt -> s.text("Mouse исключён из оптимизации батареи Android.", "Mouse is exempt from Android battery optimization.")
        else -> s.text("Для Mouse включена оптимизация батареи Android.", "Android battery optimization is enabled for Mouse.")
    }, Modifier.testTag("background_audio_power_status"), style = MaterialTheme.typography.bodySmall)
    if (power?.backgroundRestricted == true) Text(s.text("Android ограничивает работу Mouse в фоне.", "Android restricts Mouse's background activity."),
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
    if (power?.powerSave == true) Text(s.text("На телефоне включено энергосбережение.", "Battery Saver is enabled on this phone."),
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (power?.lowPowerStandby == true) Text(s.text("Включён режим экономии в ожидании: он может ограничивать сеть при выключенном экране.",
        "Low Power Standby is enabled and may restrict network access while the screen is off."),
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(12.dp))
    Text(s.text("Если музыка прерывается при блокировке, разреши Mouse работу в фоне без ограничений в настройках батареи телефона.",
        "If music stops when the screen locks, allow unrestricted background activity for Mouse in your phone's battery settings."),
        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Spacer(Modifier.height(12.dp))
    MenuAction(Icons.Outlined.BatteryChargingFull, s.text("Батарея и работа в фоне", "Battery and background activity"), "background_audio_settings") {
        activity.openBackgroundAudioSettings()
    }
    MenuAction(Icons.Outlined.Settings, s.text("Оптимизация батареи Android", "Android battery optimization"), "background_audio_optimization_settings") {
        activity.openBatteryOptimizationSettings()
    }
}

/** Provider selection is shared by the search icon and Settings. */
@Composable internal fun SearchEnginesPanel(activity: MainActivity, done: () -> Unit) {
    val s = activity.home
    Column(Modifier.fillMaxWidth().heightIn(max = 560.dp).verticalScroll(rememberScrollState()).testTag("home_search_engines")) {
        SearchEngines.choices(s.ru).forEach { (key, label) ->
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("search_provider_$key")
                .clickable { s.searchEngine = key; s.changed(); done() }.padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically) {
                SearchEngineIcon(key, null, Modifier.size(24.dp))
                Spacer(Modifier.width(12.dp)); Text(label, Modifier.weight(1f), fontSize = 15.sp)
                if (s.searchEngine == key) Icon(Icons.Outlined.CheckCircle,
                    s.text("Выбрано", "Selected"), Modifier.size(22.dp), tint = androidx.compose.ui.graphics.Color(0xFF25864B))
            }
        }
    }
}

@Composable internal fun AccountPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; val account by activity.account.state.collectAsStateWithLifecycle(); val scope = rememberCoroutineScope()
    var register by remember { mutableStateOf(false) }; var id by remember { mutableStateOf(account.accountId?.toString().orEmpty()) }; var name by remember { mutableStateOf("") }
    var password by remember { mutableStateOf(TextFieldValue()) }; var passwordVisible by remember { mutableStateOf(false) }; var error by remember { mutableStateOf("") }; var working by remember { mutableStateOf(false) }; var logout by remember { mutableStateOf(false) }
    var passwordFocused by remember { mutableStateOf(false) }
    var restorePasswordFocus by remember { mutableStateOf(false) }
    var passwordFieldGeneration by remember { mutableIntStateOf(0) }
    DisposableEffect(activity) {
        activity.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
                restorePasswordFocus = false
                if (passwordVisible) { passwordFieldGeneration++; password = password.copy(composition = null); passwordVisible = false }
            }
        }
        activity.lifecycle.addObserver(observer)
        onDispose { activity.lifecycle.removeObserver(observer); passwordFieldGeneration++; restorePasswordFocus = false; passwordVisible = false; password = TextFieldValue(); if (!s.privateMode) activity.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) }
    }
    LaunchedEffect(account.phase) { passwordFieldGeneration++; restorePasswordFocus = false; password = password.copy(composition = null); passwordVisible = false }
    if (s.privateMode) { Text(s.text("Mouse ID доступен в обычном окне", "Mouse ID is available in a normal window")); return }
    Column(Modifier.fillMaxWidth().heightIn(max = 540.dp).verticalScroll(rememberScrollState())) {
        if (!activity.startupLocked) AvatarProfileSection(activity) { open(HomePanel.AVATARS) }
        if (account.phase == "authenticated" && !activity.startupLocked) {
            Text(account.name, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 10.dp))
            Text("Mouse ID ${account.accountId}", color = MaterialTheme.colorScheme.onSurfaceVariant)
            account.recoveryCode?.let { code ->
                Spacer(Modifier.height(14.dp))
                Text(s.text("Код восстановления", "Recovery code"), fontWeight = FontWeight.SemiBold)
                Text(s.text("Сохрани его в безопасном месте. Он нужен, если забудешь пароль Mouse ID.", "Keep it somewhere safe. You will need it if you forget your Mouse ID password."), fontSize = 13.sp, modifier = Modifier.padding(vertical = 8.dp))
                Text(code, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(12.dp)).padding(15.dp), fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace)
                TextButton(onClick = { scope.launch { runCatching { activity.account.acknowledgeRecovery() }.onFailure { error = HomeAccountRepository.userMessage(it) } } }) { Text(s.text("Я сохранил код", "I saved the code")) }
            }
            MenuAction(Icons.Outlined.Sync, s.text("Синхронизация устройств", "Device sync"), "home_sync") { open(HomePanel.SYNC) }
            MenuAction(Icons.Outlined.Key, s.text("Пароли на этом устройстве", "Passwords on this device"), "home_passwords") { open(HomePanel.PASSWORDS) }
            TextButton(onClick = { logout = true }, enabled = !working, modifier = Modifier.testTag("account_logout")) { Text(s.text("Выйти из Mouse ID", "Sign out of Mouse ID")) }
        } else {
            Text(s.text("Один Mouse ID для твоего Дома на телефоне и компьютере.", "One Mouse ID for your Home on phone and computer."), Modifier.padding(vertical = 12.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (register) OutlinedTextField(name, { name = it.take(80) }, Modifier.fillMaxWidth().testTag("account_name"), singleLine = true, label = { Text(s.text("Имя", "Name")) })
            else OutlinedTextField(id, { id = it.filter(Char::isDigit).take(16) }, Modifier.fillMaxWidth().testTag("account_id"), singleLine = true, label = { Text("Mouse ID") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            Spacer(Modifier.height(10.dp))
            // Compose Foundation 1.12.1 retains its initial password semantics
            // when visualTransformation changes. Recreate this field's node only;
            // keep entered text and the cursor above the key. Replacing an input
            // session commits IME composition without changing those values.
            val fieldRevealed = passwordVisible
            val fieldGeneration = passwordFieldGeneration
            key(fieldGeneration, fieldRevealed) {
                val passwordFocusRequester = remember { FocusRequester() }
                LaunchedEffect(Unit) {
                    if (fieldGeneration != passwordFieldGeneration) return@LaunchedEffect
                    val restore = restorePasswordFocus
                    restorePasswordFocus = false
                    if (restore && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                        passwordFocusRequester.requestFocus()
                    }
                }
                OutlinedTextField(password, { value ->
                    // The disposed field can send a final onBlur callback. It
                    // must never restore input cleared by submit or a mode switch.
                    if (fieldGeneration == passwordFieldGeneration && fieldRevealed == passwordVisible) {
                        password = value.copy(text = value.text.take(128))
                    }
                }, Modifier.fillMaxWidth().testTag("account_password")
                        .focusRequester(passwordFocusRequester).onFocusChanged {
                            if (fieldGeneration == passwordFieldGeneration) passwordFocused = it.isFocused
                        },
                    singleLine = true, label = { Text(s.text("Пароль Mouse ID", "Mouse ID password")) },
                    visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    trailingIcon = {
                        IconButton(onClick = {
                            restorePasswordFocus = passwordFocused && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
                            passwordFieldGeneration++; password = password.copy(composition = null)
                            passwordVisible = !passwordVisible
                        }, enabled = !working && !account.busy,
                            modifier = Modifier.testTag("account_password_toggle").semantics { stateDescription = if (passwordVisible) s.text("Пароль показан", "Password visible") else s.text("Пароль скрыт", "Password hidden") }) {
                            Icon(if (passwordVisible) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                if (passwordVisible) s.text("Скрыть пароль", "Hide password") else s.text("Показать пароль", "Show password"))
                        }
                    })
            }
            if (register) Text(s.text("Личная фраза от 15 до 128 символов. Этот же пароль защищает сохранённые логины на устройстве.", "Use a personal phrase of 15–128 characters. The same password protects saved logins on this device."), Modifier.padding(top = 8.dp), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = {
                val chars = password.text.toCharArray(); passwordFieldGeneration++; restorePasswordFocus = false; passwordVisible = false; password = TextFieldValue(); error = ""; working = true
                val number = id.toLongOrNull(); val registering = register
                scope.launch { try { activity.authenticate(if (registering) null else number, if (registering) name else null, chars) }
                    catch (e: Exception) { error = HomeAccountRepository.userMessage(e) }
                    finally { chars.fill('\u0000'); working = false } }
            }, enabled = !working && !account.busy && password.text.isNotBlank() && (if (register) name.isNotBlank() else id.toLongOrNull()?.let { it > 0 } == true), modifier = Modifier.fillMaxWidth().padding(top = 16.dp).testTag("account_submit")) {
                if (working) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(if (register) s.text("Создать Mouse ID", "Create Mouse ID") else s.text("Войти", "Sign in"))
            }
            TextButton(onClick = { register = !register; error = ""; passwordFieldGeneration++; restorePasswordFocus = false; passwordVisible = false; password = TextFieldValue() }, enabled = !working) { Text(if (register) s.text("У меня уже есть Mouse ID", "I already have a Mouse ID") else s.text("Создать Mouse ID", "Create Mouse ID")) }
            if (!activity.startupLocked) MenuAction(Icons.Outlined.Key, s.text("Пароли на этом устройстве", "Passwords on this device"), "home_passwords") { open(HomePanel.PASSWORDS) }
        }
        val shownError = error.ifBlank { account.error }
        if (shownError.isNotBlank()) Text(shownError, Modifier.padding(vertical = 12.dp), color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    }
    if (logout) GlassAlertDialog(onDismissRequest = { logout = false }, title = { Text(s.text("Выйти из Mouse ID?", "Sign out of Mouse ID?")) }, text = { Text(s.text("На этом устройстве откроется новый гостевой Дом. Данные твоего Mouse ID останутся на устройстве и появятся после следующего входа.", "A new guest Home will open. Your Mouse ID data stays on this device and returns after you sign in again.")) }, confirmButton = { TextButton(onClick = { logout = false; working = true; scope.launch { try { activity.signOut(); open(HomePanel.NONE) } catch (e: Exception) { error = HomeAccountRepository.userMessage(e) } finally { working = false } } }) { Text(s.text("Выйти", "Sign out")) } }, dismissButton = { TextButton(onClick = { logout = false }) { Text(s.text("Отмена", "Cancel")) } })
}

@Composable internal fun PasswordsPanel(activity: MainActivity) {
    val s = activity.home; val vault = activity.vault ?: return; val state by vault.state.collectAsStateWithLifecycle(); val scope = rememberCoroutineScope()
    var rows by remember(vault) { mutableStateOf<List<SiteLogin>>(emptyList()) }; var refresh by remember { mutableStateOf(0) }
    var error by remember { mutableStateOf("") }; var busy by remember { mutableStateOf(false) }; var remove by remember { mutableStateOf<SiteLogin?>(null) }; var revealed by remember { mutableStateOf<SiteLogin?>(null) }
    LaunchedEffect(vault, state.unlocked, state.count, refresh) { rows = if (state.unlocked && !s.privateMode) runCatching { vault.list() }.getOrDefault(emptyList()) else emptyList(); if (!state.unlocked) revealed = null }
    DisposableEffect(Unit) { onDispose { revealed = null; rows = emptyList() } }
    if (s.privateMode) { Text(s.text("Пароли недоступны в инкогнито", "Saved passwords are unavailable in incognito")); return }
    Column(Modifier.fillMaxWidth().heightIn(max = 540.dp)) {
        Text(s.text("Сохраняются только на этом устройстве. Используй тот же пароль Mouse ID или системный отпечаток.", "Saved only on this device. Unlock with your Mouse ID password or device biometrics."), Modifier.padding(vertical = 12.dp), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (!state.unlocked) {
            Button(onClick = { busy = true; scope.launch { try { activity.unlockPasswords() } finally { busy = false } } }, enabled = !busy, modifier = Modifier.fillMaxWidth().testTag("vault_unlock")) { Icon(Icons.Outlined.LockOpen, null); Spacer(Modifier.width(8.dp)); Text(s.text("Открыть сохранённые пароли", "Unlock saved passwords")) }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(s.text("Сохранено: ${state.count}", "Saved: ${state.count}"), Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                TextButton(onClick = { vault.lock() }, Modifier.testTag("vault_lock")) { Text(s.text("Закрыть", "Lock")) }
            }
            if (!state.biometricEnabled && vault.biometricAvailable()) TextButton(onClick = { busy = true; scope.launch { try { vault.enableBiometrics(activity) } catch (_: Exception) { error = s.text("Не удалось включить отпечаток. Пароль Mouse ID продолжает работать.", "Could not enable biometrics. Your Mouse ID password still works.") } finally { busy = false } } }, enabled = !busy, modifier = Modifier.testTag("vault_biometric")) { Icon(Icons.Outlined.Fingerprint, null); Spacer(Modifier.width(8.dp)); Text(s.text("Разблокировать отпечатком", "Enable biometric unlock")) }
            if (rows.isEmpty()) Text(s.text("Войди на сайт. Дом предложит сохранить логин и пароль после твоего подтверждения.", "Sign in on a website. Home will ask whether to save your login and password."), Modifier.padding(vertical = 14.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            LazyColumn(Modifier.weight(1f, fill = false)) {
                items(rows, key = { it.id }) { row ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f).clickable { scope.launch { if (activity.unlockPasswords() && activity.vault === vault && !s.privateMode) revealed = runCatching { vault.readForOrigin(row.id, row.origin) }.getOrNull() } }) {
                            Text(HomeUrls.host(row.origin), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(row.username, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        IconButton(onClick = { remove = row }) { Icon(Icons.Outlined.DeleteOutline, s.text("Удалить пароль", "Delete password"), Modifier.size(20.dp)) }
                    }
                }
            }
        }
        if (error.isNotBlank()) Text(error, Modifier.padding(vertical = 10.dp), color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
    }
    revealed?.let { row -> GlassAlertDialog(onDismissRequest = { revealed = null }, properties = DialogProperties(securePolicy = SecureFlagPolicy.SecureOn), title = { Text(HomeUrls.host(row.origin)) }, text = { Column { Text(row.username); Spacer(Modifier.height(16.dp)); Text(row.password, fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace) } }, confirmButton = { TextButton(onClick = { revealed = null }) { Text(s.text("Закрыть", "Close")) } }) }
    remove?.let { row -> GlassAlertDialog(onDismissRequest = { remove = null }, title = { Text(s.text("Удалить сохранённый пароль?", "Delete saved password?")) }, text = { Text("${HomeUrls.host(row.origin)}\n${row.username}") }, confirmButton = { TextButton(onClick = { remove = null; scope.launch { try { vault.remove(row.id); refresh++ } catch (_: Exception) { error = s.text("Сначала разблокируй пароли", "Unlock passwords first") } } }) { Text(s.text("Удалить", "Delete")) } }, dismissButton = { TextButton(onClick = { remove = null }) { Text(s.text("Отмена", "Cancel")) } }) }
}

@Composable internal fun SyncPanel(activity: MainActivity) {
    val s = activity.home; val sync = activity.syncEngine; val scope = rememberCoroutineScope(); var apply by remember { mutableStateOf(false) }
    if (sync == null || s.privateMode) { Text(s.text("Войди в Mouse ID в обычном окне, чтобы синхронизировать Дом.", "Sign in to Mouse ID in a normal window to sync Home."), Modifier.padding(vertical = 16.dp)); return }
    val state by sync.state.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
        Text(s.text("Комнаты, окна, избранное и оформление доступны на твоих устройствах с тем же Mouse ID.", "Rooms, windows, bookmarks and appearance are shared across your devices with the same Mouse ID."), Modifier.padding(vertical = 12.dp))
        Text(s.text("Пароли, история и данные сайтов остаются на устройстве. Окна инкогнито не синхронизируются.", "Passwords, history and site data stay on this device. Incognito windows are not synced."), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        state.lastSyncedAt?.let { time -> Text(s.text("Последняя синхронизация: ", "Last synced: ") + java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT).format(java.util.Date(time)), Modifier.padding(top = 16.dp), fontSize = 12.sp) }
        if (state.error.isNotBlank()) Text(state.error, Modifier.padding(top = 12.dp), color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        Button(onClick = { scope.launch { activity.synchronize() } }, enabled = state.phase != "syncing", modifier = Modifier.fillMaxWidth().padding(top = 16.dp).testTag("sync_now")) { if (state.phase == "syncing") CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(s.text("Синхронизировать", "Sync now")) }
        if (state.pendingRemote) OutlinedButton(onClick = { apply = true }, Modifier.fillMaxWidth().testTag("sync_apply")) { Text(s.text("Применить изменения с устройств", "Apply device changes")) }
    }
    if (apply) GlassAlertDialog(onDismissRequest = { apply = false }, title = { Text(s.text("Применить изменения?", "Apply changes?")) }, text = { Text(s.text("Окна будут открыты заново. Сначала сохрани текст в незавершённых формах на сайтах.", "Your windows will reload. Save text in any unfinished website forms first.")) }, confirmButton = { TextButton(onClick = { apply = false; scope.launch { activity.synchronize(apply = true) } }) { Text(s.text("Применить", "Apply")) } }, dismissButton = { TextButton(onClick = { apply = false }) { Text(s.text("Отмена", "Cancel")) } })
}

@Composable internal fun DownloadsPanel(activity: MainActivity) {
    val s = activity.home
    LaunchedEffect(s.profileKey, s.privateMode) { activity.refreshFlashDownloads() }
    val visible = (activity.downloads + activity.flashDownloads).filter { it.profileKey == s.profileKey && it.privateMode == s.privateMode && (!it.privateMode || it.privateSessionId == activity.controller.privateSessionId) }
    if (visible.isEmpty()) Text(s.text("Здесь появятся загрузки и полученные файлы Флэш. Файлы сохраняются в выбранную тобой папку устройства.", "Downloads and files received with Flash appear here. Files are saved in the device folder you choose."), Modifier.padding(vertical = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    else LazyColumn(Modifier.fillMaxWidth().heightIn(max = 460.dp)) {
        items(visible) { item ->
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (item.complete) Icons.Outlined.CheckCircle else Icons.Outlined.Download, null); Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(item.name, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(item.error ?: if (item.complete) s.text("Сохранено на устройстве", "Saved on device") else "${item.written / 1024} KB", fontSize = 12.sp, color = if (item.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                    if (item.source == "Flash") Text("Flash", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (item.complete && item.uri != null) IconButton(modifier = if (item.source == "Flash") Modifier.testTag("flash_download_open_${item.flashTransferId}_${item.flashFileId}") else Modifier, onClick = {
                    if (item.source == "Flash") activity.openFlashDownload(item, folder = false)
                    else try { activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(item.uri, activity.contentResolver.getType(item.uri) ?: "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
                    catch (_: Exception) { activity.notify(s.text("Файл сохранён. Открой его через приложение «Файлы».", "File saved. Open it from your Files app.")) }
                }) { Icon(Icons.Outlined.OpenInNew, s.text("Открыть файл", "Open file")) }
                if (item.complete && item.source == "Flash") IconButton(modifier = Modifier.testTag("flash_download_folder_${item.flashTransferId}_${item.flashFileId}"), onClick = { activity.openFlashDownload(item, folder = true) }) {
                    Icon(Icons.Outlined.FolderOpen, s.text("Открыть папку", "Open folder"))
                }
            }
        }
    }
}

@Composable private fun SiteProtectionSwitch(activity: MainActivity, url: String, tag: String,
    onExcluded: (Boolean) -> Unit = {}) {
    val s = activity.home; val c = activity.controller
    var excluded by remember(s.profileKey, url) { mutableStateOf(c.filter.isSiteExcluded(url)) }
    var applying by remember(s.profileKey, url) { mutableStateOf(false) }
    ToggleRow(s.text("Блокировать рекламные трекеры", "Block ad trackers"),
        s.blockAds && !excluded, tag, enabled = s.blockAds && !applying) { enabled ->
        val profile = s.profileKey
        val window = s.activeWindowId
        val epoch = c.documentEpoch
        fun stillHere() = !activity.isFinishing && !activity.isDestroyed && !s.privateMode &&
            s.profileKey == profile && s.activeWindowId == window && s.current?.url == url && c.documentEpoch == epoch
        fun failed() {
            applying = false
            if (s.profileKey == profile) {
                excluded = c.filter.isSiteExcluded(url)
                onExcluded(excluded)
            }
            if (stillHere()) activity.notify(s.text("Не удалось изменить защиту сайта.", "Could not change site protection."))
        }
        if (stillHere()) {
            applying = true
            excluded = !enabled
            onExcluded(excluded)
            try {
                c.filter.setSiteExcluded(url, excluded).accept({
                    applying = false
                    if (stillHere() && !c.overviewVisible) c.reload()
                }, { failed() })
            } catch (_: IllegalStateException) { failed() }
              catch (_: IllegalArgumentException) { failed() }
        }
    }
}

@Composable internal fun SitePanel(activity: MainActivity, openProtection: () -> Unit, done: () -> Unit) {
    val s = activity.home; val c = activity.controller; val url = s.current?.url.orEmpty(); val origin = HomeUrls.origin(url)
    var excluded by remember(s.profileKey, url) { mutableStateOf(c.filter.isSiteExcluded(url)) }
    val globalEnabled = s.blockAds
    if (origin == null) { Text(s.text("Открой сайт через строку поиска и адреса снизу.", "Open a website using the address and search field below."), Modifier.padding(vertical = 16.dp)); return }
    Column(Modifier.fillMaxWidth()) {
        Text(origin, Modifier.padding(vertical = 10.dp), fontWeight = FontWeight.SemiBold)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(if (c.currentStatus.secure) Icons.Outlined.Lock else Icons.Outlined.Info, null, Modifier.size(19.dp)); Spacer(Modifier.width(8.dp))
            Text(if (c.currentStatus.secure) s.text("Защищённое соединение", "Secure connection") else s.text("Соединение не защищено", "Connection is not secure"), fontSize = 13.sp)
        }
        Spacer(Modifier.height(14.dp))
        if (!s.privateMode) SiteProtectionSwitch(activity, url, "site_filter") { excluded = it }
        else Text(s.text("Настройки защиты сайта можно менять в обычном окне.", "Site protection settings can be changed in a normal window."), fontSize = 13.sp)
        Text(when {
            !globalEnabled -> s.text("Общая защита выключена. Включи её в настройках защиты.",
                "Global protection is off. Turn it on in protection settings.")
            excluded -> s.text("На этом сайте защита выключена: сайт добавлен в исключения.",
                "Protection is off on this site: it is excluded.")
            else -> c.filter.status()
        }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        MenuAction(Icons.Outlined.Shield, s.text("Настройки защиты", "Protection settings"),
            "site_protection_settings", openProtection)
        if (!s.privateMode) MenuAction(Icons.Outlined.BookmarkAdd, s.text("В избранное", "Add bookmark"), "add_bookmark") { s.current?.let { s.bookmark(it.url, it.title.ifBlank { HomeUrls.host(it.url) }) }; done() }
    }
}

@Composable internal fun CustomizePanel(activity: MainActivity) {
    val s = activity.home
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 8.dp)) {
        SectionLabel(s.text("Тема", "Theme"))
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("light" to s.text("Светлая", "Light"), "dark" to s.text("Тёмная", "Dark"),
                "system" to s.text("Система", "System")).forEach { (key, label) ->
                FilterChip(selected = s.theme == key, onClick = { s.chooseTheme(key) },
                    label = { Text(label) }, modifier = Modifier.testTag("theme_$key"))
            }
        }
        SectionLabel(s.text("Фон Дома", "Home background"))
        listOf("dusk" to s.text("Сумерки", "Dusk"), "sea" to s.text("Море", "Sea"),
            "aurora" to s.text("Сияние", "Aurora"), "plain" to s.text("Цвет темы", "Theme color")).forEach { (key, label) ->
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp))
                .clickable { s.background = key; s.changed() }, verticalAlignment = Alignment.CenterVertically) {
                RadioButton(selected = s.background == key, onClick = { s.background = key; s.changed() },
                    colors = RadioButtonDefaults.colors(selectedColor = androidx.compose.ui.graphics.Color(0xFF25864B)))
                Text(label, style = MaterialTheme.typography.bodyMedium)
            }
        }
        SectionLabel(s.text("Язык", "Language"))
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = s.language == "ru", onClick = { s.chooseLanguage("ru") }, label = { Text("Русский") })
            FilterChip(selected = s.language == "en", onClick = { s.chooseLanguage("en") }, label = { Text("English") })
        }
    }
}

@Composable private fun FindPageDialog(activity: MainActivity, done: () -> Unit) {
    val s = activity.home; val session = activity.controller.activeSession; var query by remember { mutableStateOf("") }; var result by remember { mutableStateOf("") }
    fun find(backward: Boolean) { session?.finder?.find(query, if (backward) GeckoSession.FINDER_FIND_BACKWARDS else GeckoSession.FINDER_FIND_FORWARD)?.accept({ r -> result = when { r == null -> ""; r.found -> "${r.current}/${r.total}"; else -> s.text("Не найдено", "No matches") } }, { result = "" }) }
    DisposableEffect(session) { onDispose { session?.finder?.clear() } }
    GlassAlertDialog(onDismissRequest = done, title = { Text(s.text("Найти на странице", "Find in page")) }, text = { Column { OutlinedTextField(query, { query = it; if (it.isNotEmpty()) find(false) }, label = { Text(s.text("Текст", "Text")) }, singleLine = true); Text(result, Modifier.padding(top = 10.dp), fontSize = 13.sp) } },
        confirmButton = { TextButton(onClick = { find(false) }, enabled = query.isNotEmpty()) { Text(s.text("Далее", "Next")) } }, dismissButton = { Row { TextButton(onClick = { find(true) }, enabled = query.isNotEmpty()) { Text(s.text("Назад", "Previous")) }; TextButton(onClick = done) { Text(s.text("Готово", "Done")) } } })
}

@Composable private fun MenuAction(icon: ImageVector, label: String, tag: String, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().testTag(tag).clip(RoundedCornerShape(12.dp)).clickable(onClick = click)
        .heightIn(min = 52.dp).padding(horizontal = 12.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(14.dp)); Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
    }
}

@Composable private fun SettingsAction(icon: ImageVector, label: String, tag: String, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().testTag(tag).clip(RoundedCornerShape(12.dp)).clickable(onClick = click)
        .heightIn(min = 56.dp).padding(horizontal = 12.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(23.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(14.dp)); Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        Spacer(Modifier.width(8.dp)); Icon(Icons.Outlined.ChevronRight, null, Modifier.size(21.dp),
            tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable private fun ToggleRow(label: String, checked: Boolean, tag: String, enabled: Boolean = true, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f).padding(end = 12.dp), style = MaterialTheme.typography.bodyLarge)
        Switch(checked = checked, onCheckedChange = change, enabled = enabled, modifier = Modifier.testTag(tag),
            colors = SwitchDefaults.colors(checkedTrackColor = androidx.compose.ui.graphics.Color(0xFF25864B),
                checkedThumbColor = androidx.compose.ui.graphics.Color.White, checkedBorderColor = androidx.compose.ui.graphics.Color.Transparent))
    }
}

@Composable private fun SectionLabel(text: String) {
    Text(text, Modifier.padding(top = 16.dp, bottom = 8.dp), fontWeight = FontWeight.SemiBold,
        style = MaterialTheme.typography.titleSmall)
}
