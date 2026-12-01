@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class, androidx.compose.ui.ExperimentalComposeUiApi::class)
package black.mouse.home.ui

import android.view.View
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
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

enum class HomePanel { NONE, MENU, ROOMS, WINDOWS, SETTINGS, BOOKMARKS, HISTORY, ACCOUNT, PASSWORDS, SYNC, DOWNLOADS, SITE, CUSTOMIZE, APPS }

@Composable fun HomeScreen(activity: MainActivity) {
    val state = activity.home; val controller = activity.controller
    var panel by remember { mutableStateOf(HomePanel.NONE) }
    LaunchedEffect(activity.openUpdatesRequested, activity.accountReady, activity.startupLocked, state.welcomeComplete) {
        if (activity.openUpdatesRequested && activity.accountReady && !activity.startupLocked && state.welcomeComplete)
            panel = HomePanel.SETTINGS
    }
    SideEffect {
        activity.allowBrowserPresentation(panel == HomePanel.NONE && state.welcomeComplete && activity.accountReady &&
            !activity.startupLocked && !state.privateMode && state.current?.url != HomeUrls.START)
    }
    val scope = rememberCoroutineScope()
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
            if (!state.welcomeComplete) {
                WelcomeScreen(activity, { activity.completeWelcome() }, { activity.completeWelcome(); panel = HomePanel.ACCOUNT })
            } else if (!activity.accountReady) {
                Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().displayCutoutPadding(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else if (activity.startupLocked) {
                LockedRestoration(activity,
                    retry = { scope.launch { activity.restoreHome(retry = true) } },
                    signIn = { panel = HomePanel.ACCOUNT },
                    guest = { scope.launch { try { activity.signOut() } catch (e: Exception) { activity.notify(black.mouse.home.identity.HomeAccountRepository.userMessage(e)) } } })
            } else BrowserChrome(activity) { target ->
                focus.clearFocus()
                if (target == HomePanel.WINDOWS || target == HomePanel.ROOMS) controller.captureCurrentPreview()
                panel = target
            }
            if (state.welcomeComplete && activity.accountReady && panel != HomePanel.NONE && (!activity.startupLocked || panel == HomePanel.ACCOUNT)) {
                val chosen = panel
                ModalBottomSheet(onDismissRequest = { panel = HomePanel.NONE },
                    modifier = Modifier.semantics { testTagsAsResourceId = true }.testTag("home_sheet_surface"),
                    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                    sheetMaxWidth = Dp.Unspecified,
                    shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
                    containerColor = MaterialTheme.colorScheme.surface.copy(alpha = .89f),
                    tonalElevation = 0.dp,
                    scrimColor = Color.Black.copy(alpha = .28f),
                    dragHandle = { Box(Modifier.padding(top = 8.dp, bottom = 4.dp).size(32.dp, 3.dp).background(MaterialTheme.colorScheme.outline, RoundedCornerShape(3.dp))) }) {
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
                    Column(Modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }.heightIn(max = LocalConfiguration.current.screenHeightDp.dp * .84f).testTag("home_sheet").padding(horizontal = 16.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(panelTitle(chosen, state), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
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
                            HomePanel.APPS -> AppsPanel(activity) { panel = HomePanel.NONE }
                            else -> Unit
                        }
                        Spacer(Modifier.height(12.dp))
                    }
                }
            }
        }
    }
}

