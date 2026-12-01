@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.ui.ExperimentalComposeUiApi::class)
package black.mouse.home.ui

import android.view.View
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.R
import black.mouse.home.engine.HomeGeckoView
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import black.mouse.home.model.SavedSite
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class HomePanel { NONE, MENU, ROOMS, WINDOWS, SETTINGS, BOOKMARKS, HISTORY, ACCOUNT, PASSWORDS, SYNC, DOWNLOADS, SITE, CUSTOMIZE }

@Composable fun HomeScreen(activity: MainActivity) {
    val state = activity.home; val controller = activity.controller
    var panel by remember { mutableStateOf(HomePanel.NONE) }
    val scope = rememberCoroutineScope()
    val current = state.current
    val account by activity.account.state.collectAsStateWithLifecycle()
    val focus = LocalFocusManager.current
    LaunchedEffect(state.privateMode) { activity.privacyChanged() }
    val configuration = LocalConfiguration.current
    LaunchedEffect(state.theme, configuration.uiMode) { controller.applyTheme(); activity.applyAppearance() }
    LaunchedEffect(state.blockAds, state.profileKey) { controller.filter.setEnabled(state.blockAds) }
    LaunchedEffect(state.revision, account.phase, state.privateMode, activity.accountReady, activity.startupLocked) {
        if (activity.accountReady && !activity.startupLocked && account.phase == "authenticated" && !state.privateMode) {
            delay(2000)
            activity.synchronize(announce = false)
        }
    }
    BackHandler(panel != HomePanel.NONE || (activity.accountReady && !activity.startupLocked && (controller.fullScreen || controller.currentStatus.back || state.privateMode))) {
        when {
            panel != HomePanel.NONE -> panel = HomePanel.NONE
            controller.fullScreen || controller.currentStatus.back -> controller.back()
            state.privateMode -> controller.closePrivate()
        }
    }
    MouseHomeTheme(state.theme) {
        Surface(Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }, color = MaterialTheme.colorScheme.background) {
            if (!activity.accountReady) {
                Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else if (activity.startupLocked) {
                LockedRestoration(activity,
                    retry = { scope.launch { activity.restoreHome(retry = true) } },
                    signIn = { panel = HomePanel.ACCOUNT },
                    guest = { scope.launch { try { activity.signOut() } catch (e: Exception) { activity.notify(black.mouse.home.identity.HomeAccountRepository.userMessage(e)) } } })
            } else Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
                if (!controller.fullScreen) {
                    AddressBar(activity) { panel = HomePanel.SITE }
                    if (state.privateMode) {
                        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.secondaryContainer).padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(16.dp)); Spacer(Modifier.width(8.dp))
                            Text(state.text("Инкогнито", "Incognito"), Modifier.testTag("home_incognito_label").weight(1f), fontSize = 12.sp)
                            Text(state.text("Закрыть", "Close"), Modifier.testTag("close_private_inline").clickable { controller.closePrivate() }.padding(6.dp), fontSize = 12.sp)
                        }
                    }
                    if (controller.currentStatus.loading) LinearProgressIndicator(progress = { controller.currentStatus.progress / 100f }, Modifier.fillMaxWidth().height(2.dp))
                    (state.storageError ?: state.recoveryNotice)?.let { warning ->
                        Text(warning, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer).padding(10.dp), color = MaterialTheme.colorScheme.onErrorContainer, fontSize = 12.sp)
                    }
                }
                Box(Modifier.weight(1f).fillMaxWidth().testTag("home_content")) {
                    val error = controller.currentStatus.error
                    when {
                        controller.startupError != null -> MessagePage(controller.startupError!!, state.text("Повторить", "Retry")) { controller.start() }
                        current == null || current.url == HomeUrls.START -> StartPage(activity, { panel = HomePanel.CUSTOMIZE })
                        error != null -> MessagePage(error, state.text("Повторить", "Retry")) { controller.retry() }
                        !controller.ready -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                        else -> {
                            val session = controller.activeSession
                            AndroidView(factory = { context -> HomeGeckoView(context).apply { importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS } },
                                modifier = Modifier.fillMaxSize(),
                                // setSession only attaches the view. A window.open session is
                                // opened by Gecko after onNewSession returns; do not miss that frame.
                                update = { view -> if (view.session !== session) { view.releaseSession(); if (session != null) view.setSession(session) } },
                                onReset = null, onRelease = { view -> view.releaseSession() })
                        }
                    }
                }
                if (!controller.fullScreen) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .6f))
                    BottomDock(activity) { target -> focus.clearFocus(); panel = target }
                }
            }
            if (activity.accountReady && panel != HomePanel.NONE && (!activity.startupLocked || panel == HomePanel.ACCOUNT)) {
                val chosen = panel
                ModalBottomSheet(onDismissRequest = { panel = HomePanel.NONE },
                    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                    shape = if (chosen == HomePanel.ROOMS) BurrowSheetShape else RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                    containerColor = MaterialTheme.colorScheme.surface,
                    dragHandle = { Box(Modifier.padding(top = 12.dp, bottom = 8.dp).size(32.dp, 3.dp).background(MaterialTheme.colorScheme.outline, RoundedCornerShape(3.dp))) }) {
                    val sheetView = LocalView.current
                    val lightSystemBars = MaterialTheme.colorScheme.surface.luminance() > .5f
                    SideEffect {
                        // Material3 keeps this dialog window across in-place theme changes.
                        val sheetWindow = generateSequence(sheetView) { it.parent as? View }
                            .filterIsInstance<DialogWindowProvider>().firstOrNull()?.window
                        if (sheetWindow != null) WindowCompat.getInsetsController(sheetWindow, sheetWindow.decorView).apply {
                            isAppearanceLightStatusBars = lightSystemBars
                            isAppearanceLightNavigationBars = lightSystemBars
                        }
                    }
                    Column(Modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }.heightIn(max = LocalConfiguration.current.screenHeightDp.dp * .84f).padding(horizontal = if (chosen == HomePanel.ROOMS) 28.dp else 20.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(panelTitle(chosen, state), Modifier.weight(1f), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                            IconButton(onClick = { panel = HomePanel.NONE }, Modifier.testTag("panel_close")) { Icon(Icons.Outlined.Close, state.text("Закрыть", "Close")) }
                        }
                        when (chosen) {
                            HomePanel.ROOMS -> RoomsPanel(activity) { panel = it }
                            HomePanel.WINDOWS -> WindowsPanel(activity) { panel = it }
                            HomePanel.MENU -> MenuPanel(activity) { panel = it }
                            HomePanel.SETTINGS -> SettingsPanel(activity) { panel = it }
                            HomePanel.BOOKMARKS -> SitesPanel(activity, state.bookmarks.toList(), true) { panel = HomePanel.NONE }
                            HomePanel.HISTORY -> SitesPanel(activity, state.history.toList(), false) { panel = HomePanel.NONE }
                            HomePanel.ACCOUNT -> AccountPanel(activity) { panel = it }
                            HomePanel.PASSWORDS -> PasswordsPanel(activity)
                            HomePanel.SYNC -> SyncPanel(activity)
                            HomePanel.DOWNLOADS -> DownloadsPanel(activity)
                            HomePanel.SITE -> SitePanel(activity) { panel = HomePanel.NONE }
                            HomePanel.CUSTOMIZE -> CustomizePanel(activity)
                            else -> Unit
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
}

@Composable private fun LockedRestoration(activity: MainActivity, retry: () -> Unit, signIn: () -> Unit, guest: () -> Unit) {
    val state = activity.home
    var confirmGuest by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(28.dp).verticalScroll(rememberScrollState()).testTag("home_locked_restore"),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(Icons.Outlined.Lock, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(20.dp))
        Text(state.text("Войди в свой Дом", "Sign in to your Home"), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(12.dp))
        Text(activity.restorationError ?: state.text("Подтверди вход в Mouse ID.", "Confirm your Mouse ID sign-in."), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(12.dp))
        Text(state.text("Комнаты, окна и пароли остаются на этом устройстве. Они откроются после подтверждения входа.", "Your rooms, windows and passwords remain on this device. They open after your sign-in is verified."), fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(24.dp))
        Button(signIn, Modifier.fillMaxWidth().testTag("restore_sign_in")) { Text(state.text("Войти в Mouse ID", "Sign in to Mouse ID")) }
        OutlinedButton(retry, Modifier.fillMaxWidth().testTag("restore_retry")) { Text(state.text("Повторить подключение", "Retry connection")) }
        TextButton({ confirmGuest = true }, Modifier.testTag("restore_guest")) { Text(state.text("Открыть гостевой Дом", "Open a guest Home")) }
    }
    if (confirmGuest) AlertDialog(onDismissRequest = { confirmGuest = false },
        title = { Text(state.text("Открыть гостевой Дом?", "Open a guest Home?")) },
        text = { Text(state.text("На устройстве откроется новый гостевой Дом. Данные Mouse ID сохранятся и будут доступны после входа в этот аккаунт.", "A new guest Home will open on this device. Mouse ID data is preserved and becomes available after signing in to that account.")) },
        confirmButton = { TextButton({ confirmGuest = false; guest() }, Modifier.testTag("restore_guest_confirm")) { Text(state.text("Открыть", "Open")) } },
        dismissButton = { TextButton({ confirmGuest = false }) { Text(state.text("Отмена", "Cancel")) } })
}

@Composable private fun AddressBar(activity: MainActivity, site: () -> Unit) {
    val state = activity.home; val page = state.current; val controller = activity.controller
    var value by remember { mutableStateOf("") }; var focused by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    LaunchedEffect(page?.id, page?.url, focused) { if (!focused) value = page?.url?.takeUnless { it == HomeUrls.START }.orEmpty() }
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(value, { value = it }, Modifier.weight(1f).testTag("home_address").onFocusChanged { focused = it.isFocused },
            singleLine = true, shape = RoundedCornerShape(18.dp),
            textStyle = LocalTextStyle.current.copy(fontSize = 14.sp),
            placeholder = { Text(state.text("Поиск или адрес сайта", "Search or enter address"), fontSize = 14.sp) },
            leadingIcon = { IconButton(onClick = site, Modifier.testTag("home_site")) {
                Icon(if (page?.url == HomeUrls.START) Icons.Outlined.Search else if (controller.currentStatus.secure) Icons.Outlined.Lock else Icons.Outlined.Info,
                    state.text("Сведения о странице", "Page information"), Modifier.size(20.dp))
            } },
            trailingIcon = { IconButton(onClick = { if (focused) { controller.open(value); focus.clearFocus() } else if (controller.currentStatus.loading) controller.stop() else controller.reload() }, Modifier.testTag("home_reload")) {
                Icon(if (focused) Icons.AutoMirrored.Outlined.ArrowForward else if (controller.currentStatus.loading) Icons.Outlined.Close else Icons.Outlined.Refresh,
                    if (focused) state.text("Открыть", "Open") else state.text("Обновить", "Reload"), Modifier.size(21.dp))
            } },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
            keyboardActions = KeyboardActions(onGo = { controller.open(value); focus.clearFocus() }),
            colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                focusedContainerColor = MaterialTheme.colorScheme.surface, unfocusedBorderColor = MaterialTheme.colorScheme.outline.copy(alpha = .5f)))
    }
}

