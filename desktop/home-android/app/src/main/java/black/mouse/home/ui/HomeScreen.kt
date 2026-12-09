@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class, androidx.compose.ui.ExperimentalComposeUiApi::class)
package black.mouse.home.ui

import android.view.View
import android.graphics.Rect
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
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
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
import androidx.compose.ui.window.SecureFlagPolicy
import androidx.core.view.WindowCompat
import androidx.core.view.doOnLayout
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.R
import black.mouse.home.engine.HomeGeckoView
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import black.mouse.home.model.SavedSite
import black.mouse.home.model.RoomWindowLayout
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class HomePanel { NONE, MENU, ROOMS, WINDOWS, OVERFLOW, SETTINGS, BOOKMARKS, HISTORY, ACCOUNT, AVATARS, PASSWORDS, SYNC, DOWNLOADS, SITE, CUSTOMIZE, APPS, SEARCH }

@Composable fun HomeScreen(activity: MainActivity) {
    val state = activity.home; val controller = activity.controller
    val account by activity.account.state.collectAsStateWithLifecycle()
    var panel by remember { mutableStateOf(HomePanel.NONE) }
    var searchReturnPanel by remember { mutableStateOf(HomePanel.NONE) }
    var avatarOwner by remember { mutableStateOf<String?>(null) }
    var firstAvatarChoice by remember(state.profileKey) { mutableStateOf(false) }
    var avatarSaving by remember(state.profileKey) { mutableStateOf(false) }
    fun openAvatarPicker(profile: String, firstChoice: Boolean) {
        if (!canEditAvatar(activity, profile) || firstChoice &&
            (panel != HomePanel.NONE || !state.welcomeComplete || activity.account.state.value.avatar != null)) return
        avatarOwner = profile; firstAvatarChoice = firstChoice; panel = HomePanel.AVATARS
    }
    fun closePanel() {
        if (panel == HomePanel.AVATARS && avatarSaving) return
        val owner = avatarOwner
        if (panel == HomePanel.AVATARS && firstAvatarChoice && owner != null && canEditAvatar(activity, owner)) {
            try { finishAvatarIntroduction(activity) }
            catch (error: Exception) { activity.notify(black.mouse.home.identity.HomeAccountRepository.userMessage(error)); return }
        }
        firstAvatarChoice = false; avatarOwner = null; panel = HomePanel.NONE
    }
    LaunchedEffect(state.profileKey, state.privateMode, activity.startupLocked, activity.accountReady,
        account.phase, account.accountId, avatarOwner) {
        val owner = avatarOwner
        // Initial composition and restoration unlock must not close a newly
        // valid offer. Only invalidate the picker belonging to an unsafe owner.
        if (panel == HomePanel.AVATARS && (owner == null || !canEditAvatar(activity, owner))) {
            firstAvatarChoice = false; avatarOwner = null; panel = HomePanel.NONE
        }
    }
    AvatarOnboardingOffer(activity, panel) { profile -> openAvatarPicker(profile, firstChoice = true) }
    LaunchedEffect(activity.openUpdatesRequested, activity.accountReady, activity.startupLocked, state.welcomeComplete) {
        if (activity.openUpdatesRequested && activity.accountReady && !activity.startupLocked && state.welcomeComplete)
            panel = HomePanel.SETTINGS
    }
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    LaunchedEffect(panel) {
        if (panel == HomePanel.AVATARS) { focus.clearFocus(force = true); keyboardController?.hide() }
    }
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
    BackHandler(panel != HomePanel.NONE || (activity.accountReady && !activity.startupLocked &&
        (controller.fullScreen || controller.currentStatus.back || state.privateMode || (controller.overviewVisible && state.current?.url != HomeUrls.START)))) {
        when {
            panel != HomePanel.NONE -> closePanel()
            controller.overviewVisible && state.current?.url != HomeUrls.START -> controller.showCurrentPage()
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
            } else BrowserChrome(activity, suggestionsEnabled = panel == HomePanel.NONE) { target ->
                focus.clearFocus()
                if (target == HomePanel.WINDOWS || target == HomePanel.ROOMS) controller.captureCurrentPreview()
                if (target == HomePanel.SEARCH) searchReturnPanel = HomePanel.NONE
                panel = target
            }
            if (state.welcomeComplete && activity.accountReady && panel != HomePanel.NONE && (!activity.startupLocked || panel == HomePanel.ACCOUNT) &&
                (panel != HomePanel.AVATARS || avatarOwner?.let { canEditAvatar(activity, it) } == true)) {
                val chosen = panel
              key(chosen == HomePanel.AVATARS) {
                ModalBottomSheet(onDismissRequest = { closePanel() },
                    modifier = Modifier.semantics { testTagsAsResourceId = true }.testTag("home_sheet_surface"),
                    properties = ModalBottomSheetProperties(securePolicy =
                        if (state.privateMode || chosen == HomePanel.ACCOUNT || chosen == HomePanel.PASSWORDS)
                            SecureFlagPolicy.SecureOn else SecureFlagPolicy.Inherit),
                    sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true,
                        confirmValueChange = { it != SheetValue.Hidden || panel != HomePanel.AVATARS || !avatarSaving }),
                    sheetMaxWidth = Dp.Unspecified,
                    shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
                    containerColor = MaterialTheme.colorScheme.surface.copy(alpha = .68f),
                    tonalElevation = 0.dp,
                    scrimColor = Color.Black.copy(alpha = .28f),
                    dragHandle = { Box(Modifier.padding(top = 8.dp, bottom = 4.dp).size(32.dp, 3.dp).background(MaterialTheme.colorScheme.outline, RoundedCornerShape(3.dp))) }) {
                    GlassDialogWindow()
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
                    Column(Modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }
                        .then(if (chosen == HomePanel.AVATARS) Modifier.fillMaxHeight(.88f)
                            else if (chosen == HomePanel.WINDOWS || chosen == HomePanel.ROOMS) Modifier.fillMaxHeight().statusBarsPadding()
                            else Modifier.heightIn(max = LocalConfiguration.current.screenHeightDp.dp * .84f))
                        .testTag("home_sheet").padding(horizontal = 16.dp)) {
                        if (chosen == HomePanel.WINDOWS || chosen == HomePanel.ROOMS) {
                            HomeHeader(activity, controller.overviewVisible) { target -> panel = target }
                        }
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(panelTitle(chosen, state), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            IconButton(onClick = { closePanel() }, Modifier.testTag("panel_close"), enabled = panel != HomePanel.AVATARS || !avatarSaving) { Icon(Icons.Outlined.Close, state.text("Закрыть", "Close")) }
                        }
                        when (chosen) {
                            HomePanel.ROOMS -> RoomsPanel(activity) { panel = it }
                            HomePanel.WINDOWS -> WindowsPanel(activity) { panel = it }
                            HomePanel.OVERFLOW -> OverflowWindowsPanel(activity) { panel = it }
                            HomePanel.MENU -> MenuPanel(activity) { panel = it }
                            HomePanel.SETTINGS -> SettingsPanel(activity) {
                                if (it == HomePanel.SEARCH) searchReturnPanel = HomePanel.SETTINGS
                                panel = it
                            }
                            HomePanel.SEARCH -> SearchEnginesPanel(activity) { panel = searchReturnPanel }
                            HomePanel.BOOKMARKS -> SitesPanel(activity, state.bookmarks.toList(), true) { panel = HomePanel.NONE }
                            HomePanel.HISTORY -> SitesPanel(activity, state.history.toList(), false) { panel = HomePanel.NONE }
                            HomePanel.ACCOUNT -> AccountPanel(activity) {
                                if (it == HomePanel.AVATARS) openAvatarPicker(state.profileKey, firstChoice = false) else panel = it
                            }
                            HomePanel.AVATARS -> key(state.profileKey) { AvatarPickerPanel(activity, firstAvatarChoice,
                                done = { val wasFirst = firstAvatarChoice; firstAvatarChoice = false; avatarOwner = null; panel = if (wasFirst) HomePanel.NONE else HomePanel.ACCOUNT },
                                dismiss = { closePanel() }, saving = { avatarSaving = it }, modifier = Modifier.weight(1f)) }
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
    if (confirmGuest) GlassAlertDialog(onDismissRequest = { confirmGuest = false },
        title = { Text(state.text("Открыть гостевой Дом?", "Open a guest Home?")) },
        text = { Text(state.text("На устройстве откроется новый гостевой Дом. Данные Mouse ID сохранятся и будут доступны после входа в этот аккаунт.", "A new guest Home will open on this device. Mouse ID data is preserved and becomes available after signing in to that account.")) },
        confirmButton = { TextButton({ confirmGuest = false; guest() }, Modifier.testTag("restore_guest_confirm")) { Text(state.text("Открыть", "Open")) } },
        dismissButton = { TextButton({ confirmGuest = false }) { Text(state.text("Отмена", "Cancel")) } })
}

/** The surface can continue behind glass; Gecko receives the real visible document bounds. */
@Composable private fun BrowserChrome(activity: MainActivity, suggestionsEnabled: Boolean, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    val focus = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val overview = c.overviewVisible || s.current == null || s.current?.url == HomeUrls.START
    var focusSearch by remember(s.profileKey, s.privateMode) { mutableStateOf(false) }
    val keyboard = WindowInsets.isImeVisible
    val density = LocalDensity.current
    var pagePullProgress by remember(c.activeSession, s.profileKey, s.privateMode) { mutableFloatStateOf(0f) }
    val pageRefreshing = c.pageRefreshing
    val pagePullAllowed = !overview && !c.fullScreen && !keyboard && suggestionsEnabled &&
        c.ready && !c.currentStatus.loading
    val media = c.media.nowPlaying
    val visibleMedia = media?.takeIf { source ->
        !c.fullScreen && !keyboard && suggestionsEnabled && source.privateMode == s.privateMode &&
            s.windows.any { it.id == source.windowId && it.privateMode == source.privateMode } &&
            (overview || source.windowId != s.activeWindowId)
    }
    val mediaHasSeek = visibleMedia?.let { it.canSeek && (it.durationMs ?: 0L) > 0L } == true
    var addressBounds by remember(s.profileKey, overview) { mutableStateOf<Rect?>(null) }
    var pageBounds by remember(s.profileKey, overview) { mutableStateOf<Rect?>(null) }
    var mediaBounds by remember(s.profileKey, overview, visibleMedia?.sourceId, mediaHasSeek) { mutableStateOf<Rect?>(null) }
    val topSafe = if (c.fullScreen) 0 else maxOf(WindowInsets.statusBars.getTop(density), WindowInsets.displayCutout.getTop(density))
    val leftSafe = if (c.fullScreen) 0 else maxOf(WindowInsets.systemBars.getLeft(density, androidx.compose.ui.unit.LayoutDirection.Ltr),
        WindowInsets.displayCutout.getLeft(density, androidx.compose.ui.unit.LayoutDirection.Ltr))
    val rightSafe = if (c.fullScreen) 0 else maxOf(WindowInsets.systemBars.getRight(density, androidx.compose.ui.unit.LayoutDirection.Ltr),
        WindowInsets.displayCutout.getRight(density, androidx.compose.ui.unit.LayoutDirection.Ltr))
    // Keep normal-flow end clearance separate from fixed controls. The address
    // row reports its outer 64dp bounds, including 8dp above the visible glass.
    val endScrollGapPx = if (c.fullScreen) 0 else with(density) { 32.dp.roundToPx() }
    val addressTopPaddingPx = with(density) { 8.dp.roundToPx() }
    val bottomSafe = if (keyboard || c.fullScreen) 0 else WindowInsets.navigationBars.getBottom(density)
    val menu = if (!overview && !c.fullScreen && !keyboard && suggestionsEnabled) c.pageBottomMenu.current() else null
    val menuEdge = menu?.takeIf { pageBounds?.height() == it.height }?.let {
        kotlin.math.ceil(black.mouse.home.engine.browserEdgeFadeExtent(it.height.toFloat(), bottomSafe).toDouble()).toInt()
    }
    // The row's visible48dp controls end8dp above its outer bottom. Move the
    // entire column (including both side controls/player), not just the editor.
    val menuLiftPx = if (menuEdge == null) 0 else (menuEdge + menu!!.extentFromBottomPx +
        with(density) { 10.dp.roundToPx() } - bottomSafe - addressTopPaddingPx).coerceAtLeast(0)
    // Before the measured bounds arrive, reserve the same two 48dp rows plus
    // 12dp inner and 4dp outer padding as the supported seek player.
    val mediaFallbackPx = if (visibleMedia == null) 0 else with(density) { (if (mediaHasSeek) 112.dp else 68.dp).roundToPx() }
    val fallbackBottom = with(density) { 64.dp.roundToPx() } + bottomSafe + mediaFallbackPx + menuLiftPx -
        if (visibleMedia == null) addressTopPaddingPx else 0
    val bottomOverlay = if (c.fullScreen) 0 else addressBounds?.let { bar ->
        // Keep the entire surface behind both controls, while the real document
        // footer and bottom-fixed controls remain reachable above their top edge.
        val addressTop = bar.top + addressTopPaddingPx
        val overlayTop = if (visibleMedia == null) addressTop else minOf(addressTop, mediaBounds?.top ?: (bar.top - mediaFallbackPx))
        pageBounds?.let { page -> (page.bottom - overlayTop).coerceIn(0, (page.height() - topSafe).coerceAtLeast(0)) }
    } ?: fallbackBottom
    val fixedBottom = if (c.fullScreen) 0 else menuEdge ?: bottomOverlay
    val glassBounds = addressBounds?.let { bar -> Rect(bar).apply {
        if (visibleMedia != null) mediaBounds?.let { union(it) }
    } }
    // One bounded, frame-paced sample serves search and the compact player.
    // Pixels invalidate drawing only; no second sampler or artwork request.
    val glassFrames = rememberBrowserGlass(activity, glassBounds, enabled = !overview && !c.fullScreen,
        inkBounds = listOfNotNull(addressBounds, mediaBounds.takeIf { visibleMedia != null }))
    val controlsGlass = rememberPageControlsGlass(glassFrames.address, addressBounds,
        mediaBounds.takeIf { visibleMedia != null })
    HomeGlassBackground(homeBackdrop(s), Modifier.fillMaxSize()) {
        if (overview) {
            Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().displayCutoutPadding()) {
                if (!c.fullScreen && !keyboard) {
                    HomeHeader(activity, true, attachToRooms = !s.privateMode, open = open)
                    HomeRoomStrip(activity, open)
                }
                Box(Modifier.weight(1f).fillMaxWidth().testTag("home_content")) {
                    key(s.profileKey, s.privateMode) {
                        HomeOverview(activity, onAdd = { c.newWindow(); focusSearch = true }, open = open,
                            headerDocked = !c.fullScreen && !keyboard && !s.privateMode)
                    }
                }
                visibleMedia?.let { HomeMediaPlayer(activity, it, overview = true) }
                HomeAddressBar(activity, true, focusSearch, { focusSearch = false }, open,
                    suggestionsEnabled = suggestionsEnabled)
            }
        } else {
            Box(Modifier.fillMaxSize().imePadding().testTag("home_content").onGloballyPositioned {
                val bounds = it.boundsInWindow()
                pageBounds = Rect(bounds.left.roundToInt(), bounds.top.roundToInt(), bounds.right.roundToInt(), bounds.bottom.roundToInt())
            }) {
                val error = c.currentStatus.error
                when {
                    c.startupError != null -> MessagePage(c.startupError!!, s.text("Повторить", "Retry")) { c.start() }
                    error != null -> MessagePage(error, s.text("Повторить", "Retry")) { c.retry() }
                    !c.ready -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    else -> {
                        val expectedSession = c.activeSession
                        // The document/session stays alive while Home is visible. A fresh view
                        // exposes the right native accessibility tree when returning to that page.
                        key(expectedSession) {
                            AndroidView(factory = { context -> HomeGeckoView(context).apply {
                                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                                onPagePullProgress = { pagePullProgress = it }
                                pagePullEnabled = pagePullAllowed
                                onBrowserInsetsChanged = { insets, width ->
                                    c.filter.setPageInsets(insets.top, insets.scrollBottom, width)
                                    c.pageBottomMenu.configure(this, insets, width, !keyboard && suggestionsEnabled && !c.fullScreen)
                                }
                                setBrowserInsets(topSafe, leftSafe, rightSafe, fixedBottom, endScrollGapPx, !c.fullScreen, bottomOverlay)
                                c.attachView(this)
                                // Replacing a focused page host can otherwise move Android
                                // focus into the bottom address editor. Hand it to the newly
                                // bound page once; ordinary address editing never enters here.
                                doOnLayout {
                                    post {
                                        if (expectedSession != null && session === expectedSession &&
                                            c.activeSession === expectedSession && c.visibleBrowserView() === this &&
                                            isAttachedToWindow && isShown && hasWindowFocus() &&
                                            width > 0 && height > 0 && !c.overviewVisible) {
                                            focus.clearFocus(force = true)
                                            keyboardController?.hide()
                                            requestFocus()
                                        }
                                    }
                                }
                            } }, modifier = Modifier.fillMaxSize().testTag("home_page_surface"),
                                update = { view ->
                                    c.attachView(view)
                                    if (view.session !== expectedSession) { view.releaseSession(); if (expectedSession != null) view.setSession(expectedSession) }
                                    view.onPagePullProgress = { pagePullProgress = it }
                                    view.pagePullEnabled = pagePullAllowed
                                    view.onBrowserInsetsChanged = { insets, width ->
                                        c.filter.setPageInsets(insets.top, insets.scrollBottom, width)
                                        c.pageBottomMenu.configure(view, insets, width, !keyboard && suggestionsEnabled && !c.fullScreen)
                                    }
                                    view.setBrowserInsets(topSafe, leftSafe, rightSafe, fixedBottom, endScrollGapPx, !c.fullScreen, bottomOverlay)
                                },
                                onReset = null, onRelease = { view ->
                                    c.detachView(view)
                                    view.onPagePullProgress = null
                                    view.releaseSession()
                                })
                        }
                    }
                }
            }
            if (!c.fullScreen) PageEdgeFade(topSafe, bottomSafe, Modifier.matchParentSize().imePadding())
            if (!c.fullScreen && !keyboard && suggestionsEnabled && (pagePullProgress > 0f || pageRefreshing)) {
                val pullFraction = if (pageRefreshing) 1f else pagePullProgress.coerceIn(0f, 1f)
                val refreshDescription = when {
                    pageRefreshing -> s.text("Обновление страницы", "Refreshing page")
                    pagePullProgress >= 1f -> s.text("Отпусти, чтобы обновить", "Release to refresh")
                    else -> s.text("Потяни, чтобы обновить", "Pull to refresh")
                }
                // This small overlay never changes the website surface, its
                // insets or touch routing. The page remains under the gesture.
                Box(Modifier.align(Alignment.TopCenter)
                    .padding(top = with(density) { topSafe.toDp() } + 12.dp)
                    .offset(y = (28f * pullFraction).dp).size(40.dp)
                    .shadow(3.dp, CircleShape).clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.94f))
                    .testTag("home_page_refresh").semantics { contentDescription = refreshDescription },
                    contentAlignment = Alignment.Center) {
                    if (pageRefreshing) CircularProgressIndicator(Modifier.size(22.dp),
                        color = MaterialTheme.colorScheme.primary, strokeWidth = 2.dp)
                    else Icon(Icons.Outlined.Refresh, null,
                        Modifier.size(24.dp).rotate(180f * pullFraction), tint = MaterialTheme.colorScheme.primary)
                }
            }
            if (!c.fullScreen) {
                Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().imePadding()
                    .windowInsetsPadding(WindowInsets.displayCutout.only(WindowInsetsSides.Horizontal))
                    .padding(bottom = with(density) { menuLiftPx.toDp() })) {
                    visibleMedia?.let { HomeMediaPlayer(activity, it, overview = false,
                        glassFrame = controlsGlass.player, onBoundsChanged = { bounds -> mediaBounds = bounds }) }
                    HomeAddressBar(activity, false, focusSearch, { focusSearch = false }, open,
                        glassFrame = controlsGlass.address, onBoundsChanged = { addressBounds = it },
                        suggestionsEnabled = suggestionsEnabled)
                }
            }
        }
        if (!c.fullScreen) (s.storageError ?: s.recoveryNotice)?.let { warning ->
            Text(warning, Modifier.align(Alignment.TopCenter).fillMaxWidth().statusBarsPadding()
                .background(MaterialTheme.colorScheme.errorContainer).padding(10.dp),
                color = MaterialTheme.colorScheme.onErrorContainer, fontSize = 12.sp)
        }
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
    HomePanel.OVERFLOW -> s.text("Остальные окна", "More windows")
    HomePanel.SETTINGS -> s.text("Настройки", "Settings")
    HomePanel.BOOKMARKS -> s.text("Избранное", "Bookmarks")
    HomePanel.HISTORY -> s.text("История", "History")
    HomePanel.ACCOUNT -> "Mouse ID"
    HomePanel.AVATARS -> s.text("Твой Маус", "Your Mouse")
    HomePanel.PASSWORDS -> s.text("Пароли и логины", "Passwords and logins")
    HomePanel.SYNC -> s.text("Синхронизация", "Sync")
    HomePanel.DOWNLOADS -> s.text("Загрузки", "Downloads")
    HomePanel.SITE -> s.text("Эта страница", "This page")
    HomePanel.CUSTOMIZE -> s.text("Новое окно", "New window")
    HomePanel.APPS -> s.text("Приложения", "Apps")
    HomePanel.SEARCH -> s.text("Поисковая система", "Search engine")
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
                Column(Modifier.weight(1f)) { Text(stateRoomName(s, room), fontSize = 14.sp, fontWeight = FontWeight.Medium); Text("${s.windows.count { !it.privateMode && it.roomId == room.id }} " + s.text("окон", "windows"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp))
            }
        }
        item { TextButton(onClick = { naming = true }, enabled = s.rooms.size < 5 && s.windows.size < 1000, modifier = Modifier.testTag("new_room")) { Icon(Icons.Outlined.Add, null); Spacer(Modifier.width(8.dp)); Text(s.text("Новая комната", "New room")) } }
    }
    if (naming) TextEntryDialog(s.text("Новая комната", "New room"), s.text("Название", "Name"), "", { naming = false }) { name -> s.addRoom(name); activity.controller.activate(); naming = false; open(HomePanel.WINDOWS) }
}