@Composable private fun LockedRestoration(activity: MainActivity, retry: () -> Unit, signIn: () -> Unit, guest: () -> Unit) {
    val state = activity.home
    var confirmGuest by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().displayCutoutPadding().padding(28.dp).verticalScroll(rememberScrollState()).testTag("home_locked_restore"),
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

/** The page receives every pixel below one compact row; the Burrow floats over it. */
@Composable private fun BrowserChrome(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    val start = s.current == null || s.current?.url == HomeUrls.START
    val backdrop = startBrush(s)
    Box(Modifier.fillMaxSize().background(if (start && !s.privateMode) backdrop else Brush.linearGradient(listOf(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.background)))) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().displayCutoutPadding()) {
            if (!c.fullScreen) {
                AddressBar(activity, open)
                if (c.currentStatus.loading) LinearProgressIndicator(progress = { c.currentStatus.progress / 100f }, Modifier.fillMaxWidth().height(2.dp))
                (s.storageError ?: s.recoveryNotice)?.let { warning ->
                    Text(warning, Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer).padding(10.dp), color = MaterialTheme.colorScheme.onErrorContainer, fontSize = 12.sp)
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth().testTag("home_content")) {
                val error = c.currentStatus.error
                when {
                    c.startupError != null -> MessagePage(c.startupError!!, s.text("Повторить", "Retry")) { c.start() }
                    start -> StartPage(activity) { open(HomePanel.CUSTOMIZE) }
                    error != null -> MessagePage(error, s.text("Повторить", "Retry")) { c.retry() }
                    !c.ready -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    else -> {
                        val session = c.activeSession
                        // A popup/tab switch replaces Gecko's whole virtual accessibility tree.
                        // Give that tree a new AndroidView host so Compose and accessibility
                        // clients observe the replacement. The session and its page/form state live on.
                        key(session) {
                            AndroidView(factory = { context -> HomeGeckoView(context).apply {
                                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                                c.attachView(this)
                            } }, modifier = Modifier.fillMaxSize(),
                                update = { view ->
                                    c.attachView(view)
                                    if (view.session !== session) { view.releaseSession(); if (session != null) view.setSession(session) }
                                },
                                onReset = null, onRelease = { view -> c.detachView(view); view.releaseSession() })
                        }
                    }
                }
                HomeSharingOverlay(activity, Modifier.align(Alignment.TopEnd).padding(top = 8.dp, end = 8.dp))
            }
        }
        if (!c.fullScreen && !WindowInsets.isImeVisible) {
            Box(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 2.dp)) {
                BottomDock(activity) { open(HomePanel.ROOMS) }
            }
        }
    }
}