@Composable private fun BottomDock(activity: MainActivity, open: (HomePanel) -> Unit) {
    val state = activity.home; val controller = activity.controller
    Row(Modifier.fillMaxWidth().height(56.dp).background(MaterialTheme.colorScheme.surface), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { controller.back() }, Modifier.weight(1f).testTag("home_back"), enabled = controller.currentStatus.back) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, state.text("Назад", "Back")) }
        IconButton(onClick = { controller.forward() }, Modifier.weight(1f).testTag("home_forward"), enabled = controller.currentStatus.forward) { Icon(Icons.AutoMirrored.Outlined.ArrowForward, state.text("Вперёд", "Forward")) }
        Box(Modifier.weight(1f).fillMaxHeight().testTag("home_burrow").semantics { contentDescription = state.text("Норка — комнаты", "Burrow — rooms") }.clickable { open(HomePanel.ROOMS) }, contentAlignment = Alignment.BottomCenter) {
            BurrowIcon(Modifier.padding(bottom = 0.dp))
        }
        IconButton(onClick = { open(HomePanel.WINDOWS) }, Modifier.weight(1f).testTag("home_windows")) {
            Box(Modifier.size(25.dp).border(1.6.dp, MaterialTheme.colorScheme.onSurface, RoundedCornerShape(6.dp)), contentAlignment = Alignment.Center) {
                Text(state.windows.count { it.privateMode == state.privateMode }.toString(), fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { contentDescription = state.text("Окна", "Windows") })
            }
        }
        IconButton(onClick = { open(HomePanel.MENU) }, Modifier.weight(1f).testTag("home_menu")) { Icon(Icons.Outlined.MoreHoriz, state.text("Меню", "Menu")) }
    }
}

