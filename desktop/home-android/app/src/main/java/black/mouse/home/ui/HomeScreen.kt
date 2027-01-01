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
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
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
import androidx.compose.ui.semantics.clearAndSetSemantics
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

enum class HomePanel { NONE, MENU, ROOMS, WINDOWS, OVERFLOW, SETTINGS, BOOKMARKS, HISTORY, ACCOUNT, AVATARS, PASSWORDS, SYNC, DOWNLOADS, SITE, CUSTOMIZE, APPS, SEARCH, PROTECTION, BACKGROUND_AUDIO, SAVED, UPDATES }

@Composable fun HomeScreen(activity: MainActivity) {
    val state = activity.home; val controller = activity.controller
    val account by activity.account.state.collectAsStateWithLifecycle()
    var panel by remember { mutableStateOf(HomePanel.NONE) }
    val panelHistory = remember { mutableStateListOf<HomePanel>() }
    var avatarOwner by remember { mutableStateOf<String?>(null) }
    var avatarSaving by remember(state.profileKey) { mutableStateOf(false) }
    fun openAvatarPicker(profile: String) {
        if (panel != HomePanel.ACCOUNT || !canEditAvatar(activity, profile)) return
        panelHistory.add(HomePanel.ACCOUNT)
        avatarOwner = profile; panel = HomePanel.AVATARS
    }
    fun closePanel() {
        if (panel == HomePanel.AVATARS && avatarSaving) return
        avatarOwner = null; panelHistory.clear(); panel = HomePanel.NONE
    }
    fun backPanel() {
        if (panel == HomePanel.AVATARS && avatarSaving) return
        if (panelHistory.isNotEmpty()) {
            avatarOwner = null
            panel = panelHistory.removeAt(panelHistory.lastIndex)
        } else closePanel()
    }
    fun openPanel(target: HomePanel, nested: Boolean = false) {
        if (target == HomePanel.NONE) { closePanel(); return }
        if (target in setOf(HomePanel.WINDOWS, HomePanel.ROOMS, HomePanel.OVERFLOW)) {
            controller.captureCurrentPreview(); controller.showOverview(); closePanel(); return
        }
        if (nested && panel != HomePanel.NONE && panel != target) panelHistory.add(panel)
        else if (!nested) panelHistory.clear()
        panel = target
    }
    LaunchedEffect(state.profileKey, state.privateMode, activity.startupLocked, activity.accountReady,
        account.phase, account.accountId, avatarOwner) {
        val owner = avatarOwner
        // The picker belongs to the profile that explicitly opened it.
        if (panel == HomePanel.AVATARS && (owner == null || !canEditAvatar(activity, owner))) {
            avatarOwner = null; panelHistory.clear(); panel = HomePanel.NONE
        }
    }
    LaunchedEffect(activity.openUpdatesRequested, activity.accountReady, activity.startupLocked, state.welcomeComplete) {
        if (activity.openUpdatesRequested && activity.accountReady && !activity.startupLocked && state.welcomeComplete)
            { panelHistory.clear(); panelHistory.add(HomePanel.SETTINGS); panel = HomePanel.UPDATES }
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
            panel != HomePanel.NONE -> backPanel()
            controller.overviewVisible && state.current?.url != HomeUrls.START -> controller.showCurrentPage()
            controller.fullScreen || controller.currentStatus.back -> controller.back()
            state.privateMode -> controller.closePrivate()
        }
    }
    CompositionLocalProvider(androidx.compose.ui.platform.LocalLayoutDirection provides
        if(state.language in setOf("ar","he","ur","fa")) androidx.compose.ui.unit.LayoutDirection.Rtl else androidx.compose.ui.unit.LayoutDirection.Ltr) {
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
                openPanel(target)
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
                    containerColor = MaterialTheme.colorScheme.surface,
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
                    Column(Modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }
                        .then(if (chosen == HomePanel.AVATARS) Modifier.fillMaxHeight(.88f)
                            else if (chosen == HomePanel.WINDOWS || chosen == HomePanel.ROOMS) Modifier.fillMaxHeight().statusBarsPadding()
                            else Modifier.heightIn(max = LocalConfiguration.current.screenHeightDp.dp * .84f))
                        .testTag("home_sheet").padding(horizontal = 16.dp)) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
                            if (panelHistory.isNotEmpty()) IconButton(onClick = { backPanel() },
                                modifier = Modifier.testTag("panel_back"), enabled = !avatarSaving) {
                                Icon(Icons.AutoMirrored.Outlined.ArrowBack, state.text("Назад", "Back"))
                            }
                            Text(panelTitle(chosen, state), Modifier.weight(1f).testTag("panel_title"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            IconButton(onClick = { closePanel() }, Modifier.testTag("panel_close"), enabled = panel != HomePanel.AVATARS || !avatarSaving) { Icon(Icons.Outlined.Close, state.text("Закрыть", "Close")) }
                        }
                        when (chosen) {
                            HomePanel.ROOMS -> Unit
                            HomePanel.WINDOWS -> Unit
                            HomePanel.OVERFLOW -> Unit
                            HomePanel.MENU -> MenuPanel(activity) { openPanel(it, nested = true) }
                            HomePanel.SETTINGS -> SettingsPanel(activity) { openPanel(it, nested = true) }
                            HomePanel.SEARCH -> SearchEnginesPanel(activity) { backPanel() }
                            HomePanel.PROTECTION -> ProtectionPanel(activity)
                            HomePanel.BACKGROUND_AUDIO -> BackgroundAudioPanel(activity)
                            HomePanel.SAVED -> SavedPanel(activity) { openPanel(it, nested = true) }
                            HomePanel.UPDATES -> UpdatesPanel(activity)
                            HomePanel.BOOKMARKS -> SitesPanel(activity, state.bookmarks.toList(), true) { closePanel() }
                            HomePanel.HISTORY -> SitesPanel(activity, state.history.toList(), false) { closePanel() }
                            HomePanel.ACCOUNT -> Column {
                                Button({black.mouse.home.openOwner(activity,state.language)},Modifier.fillMaxWidth()){Text("Mouse ID 1 · Mouse Control")}
                                AccountPanel(activity) {
                                if (it == HomePanel.AVATARS) openAvatarPicker(state.profileKey) else openPanel(it, nested = true)
                            }
                            }
                            HomePanel.AVATARS -> key(state.profileKey) { AvatarPickerPanel(activity,
                                done = { avatarSaving = false; backPanel() },
                                dismiss = { backPanel() }, saving = { avatarSaving = it }, modifier = Modifier.weight(1f)) }
                            HomePanel.PASSWORDS -> PasswordsPanel(activity)
                            HomePanel.SYNC -> SyncPanel(activity)
                            HomePanel.DOWNLOADS -> DownloadsPanel(activity)
                            HomePanel.SITE -> SitePanel(activity,
                                openProtection = { openPanel(HomePanel.PROTECTION, nested = true) }) { closePanel() }
                            HomePanel.CUSTOMIZE -> CustomizePanel(activity)
                            HomePanel.APPS -> AppsPanel(activity) { closePanel() }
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

/**
 * The phone toolbar slides as one opaque layer. Resizing Gecko's SurfaceView
 * every frame would restart its viewport and fixed-element layout on each tick.
 * Reserve space only at rest. During motion the layer travels over the expanded
 * viewport, clipped above the Android navigation area. Reversals keep position.
 */
@Composable private fun PageWithControls(
    modifier: Modifier, session: Any?, visible: Boolean, animate: Boolean,
    observe: (Int) -> Unit, page: @Composable () -> Unit, controls: @Composable () -> Unit
) {
    val target = if (visible) 1f else 0f
    val travel = remember(session, animate) { Animatable(target) }
    LaunchedEffect(travel, visible) {
        if (animate && travel.value != target) {
            travel.animateTo(target, tween(if (visible) 145 else 180, easing = FastOutSlowInEasing))
        } else travel.snapTo(target)
    }
    val mounted by remember(travel) { derivedStateOf { travel.value > 0f } }
    val docked by remember(travel) { derivedStateOf { travel.value >= 1f } }
    Layout(modifier = modifier.clipToBounds(), content = {
        page()
        if (visible || mounted) {
            Box(Modifier.fillMaxWidth()) { controls() }
        }
    }) { children, bounds ->
        val bar = children.getOrNull(1)?.measure(bounds.copy(minHeight = 0))
        val pageHeight = (bounds.maxHeight - if (docked) (bar?.height ?: 0) else 0).coerceAtLeast(0)
        val content = children.first().measure(bounds.copy(minHeight = pageHeight, maxHeight = pageHeight))
        layout(bounds.maxWidth, bounds.maxHeight) {
            content.place(0, 0)
            // Use the measured height even on the first layer update after a
            // reveal. A newly attached graphics layer can still have size zero.
            if (bar != null) bar.placeWithLayer(0, bounds.maxHeight - bar.height) {
                translationY = (1f - travel.value) * bar.height
                if (black.mouse.home.BuildConfig.DEBUG) observe(translationY.toInt())
            }
        }
    }
}

/** The page owns a real rectangle. Native controls never cover its buttons. */
@Composable private fun BrowserChrome(activity: MainActivity, suggestionsEnabled: Boolean, open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    val focus = LocalFocusManager.current
    val keyboardController = LocalSoftwareKeyboardController.current
    val overview = c.overviewVisible || s.current == null || s.current?.url == HomeUrls.START
    var focusSearch by remember(s.profileKey, s.privateMode) { mutableStateOf(false) }
    var addressEditing by remember(s.profileKey, s.activeWindowId, overview) { mutableStateOf(false) }
    val keyboard = WindowInsets.isImeVisible
    val density = LocalDensity.current
    val expectedSession = c.activeSession
    val pageError = c.currentStatus.error
    val pageExposed = !overview && c.ready && c.startupError == null && pageError == null && expectedSession != null
    var pagePullProgress by remember(c.activeSession, s.profileKey, s.privateMode) { mutableFloatStateOf(0f) }
    val pageRefreshing = c.pageRefreshing
    val pagePullAllowed = pageExposed && !c.fullScreen && !keyboard && suggestionsEnabled && !c.currentStatus.loading
    // A sheet can briefly outlive the keyboard while choosing a search engine.
    // Keep the same editor composed so its text and selection survive that route.
    val controlsVisible = !c.fullScreen && (!keyboard || addressEditing || !suggestionsEnabled) &&
        (c.browserControlsVisible || addressEditing || !suggestionsEnabled)
    val pageShown = pageExposed && !c.fullScreen && !s.privateMode
    val mode = LocalConfiguration.current.uiMode
    LaunchedEffect(pageShown, expectedSession, s.current?.url, s.theme, mode) {
        if (pageShown) c.refreshPageEdges()
    }
    val edges = if (pageShown) c.pageEdgeColors else null
    val background = MaterialTheme.colorScheme.background
    val topColor = edges?.let { Color(it.top) } ?: background
    val controlsColor = topColor
    SideEffect {
        activity.pageBarIcons = edges?.let { topColor.prefersDarkInk() to controlsColor.prefersDarkInk() }
    }
    DisposableEffect(activity) { onDispose { activity.pageBarIcons = null } }
    val topSafe = if (c.fullScreen) 0 else maxOf(WindowInsets.statusBars.getTop(density), WindowInsets.displayCutout.getTop(density))
    val bottomSafe = if (keyboard || c.fullScreen) 0 else WindowInsets.navigationBars.getBottom(density)
    // This is a background sibling of the Home/error controls, so it consumes
    // empty-area touches without intercepting their clicks, scrolls or swipes.
    val blockPageTouches = Modifier.pointerInput(Unit) {
        awaitPointerEventScope {
            while (true) awaitPointerEvent().changes.forEach { it.consume() }
        }
    }.clearAndSetSemantics { }
    HomeGlassBackground(homeBackdrop(s), Modifier.fillMaxSize()) {
        // Keep one attached page host across Home and retained-session handoffs.
        // Gecko owns the Surface lifecycle; Home only covers the inactive page.
        Column(Modifier.fillMaxSize().background(controlsColor).imePadding()
                .windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal))
                .then(if (overview) Modifier.clearAndSetSemantics { } else Modifier)) {
                Spacer(Modifier.fillMaxWidth().height(with(density) { topSafe.toDp() }).background(topColor)
                    .testTag("page_top_surface"))
                PageWithControls(Modifier.weight(1f).fillMaxWidth(), expectedSession,
                    visible = controlsVisible && !overview,
                    animate = pageExposed && !c.fullScreen && !keyboard && !addressEditing && suggestionsEnabled,
                    observe = { c.controlsOffsetObserver?.invoke(it) },
                    page = {
                Box(Modifier.fillMaxSize().background(background)
                    .then(if (!overview) Modifier.testTag("home_content") else Modifier)) {
                    AndroidView(factory = { context -> HomeGeckoView(context).apply {
                        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                        isEnabled = false
                        setBrowserInsets(0, 0, 0, 0)
                        c.attachView(this)
                    } }, modifier = Modifier.fillMaxSize().testTag("home_page_surface")
                        .then(if (!pageExposed) Modifier.clearAndSetSemantics { } else Modifier),
                        update = { view ->
                            val newlyPresented = pageExposed && (!view.isEnabled || view.session !== expectedSession)
                            val rebound = view.session !== expectedSession
                            view.sessionCoverColor = background.toArgb()
                            if (rebound) {
                                view.releaseSession()
                                if (expectedSession != null) view.setSession(expectedSession)
                            }
                            if (rebound || view.isEnabled != pageExposed) {
                                view.isEnabled = pageExposed
                                view.isFocusable = pageExposed
                                view.isFocusableInTouchMode = pageExposed
                                view.importantForAccessibility = if (pageExposed) View.IMPORTANT_FOR_ACCESSIBILITY_YES
                                    else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                                if (!pageExposed) { view.clearFocus(); expectedSession?.setFocused(false) }
                                expectedSession?.setActive(pageExposed)
                            }
                            view.onPagePullProgress = { pagePullProgress = it }
                            view.pagePullEnabled = pagePullAllowed
                            if (newlyPresented) view.doOnLayout {
                                view.post {
                                    if (expectedSession != null && view.session === expectedSession &&
                                        c.activeSession === expectedSession && c.visibleBrowserView() === view &&
                                        view.isEnabled && view.isAttachedToWindow && view.isShown && view.hasWindowFocus() &&
                                        view.width > 0 && view.height > 0 && !c.overviewVisible) {
                                        focus.clearFocus(force = true)
                                        keyboardController?.hide()
                                        view.requestFocus()
                                    }
                                }
                            }
                        }, onReset = null, onRelease = { view ->
                            c.detachView(view); view.onPagePullProgress = null; view.releaseSession()
                        })
                    if (!overview && (c.startupError != null || pageError != null || !c.ready)) {
                        Box(Modifier.matchParentSize().background(MaterialTheme.colorScheme.background)) {
                            Box(Modifier.matchParentSize().then(blockPageTouches))
                            when {
                                c.startupError != null -> MessagePage(c.startupError!!, s.text("Повторить", "Retry")) { c.start() }
                                pageError != null -> MessagePage(pageError, s.text("Повторить", "Retry")) { c.retry() }
                                else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                            }
                        }
                    }
                    if (pageExposed && !c.fullScreen && !keyboard && suggestionsEnabled && (pagePullProgress > 0f || pageRefreshing)) {
                        val fraction = if (pageRefreshing) 1f else pagePullProgress.coerceIn(0f, 1f)
                        val description = when {
                            pageRefreshing -> s.text("Обновление страницы", "Refreshing page")
                            pagePullProgress >= 1f -> s.text("Отпусти, чтобы обновить", "Release to refresh")
                            else -> s.text("Потяни, чтобы обновить", "Pull to refresh")
                        }
                        Box(Modifier.align(Alignment.TopCenter).padding(top = 12.dp)
                            .offset(y = (28f * fraction).dp).size(40.dp).shadow(3.dp, CircleShape)
                            .clip(CircleShape).background(MaterialTheme.colorScheme.surface)
                            .testTag("home_page_refresh").semantics { contentDescription = description },
                            contentAlignment = Alignment.Center) {
                            if (pageRefreshing) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                            else Icon(Icons.Outlined.Refresh, null, Modifier.size(24.dp).rotate(180f * fraction))
                        }
                    }
                }
                }) {
                    Column(Modifier.fillMaxWidth().background(controlsColor).testTag("page_controls_surface")) {
                        HomeAddressBar(activity, false, focusSearch, { focusSearch = false }, open,
                            pageFill = edges?.let { controlsColor }, suggestionsEnabled = suggestionsEnabled,
                            onEditingChanged = { addressEditing = it; if (it) c.showBrowserControls() })
                    }
                }
                Spacer(Modifier.fillMaxWidth().height(with(density) { bottomSafe.toDp() }).background(controlsColor)
                    .testTag("page_bottom_surface"))
        }
        if (overview) {
            // The native page stays attached underneath, with no pointer or
            // accessibility access. The solid fill covers it before Home draws.
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).background(homeBackdrop(s))) {
                Box(Modifier.matchParentSize().then(blockPageTouches))
                Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().displayCutoutPadding()) {
                    // Only the single blank private window is a start page. Existing
                    // private pages must remain reachable when returning to Home.
                    val privateStart = s.privateMode && s.current?.url == HomeUrls.START && s.visibleWindows.size == 1
                    if (!c.fullScreen && !keyboard) {
                        HomeHeader(activity, true, attachToRooms = !s.privateMode, open = open)
                        if (!privateStart) HomeRoomStrip(activity, open)
                    }
                    Box(Modifier.weight(1f).fillMaxWidth().testTag("home_content")) {
                        if (privateStart) PrivateStartArtwork()
                        else key(s.profileKey, s.privateMode) {
                            HomeOverview(activity, onAdd = { c.newWindow(); focusSearch = true }, open = open,
                                headerDocked = !c.fullScreen && !keyboard && !s.privateMode)
                        }
                    }
                    // Keep the same editor, selection and provider picker while the
                    // IME moves the search row to the bottom of the available space.
                    HomeAddressBar(activity, true, focusSearch, { focusSearch = false }, open,
                        suggestionsEnabled = suggestionsEnabled)
                    if (privateStart && !keyboard) {
                        Box(Modifier.weight(.8f).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                            TextButton(onClick = { focus.clearFocus(); c.closePrivate(); c.showOverview() },
                                modifier = Modifier.testTag("close_private")) {
                                Text(s.text("Закрыть инкогнито", "Close incognito"))
                            }
                        }
                    }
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

@Composable private fun PrivateStartArtwork() {
    BoxWithConstraints(Modifier.fillMaxSize().testTag("home_private_start"), contentAlignment = Alignment.BottomCenter) {
        // Preserve the desktop mascot's 47:64 artwork. The editor is measured
        // first, so even landscape with a tall keyboard can use the whole row.
        val height = minOf(128.dp, maxWidth * .4f, maxHeight * .8f)
        if (height >= 24.dp) {
            val dark = MaterialTheme.colorScheme.background.luminance() < .5f
            Image(painterResource(if (dark) R.drawable.home_private_mouse else R.drawable.home_private_mouse_light),
                contentDescription = null, contentScale = ContentScale.Fit,
                modifier = Modifier.padding(bottom = minOf(16.dp, maxHeight * .1f))
                    .size(height * (47f / 64f), height).testTag("home_private_mascot"))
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
    HomePanel.MENU -> s.text("Настройки страницы", "Page settings")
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
    HomePanel.CUSTOMIZE -> s.text("Оформление и язык", "Appearance and language")
    HomePanel.APPS -> "Mouse Store"
    HomePanel.SEARCH -> s.text("Поисковая система", "Search engine")
    HomePanel.PROTECTION -> s.text("Защита сайтов", "Site protection")
    HomePanel.BACKGROUND_AUDIO -> s.text("Музыка в фоне", "Background audio")
    HomePanel.SAVED -> s.text("Сохранённое", "Saved")
    HomePanel.UPDATES -> s.text("Обновление Mouse", "Mouse updates")
    else -> s.text("Меню", "Menu")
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