@Composable private fun AddressBar(activity: MainActivity, openPanel: (HomePanel) -> Unit) {
    val state = activity.home; val page = state.current; val controller = activity.controller
    var value by remember { mutableStateOf("") }; var focused by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    LaunchedEffect(page?.id, page?.url, focused) { if (!focused) value = page?.url?.takeUnless { it == HomeUrls.START }.orEmpty() }
    val ink = MaterialTheme.colorScheme.onSurface
    val glass = if (state.privateMode) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface
    val edge = MaterialTheme.colorScheme.outline.copy(alpha = .35f)
    Row(Modifier.fillMaxWidth().height(52.dp).testTag("home_toolbar").padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (!focused && (controller.currentStatus.back || controller.currentStatus.forward)) {
            IconButton(onClick = { controller.back() }, enabled = controller.currentStatus.back,
                modifier = Modifier.size(48.dp).testTag("home_back")) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, state.text("Назад", "Back"), Modifier.size(21.dp), tint = ink.copy(alpha = if (controller.currentStatus.back) 1f else .35f))
            }
        }
        Row(Modifier.weight(1f).height(48.dp).clip(RoundedCornerShape(16.dp))
            .background(Brush.verticalGradient(listOf(glass.copy(alpha = .83f), glass.copy(alpha = .74f))))
            .border(.7.dp, if (focused) MaterialTheme.colorScheme.primary.copy(alpha = .7f) else edge, RoundedCornerShape(16.dp)),
            verticalAlignment = Alignment.CenterVertically) {
            if (!focused) IconButton(onClick = { openPanel(HomePanel.SITE) }, Modifier.size(48.dp).testTag("home_site")) {
                Icon(when {
                    state.privateMode -> Icons.Outlined.VisibilityOff
                    page?.url == HomeUrls.START -> Icons.Outlined.Search
                    controller.currentStatus.secure -> Icons.Outlined.Lock
                    else -> Icons.Outlined.Info
                }, if (state.privateMode) state.text("Инкогнито · сведения о странице", "Incognito · page information") else state.text("Сведения о странице", "Page information"),
                    Modifier.size(18.dp), tint = if (state.privateMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            } else Spacer(Modifier.width(13.dp))
            BasicTextField(value, { value = it }, modifier = Modifier.weight(1f).fillMaxHeight().testTag("home_address").onFocusChanged { focused = it.isFocused },
                singleLine = true, textStyle = LocalTextStyle.current.copy(fontSize = 14.sp, color = ink), cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
                keyboardActions = KeyboardActions(onGo = { controller.open(value); focus.clearFocus() }),
                decorationBox = { field -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) Text(state.text("Поиск или адрес", "Search or address"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    field()
                } })
            IconButton(onClick = { if (focused) { controller.open(value); focus.clearFocus() } else if (controller.currentStatus.loading) controller.stop() else controller.reload() },
                modifier = Modifier.size(48.dp).testTag("home_reload")) {
                Icon(if (focused) Icons.AutoMirrored.Outlined.ArrowForward else if (controller.currentStatus.loading) Icons.Outlined.Close else Icons.Outlined.Refresh,
                    if (focused) state.text("Открыть", "Open") else state.text("Обновить", "Reload"), Modifier.size(20.dp), tint = ink)
            }
        }
        if (!focused) IconButton(onClick = { openPanel(HomePanel.WINDOWS) }, Modifier.size(48.dp).testTag("home_windows")) {
            Box(Modifier.size(23.dp).border(1.5.dp, ink, RoundedCornerShape(5.dp)), contentAlignment = Alignment.Center) {
                Text(state.windows.count { it.privateMode == state.privateMode }.coerceAtMost(999).toString(), fontSize = 11.sp, fontWeight = FontWeight.Medium,
                    color = ink, modifier = Modifier.semantics { contentDescription = state.text("Окна", "Windows") })
            }
        }
        IconButton(onClick = { if (focused) focus.clearFocus() else openPanel(HomePanel.MENU) }, Modifier.size(48.dp).testTag("home_menu")) {
            Icon(if (focused) Icons.Outlined.Close else Icons.Outlined.MoreHoriz, if (focused) state.text("Закрыть поиск", "Close search") else state.text("Меню", "Menu"), Modifier.size(23.dp), tint = ink)
        }
    }
}

@Composable private fun BottomDock(activity: MainActivity, open: () -> Unit) {
    val state = activity.home
    Box(Modifier.size(64.dp, 48.dp).testTag("home_burrow").semantics { contentDescription = state.text("Норка — комнаты", "Burrow — rooms") }
        .clickable(onClick = open), contentAlignment = Alignment.BottomCenter) {
        BurrowIcon(Modifier.padding(bottom = 2.dp))
    }
}

@Composable private fun startBrush(state: HomeState): Brush {
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val colors = if (state.background == "plain") listOf(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.background)
    else if (dark) when (state.background) {
        "sea" -> listOf(Color(0xFF1B303A), Color(0xFF1C4052), Color(0xFF10212D))
        "aurora" -> listOf(Color(0xFF242C3A), Color(0xFF3B405A), Color(0xFF172233))
        else -> listOf(Color(0xFF292632), Color(0xFF51445C), Color(0xFF2E3A52), Color(0xFF142136))
    } else when (state.background) {
        "sea" -> listOf(Color(0xFFCAE2E8), Color(0xFF9DBFCB), Color(0xFF7999AF))
        "aurora" -> listOf(Color(0xFFD9E1EC), Color(0xFFADBCCF), Color(0xFF9B9CB9))
        else -> listOf(Color(0xFFF1D7D0), Color(0xFFD4C1D0), Color(0xFFA4B0C8), Color(0xFF94A3BB))
    }
    return Brush.verticalGradient(colors)
}