@Composable private fun StartPage(activity: MainActivity, customize: () -> Unit) {
    val state = activity.home
    val brush = when (state.background) {
        "sea" -> Brush.linearGradient(listOf(Color(0xFFB7CFD9), Color(0xFF3D778A), Color(0xFF172C48)))
        "aurora" -> Brush.linearGradient(listOf(Color(0xFF93B6AB), Color(0xFF304D5F), Color(0xFF4D426E)))
        "plain" -> Brush.linearGradient(listOf(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.background))
        else -> Brush.linearGradient(listOf(Color(0xFFEFB6A1), Color(0xFFA3798B), Color(0xFF556985), Color(0xFF152D4B)))
    }
    val ink = if (state.background == "plain" || state.privateMode) MaterialTheme.colorScheme.onBackground else Color.White
    Column(Modifier.fillMaxSize().then(if (state.privateMode) Modifier.background(MaterialTheme.colorScheme.background) else Modifier.background(brush)).verticalScroll(rememberScrollState()).padding(22.dp)) {
        Spacer(Modifier.height(20.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (state.privateMode) Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(30.dp), tint = ink)
            else Image(painterResource(R.drawable.mouse_original), "Mouse", Modifier.size(26.dp, 35.dp), colorFilter = ColorFilter.tint(if (state.background == "plain") MaterialTheme.colorScheme.onBackground else Color.White))
            Spacer(Modifier.width(12.dp))
            Column {
                Text(if (state.privateMode) state.text("Инкогнито", "Incognito") else state.text("Новое окно", "New window"), color = ink, fontSize = 25.sp, fontWeight = FontWeight.SemiBold)
                Text(if (state.privateMode) state.text("Отдельная приватная сессия", "A separate private session") else "Mouse Home", color = ink.copy(alpha = .75f), fontSize = 13.sp)
            }
        }
        Spacer(Modifier.height(28.dp))
        if (state.privateMode) {
            Text(state.text("Посещения и данные сайтов этой сессии не сохраняются в обычный профиль. Закрой все окна инкогнито, чтобы очистить сессию.", "Visits and site data from this session stay out of your normal profile. Close all incognito windows to clear this session."), color = ink, fontSize = 15.sp, lineHeight = 23.sp)
            Spacer(Modifier.height(14.dp))
            Text(state.text("Скачанные тобой файлы остаются на устройстве. Сайты и сеть по-прежнему могут видеть твою активность.", "Files you download remain on the device. Websites and your network may still see your activity."), color = ink.copy(alpha = .7f), fontSize = 13.sp, lineHeight = 21.sp)
        } else {
            Text(state.text("Избранное", "Favorites"), color = ink, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(16.dp))
            val favorites = state.bookmarks.take(12)
            if (favorites.isEmpty()) {
                Text(state.text("Открой любимый сайт и нажми «В избранное» в меню. Здесь появится быстрый вход.", "Open a favorite site and choose “Add bookmark” in the menu. It will appear here."), color = ink.copy(alpha = .85f), lineHeight = 22.sp)
            } else {
                favorites.chunked(4).forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        row.forEach { favorite -> FavoriteTile(favorite, ink, Modifier.weight(1f)) { activity.controller.open(favorite.url) } }
                        repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                    }; Spacer(Modifier.height(18.dp))
                }
            }
            if (state.showRecent && state.history.isNotEmpty()) {
                Spacer(Modifier.height(28.dp)); Text(state.text("Недавно посещённые", "Recently visited"), color = ink, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(12.dp))
                state.history.take(4).forEach { recent ->
                    Row(Modifier.fillMaxWidth().padding(bottom = 9.dp).clip(RoundedCornerShape(12.dp)).background(Color.White.copy(alpha = .12f)).clickable { activity.controller.open(recent.url) }.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Public, null, tint = ink, modifier = Modifier.size(21.dp)); Spacer(Modifier.width(11.dp))
                        Column(Modifier.weight(1f)) { Text(recent.title, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 14.sp); Text(HomeUrls.host(recent.url), color = ink.copy(alpha = .7f), fontSize = 11.sp, maxLines = 1) }
                    }
                }
            }
            Spacer(Modifier.height(30.dp))
            TextButton(onClick = customize, Modifier.align(Alignment.End)) { Icon(Icons.Outlined.Tune, null, tint = ink, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(6.dp)); Text(state.text("Настроить страницу", "Customize page"), color = ink, fontSize = 12.sp) }
        }
    }
}