@Composable internal fun WindowsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    val previewOwner = remember { Any() }
    LaunchedEffect(s.profileKey, s.privateMode, s.visibleWindows.take(12).map { Triple(it.id, it.url, it.desktopMode) }) {
        c.observePreviewCards(previewOwner, s.visibleWindows, preload = false)
    }
    DisposableEffect(previewOwner) { onDispose { c.releasePreviewCards(previewOwner) } }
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
        s.rooms.forEachIndexed { index, room -> FilterChip(selected = room.id == s.activeRoomId, onClick = { c.selectRoom(room.id) },
            label = { Text(if (room.id == s.activeRoomId) s.text("Комната ${index + 1}", "Room ${index + 1}") else (index + 1).toString(), fontSize = 12.sp) },
            modifier = Modifier.semantics { contentDescription = stateRoomName(s, room) }) }
    }
    LazyVerticalGrid(columns = GridCells.Adaptive(144.dp), modifier = Modifier.fillMaxWidth().heightIn(max = 450.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 8.dp)) {
        items(s.visibleWindows, key = { it.id }) { w ->
            val selected = w.id == s.activeWindowId
            val preview = c.previewFor(w)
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
    move?.let { w -> GlassAlertDialog(onDismissRequest = { move = null }, title = { Text(s.text("Перенести в комнату", "Move to room")) },
        text = { Column { s.rooms.forEach { room -> TextButton(onClick = { s.moveWindow(w.id, room.id); move = null }) { Text(stateRoomName(s, room)) } } } },
        confirmButton = {}, dismissButton = { TextButton(onClick = { move = null }) { Text(s.text("Отмена", "Cancel")) } }) }
}

@Composable internal fun OverflowWindowsPanel(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    val windows = RoomWindowLayout.from(s.visibleWindows).overflow
    if (windows.isEmpty()) Text(s.text("Все окна помещаются в комнате", "All windows fit in the room"),
        Modifier.padding(vertical = 20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    else LazyColumn(Modifier.fillMaxWidth().heightIn(max = 520.dp).testTag("home_overflow_list"),
        verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
        items(windows, key = { it.id }) { window ->
            val shape = RoundedCornerShape(24.dp)
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape)
                .background(MaterialTheme.colorScheme.surface.copy(alpha = .40f))
                .border(.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .30f), shape)
                .testTag("home_overflow_window_${window.id}")
                .combinedClickable(onClick = { activity.controller.select(window.id); open(HomePanel.NONE) },
                    onLongClick = { open(HomePanel.WINDOWS) })
                .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SiteIcon(activity, window.url, Modifier.size(20.dp))
                Text(window.title.ifBlank { HomeUrls.host(window.url) }, Modifier.weight(1f), fontSize = 14.sp,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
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
    GlassAlertDialog(onDismissRequest = dismiss, title = { Text(title) }, text = { OutlinedTextField(value, { value = it }, singleLine = true, label = { Text(label) }) },
        confirmButton = { TextButton(onClick = { if (value.isNotBlank()) save(value) }) { Text("OK") } }, dismissButton = { TextButton(onClick = dismiss) { Icon(Icons.Outlined.Close, "Close") } })
}