@Composable private fun StartPage(activity: MainActivity, customize: () -> Unit) {
    val state = activity.home
    val plain = state.background == "plain" || state.privateMode
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val ink = if (plain || dark) MaterialTheme.colorScheme.onBackground else Color(0xFF27303D)
    val card = if (plain || dark) MaterialTheme.colorScheme.surface.copy(alpha = .68f) else Color.White.copy(alpha = .52f)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 68.dp)) {
        Spacer(Modifier.height(30.dp))
        Column(Modifier.fillMaxWidth().padding(bottom = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (state.privateMode) Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(40.dp), tint = ink)
            else Image(painterResource(R.drawable.mouse_head), "Mouse", Modifier.size(57.dp, 51.dp), colorFilter = ColorFilter.tint(ink))
            Spacer(Modifier.height(15.dp))
            Text(if (state.privateMode) state.text("Инкогнито", "Incognito") else "Mouse", color = ink, fontSize = 24.sp, fontWeight = FontWeight.Medium, letterSpacing = (-.6).sp)
            if (!state.privateMode) Text(state.rooms.firstOrNull { it.id == state.activeRoomId }?.name ?: state.text("Мой Дом", "My Home"),
                color = ink.copy(alpha = .7f), fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
        }
        if (state.privateMode) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card).padding(20.dp)) {
                Text(state.text("Посещения и данные сайтов этой сессии не сохраняются в обычный профиль. Закрой все окна инкогнито, чтобы очистить сессию.", "Visits and site data from this session stay out of your normal profile. Close all incognito windows to clear this session."), color = ink, fontSize = 14.sp, lineHeight = 22.sp)
                Spacer(Modifier.height(14.dp))
                Text(state.text("Скачанные файлы остаются на устройстве. Сайты и сеть по-прежнему могут видеть твою активность.", "Downloaded files remain on the device. Websites and your network may still see your activity."), color = ink.copy(alpha = .72f), fontSize = 12.sp, lineHeight = 19.sp)
            }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(state.text("Избранное", "Favorites"), color = ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                IconButton(onClick = customize, Modifier.size(48.dp).testTag("home_customize")) {
                    Icon(Icons.Outlined.Tune, state.text("Настроить страницу", "Customize page"), tint = ink.copy(alpha = .75f), modifier = Modifier.size(19.dp))
                }
            }
            val favorites = state.bookmarks.take(12)
            if (favorites.isEmpty()) {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card).border(.7.dp, Color.White.copy(alpha = .4f), RoundedCornerShape(18.dp)).padding(18.dp)) {
                    Icon(Icons.Outlined.BookmarkBorder, null, Modifier.size(22.dp), tint = ink.copy(alpha = .65f))
                    Spacer(Modifier.height(10.dp))
                    Text(state.text("Любимые сайты всегда рядом", "Your favorite sites, close by"), color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.height(5.dp))
                    Text(state.text("Открой сайт и добавь его в избранное через меню ⋯.", "Open a site and add it to Favorites in the ⋯ menu."), color = ink.copy(alpha = .72f), fontSize = 12.sp, lineHeight = 19.sp)
                }
            } else {
                favorites.chunked(4).forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        row.forEach { favorite -> FavoriteTile(activity, favorite, ink, Modifier.weight(1f)) { activity.controller.open(favorite.url) } }
                        repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                    Spacer(Modifier.height(20.dp))
                }
            }
            if (state.webApps.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text(state.text("Приложения", "Apps"), color = ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 12.dp))
                state.webApps.take(4).forEach { app ->
                    Row(Modifier.fillMaxWidth().padding(bottom = 7.dp).clip(RoundedCornerShape(14.dp)).background(card).clickable { activity.controller.open(app.startUrl) }.padding(horizontal = 13.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        SiteIcon(activity, app.startUrl, Modifier.size(24.dp), ink)
                        Spacer(Modifier.width(12.dp))
                        Text(app.name, color = ink, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (state.showRecent && state.history.isNotEmpty()) {
                Spacer(Modifier.height(18.dp))
                Text(state.text("Недавно", "Recent"), color = ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 12.dp))
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(card)) {
                    state.history.take(4).forEachIndexed { index, recent ->
                        if (index > 0) HorizontalDivider(Modifier.padding(start = 49.dp), color = ink.copy(alpha = .08f))
                        Row(Modifier.fillMaxWidth().clickable { activity.controller.open(recent.url) }.padding(horizontal = 13.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                            SiteIcon(activity, recent.url, Modifier.size(24.dp), ink); Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(recent.title.ifBlank { HomeUrls.host(recent.url) }, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis, fontSize = 13.sp)
                                Text(HomeUrls.host(recent.url), color = ink.copy(alpha = .66f), fontSize = 11.sp, maxLines = 1)
                            }
                            Icon(Icons.Outlined.NorthWest, null, tint = ink.copy(alpha = .5f), modifier = Modifier.size(15.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable private fun FavoriteTile(activity: MainActivity, site: SavedSite, ink: Color, modifier: Modifier, open: () -> Unit) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).clickable(onClick = open).padding(vertical = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(52.dp).clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = .66f)).border(.7.dp, Color.White.copy(alpha = .55f), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
            SiteIcon(activity, site.url, Modifier.size(28.dp), Color(0xFF34475B))
        }
        Spacer(Modifier.height(7.dp))
        Text(site.title.ifBlank { HomeUrls.host(site.url) }, color = ink, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Only the website's own favicon is displayed; no third-party icon service requests. */
@Composable internal fun SiteIcon(activity: MainActivity, url: String, modifier: Modifier = Modifier, tint: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    LaunchedEffect(url, activity.home.profileKey, activity.home.privateMode) { activity.controller.requestIcon(url) }
    val bitmap = activity.controller.iconForUrl(url)
    if (bitmap != null) Image(bitmap.asImageBitmap(), null, modifier.clip(RoundedCornerShape(5.dp)), contentScale = ContentScale.Fit)
    else Icon(Icons.Outlined.Public, null, modifier, tint = tint)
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
    HomePanel.APPS -> s.text("Приложения", "Apps")
    else -> s.text("Меню", "Menu")
}

@Composable internal fun RoomsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    var naming by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 440.dp)) {
        items(s.rooms, key = { it.id }) { room ->
            val selected = room.id == s.activeRoomId && !s.privateMode
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).clip(RoundedCornerShape(12.dp)).background(if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = .75f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                .testTag("room_${room.id}").clickable { activity.controller.selectRoom(room.id); open(HomePanel.WINDOWS) }.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.GridView, null, Modifier.size(23.dp)); Spacer(Modifier.width(13.dp))
                Column(Modifier.weight(1f)) { Text(room.name, fontSize = 14.sp, fontWeight = FontWeight.Medium); Text("${s.windows.count { !it.privateMode && it.roomId == room.id }} " + s.text("окон", "windows"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp))
            }
        }
        item { TextButton(onClick = { naming = true }, enabled = s.rooms.size < 5 && s.windows.size < 1000, modifier = Modifier.testTag("new_room")) { Icon(Icons.Outlined.Add, null); Spacer(Modifier.width(8.dp)); Text(s.text("Новая комната", "New room")) } }
    }
    if (naming) TextEntryDialog(s.text("Новая комната", "New room"), s.text("Название", "Name"), "", { naming = false }) { name -> s.addRoom(name); activity.controller.activate(); naming = false; open(HomePanel.WINDOWS) }
}

@Composable internal fun WindowsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    var move by remember { mutableStateOf<HomeWindow?>(null) }
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !s.privateMode, onClick = { val normal = s.windows.firstOrNull { !it.privateMode }; if (normal != null) c.select(normal.id) else c.newWindow(false) },
                label = { Text(s.text("Обычные", "Normal"), fontSize = 12.sp) }, modifier = Modifier.testTag("normal_windows"))
            FilterChip(selected = s.privateMode, onClick = { val p = s.windows.firstOrNull { it.privateMode }; if (p != null) c.select(p.id) else c.newWindow(true) },
                label = { Text(s.text("Инкогнито", "Incognito"), fontSize = 12.sp) }, leadingIcon = { Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(16.dp)) }, modifier = Modifier.testTag("private_windows"))
        }
        FilledTonalIconButton(onClick = { c.newWindow(); open(HomePanel.NONE) }, Modifier.size(48.dp).testTag("new_window")) {
            Icon(Icons.Outlined.Add, if (s.privateMode) s.text("Новое окно инкогнито", "New incognito window") else s.text("Новое окно", "New window"), Modifier.size(22.dp))
        }
    }
    if (s.privateMode) TextButton(onClick = { c.closePrivate(); open(HomePanel.NONE) }, Modifier.testTag("close_private")) {
        Text(s.text("Закрыть все окна инкогнито", "Close all incognito windows"), fontSize = 12.sp)
    }
    if (!s.privateMode && s.rooms.size > 1) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        s.rooms.forEach { room -> FilterChip(selected = room.id == s.activeRoomId, onClick = { c.selectRoom(room.id) }, label = { Text(room.name, fontSize = 12.sp) }) }
    }
    LazyVerticalGrid(columns = GridCells.Adaptive(144.dp), modifier = Modifier.fillMaxWidth().heightIn(max = 450.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 8.dp)) {
        items(s.visibleWindows, key = { it.id }) { w ->
            val selected = w.id == s.activeWindowId
            val preview = c.previews[w.id]
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .7f))
                .border(if (selected) 1.5.dp else .7.dp, if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = .25f), RoundedCornerShape(14.dp))
                .testTag("window_${w.id}").combinedClickable(onClick = { c.select(w.id); open(HomePanel.NONE) }, onLongClick = { if (!w.privateMode) move = w })) {
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (w.privateMode) Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                    else SiteIcon(activity, w.url, Modifier.size(18.dp))
                    Spacer(Modifier.width(7.dp))
                    Text(w.title.ifBlank { if (w.url == HomeUrls.START) s.text("Новое окно", "New window") else HomeUrls.host(w.url) },
                        modifier = Modifier.weight(1f), maxLines = 1, fontSize = 12.sp, overflow = TextOverflow.Ellipsis, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
                    IconButton(onClick = { c.close(w.id) }, Modifier.size(48.dp).testTag("close_window_${w.id}")) {
                        Icon(Icons.Outlined.Close, s.text("Закрыть окно", "Close window"), Modifier.size(18.dp))
                    }
                }
                Box(Modifier.fillMaxWidth().aspectRatio(1.22f).background(MaterialTheme.colorScheme.background.copy(alpha = .78f)), contentAlignment = Alignment.Center) {
                    when {
                        preview != null -> Image(preview.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter)
                        w.url == HomeUrls.START -> Image(painterResource(R.drawable.mouse_head), null, Modifier.size(38.dp, 34.dp), colorFilter = ColorFilter.tint(MaterialTheme.colorScheme.onSurface.copy(alpha = .6f)))
                        else -> Column(Modifier.padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            SiteIcon(activity, w.url, Modifier.size(30.dp))
                            Text(HomeUrls.host(w.url), Modifier.padding(top = 10.dp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
    move?.let { w -> AlertDialog(onDismissRequest = { move = null }, title = { Text(s.text("Перенести в комнату", "Move to room")) },
        text = { Column { s.rooms.forEach { room -> TextButton(onClick = { s.moveWindow(w.id, room.id); move = null }) { Text(room.name) } } } },
        confirmButton = {}, dismissButton = { TextButton(onClick = { move = null }) { Text(s.text("Отмена", "Cancel")) } }) }
}

@Composable internal fun SitesPanel(activity: MainActivity, sites: List<SavedSite>, bookmarks: Boolean, done: () -> Unit) {
    val s = activity.home
    if (sites.isEmpty()) Text(s.text("Здесь пока пусто", "Nothing here yet"), Modifier.padding(vertical = 20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    else LazyColumn(Modifier.fillMaxWidth().heightIn(max = 460.dp)) {
        if (!bookmarks) item { TextButton(onClick = { s.clearHistory() }, Modifier.testTag("clear_history")) { Text(s.text("Очистить историю", "Clear history")) } }
        items(sites, key = { it.id }) { item ->
            Row(Modifier.fillMaxWidth().clickable { activity.controller.open(item.url); done() }.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                SiteIcon(activity, item.url, Modifier.size(24.dp)); Spacer(Modifier.width(12.dp))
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