@Composable private fun FavoriteTile(site: SavedSite, ink: Color, modifier: Modifier, open: () -> Unit) {
    Column(modifier.clickable(onClick = open), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(54.dp).clip(RoundedCornerShape(15.dp)).background(Color.White.copy(alpha = .88f)), contentAlignment = Alignment.Center) {
            Text(HomeUrls.host(site.url).removePrefix("www.").take(1).uppercase(), color = Color(0xFF34475B), fontSize = 25.sp, fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(7.dp)); Text(site.title.ifBlank { HomeUrls.host(site.url) }, color = ink, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable private fun MessagePage(message: String, action: String, onClick: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Outlined.Info, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(16.dp)); Text(message, lineHeight = 24.sp); Spacer(Modifier.height(20.dp)); Button(onClick) { Text(action) }
    }
}

private fun panelTitle(panel: HomePanel, s: HomeState): String = when (panel) {
    HomePanel.ROOMS -> s.text("Мои комнаты", "My rooms")
    HomePanel.WINDOWS -> s.text("Окна", "Windows")
    HomePanel.SETTINGS -> s.text("Настройки", "Settings")
    HomePanel.BOOKMARKS -> s.text("Избранное", "Bookmarks")
    HomePanel.HISTORY -> s.text("История", "History")
    HomePanel.ACCOUNT -> "Mouse ID"
    HomePanel.PASSWORDS -> s.text("Пароли и логины", "Passwords and logins")
    HomePanel.SYNC -> s.text("Синхронизация", "Sync")
    HomePanel.DOWNLOADS -> s.text("Загрузки", "Downloads")
    HomePanel.SITE -> s.text("Эта страница", "This page")
    HomePanel.CUSTOMIZE -> s.text("Новое окно", "New window")
    else -> s.text("Меню", "Menu")
}

@Composable internal fun RoomsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    var naming by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 440.dp)) {
        items(s.rooms, key = { it.id }) { room ->
            val selected = room.id == s.activeRoomId && !s.privateMode
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).clip(RoundedCornerShape(15.dp)).background(if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                .testTag("room_${room.id}").clickable { activity.controller.selectRoom(room.id); open(HomePanel.WINDOWS) }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.GridView, null, Modifier.size(23.dp)); Spacer(Modifier.width(13.dp))
                Column(Modifier.weight(1f)) { Text(room.name, fontWeight = FontWeight.SemiBold); Text("${s.windows.count { !it.privateMode && it.roomId == room.id }} " + s.text("окон", "windows"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp))
            }
        }
        item { TextButton(onClick = { naming = true }, enabled = s.rooms.size < 5 && s.windows.size < 1000, modifier = Modifier.testTag("new_room")) { Icon(Icons.Outlined.Add, null); Spacer(Modifier.width(8.dp)); Text(s.text("Новая комната", "New room")) } }
    }
    if (naming) TextEntryDialog(s.text("Новая комната", "New room"), s.text("Название", "Name"), "", { naming = false }) { name -> s.addRoom(name); activity.controller.activate(); naming = false; open(HomePanel.WINDOWS) }
}

@Composable internal fun WindowsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; var move by remember { mutableStateOf<HomeWindow?>(null) }
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FilterChip(selected = !s.privateMode, onClick = { val normal = s.windows.firstOrNull { !it.privateMode }; if (normal != null) activity.controller.select(normal.id) else activity.controller.newWindow(false) }, label = { Text(s.text("Обычные", "Normal")) }, modifier = Modifier.testTag("normal_windows"))
        FilterChip(selected = s.privateMode, onClick = { val p = s.windows.firstOrNull { it.privateMode }; if (p != null) activity.controller.select(p.id) else activity.controller.newWindow(true) }, label = { Text(s.text("Инкогнито", "Incognito")) }, leadingIcon = { Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(17.dp)) }, modifier = Modifier.testTag("private_windows"))
    }
    if (s.privateMode) TextButton(onClick = { activity.controller.closePrivate(); open(HomePanel.NONE) }, Modifier.testTag("close_private")) { Text(s.text("Закрыть все окна инкогнито", "Close all incognito windows")) }
    if (!s.privateMode) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        s.rooms.forEach { room -> FilterChip(selected = room.id == s.activeRoomId, onClick = { activity.controller.selectRoom(room.id) }, label = { Text(room.name) }) }
    }
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 420.dp)) {
        items(s.visibleWindows, key = { it.id }) { w ->
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).clip(RoundedCornerShape(14.dp)).background(if (w.id == s.activeWindowId) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                .testTag("window_${w.id}").combinedClickable(onClick = { activity.controller.select(w.id); open(HomePanel.NONE) }, onLongClick = { if (!w.privateMode) move = w }).padding(start = 14.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (w.privateMode) Icons.Outlined.VisibilityOff else Icons.Outlined.Public, null, Modifier.size(22.dp)); Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Text(w.title.ifBlank { if (w.url == HomeUrls.START) s.text("Новое окно", "New window") else HomeUrls.host(w.url) }, maxLines = 2, fontSize = 15.sp, overflow = TextOverflow.Ellipsis); if (w.url != HomeUrls.START) Text(HomeUrls.host(w.url), fontSize = 11.sp, maxLines = 1, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                IconButton(onClick = { activity.controller.close(w.id) }, Modifier.testTag("close_window_${w.id}")) { Icon(Icons.Outlined.Close, s.text("Закрыть окно", "Close window"), Modifier.size(20.dp)) }
            }
        }
        item { Button(onClick = { activity.controller.newWindow(); open(HomePanel.NONE) }, Modifier.fillMaxWidth().padding(top = 12.dp).testTag("new_window")) { Icon(Icons.Outlined.Add, null); Spacer(Modifier.width(8.dp)); Text(if (s.privateMode) s.text("Новое окно инкогнито", "New incognito window") else s.text("Новое окно", "New window")) } }
    }
    move?.let { w -> AlertDialog(onDismissRequest = { move = null }, title = { Text(s.text("Перенести в комнату", "Move to room")) }, text = { Column { s.rooms.forEach { room -> TextButton(onClick = { s.moveWindow(w.id, room.id); move = null }) { Text(room.name) } } } }, confirmButton = {}, dismissButton = { TextButton(onClick = { move = null }) { Text(s.text("Отмена", "Cancel")) } }) }
}

@Composable internal fun SitesPanel(activity: MainActivity, sites: List<SavedSite>, bookmarks: Boolean, done: () -> Unit) {
    val s = activity.home
    if (sites.isEmpty()) Text(s.text("Здесь пока пусто", "Nothing here yet"), Modifier.padding(vertical = 20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    else LazyColumn(Modifier.fillMaxWidth().heightIn(max = 460.dp)) {
        if (!bookmarks) item { TextButton(onClick = { s.clearHistory() }, Modifier.testTag("clear_history")) { Text(s.text("Очистить историю", "Clear history")) } }
        items(sites, key = { it.id }) { item ->
            Row(Modifier.fillMaxWidth().clickable { activity.controller.open(item.url); done() }.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(if (bookmarks) Icons.Outlined.BookmarkBorder else Icons.Outlined.History, null, Modifier.size(22.dp)); Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Text(item.title.ifBlank { HomeUrls.host(item.url) }, maxLines = 1, overflow = TextOverflow.Ellipsis); Text(HomeUrls.host(item.url), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                if (bookmarks) IconButton(onClick = { s.removeBookmark(item.id) }) { Icon(Icons.Outlined.Close, s.text("Удалить закладку", "Remove bookmark"), Modifier.size(18.dp)) }
            }
        }
    }
}

@Composable internal fun TextEntryDialog(title: String, label: String, initial: String, dismiss: () -> Unit, save: (String) -> Unit) {
    var value by remember { mutableStateOf(initial) }
    AlertDialog(onDismissRequest = dismiss, title = { Text(title) }, text = { OutlinedTextField(value, { value = it }, singleLine = true, label = { Text(label) }) },
        confirmButton = { TextButton(onClick = { if (value.isNotBlank()) save(value) }) { Text("OK") } }, dismissButton = { TextButton(onClick = dismiss) { Icon(Icons.Outlined.Close, "Close") } })
}
