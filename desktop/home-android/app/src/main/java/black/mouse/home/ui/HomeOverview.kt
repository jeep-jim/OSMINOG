@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
package black.mouse.home.ui

import android.view.accessibility.AccessibilityEvent
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.semantics.stateDescription
import android.graphics.Rect
import kotlin.math.roundToInt
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.ViewConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.R
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import black.mouse.home.model.SearchEngines
import black.mouse.home.model.RoomWindowLayout
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.isActive

private fun homeAccent(background: String, dark: Boolean): Color = when (background) {
    "sea" -> if (dark) Color(0xFFADD1D8) else Color(0xFF3D606A)
    "aurora" -> if (dark) Color(0xFFB5C9E8) else Color(0xFF465976)
    "plain" -> if (dark) Color(0xFFB8B8BB) else Color(0xFF565967)
    else -> if (dark) Color(0xFFD1C5DF) else Color(0xFF665D6A)
}

/** Owner's center reference: five tools, rooms, twelve window slots, bottom search. */
@Composable internal fun HomeHeader(activity: MainActivity, overview: Boolean, attachToRooms: Boolean = false,
    open: (HomePanel) -> Unit) {
    val s = activity.home; val c = activity.controller
    val account by activity.account.state.collectAsStateWithLifecycle()
    val focus = LocalFocusManager.current
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val background = if (s.privateMode) "plain" else s.background
    val iconInk = homeAccent(background, dark)
    // The Figma gear has a baked-in peak alpha of 128. Normalize its opacity
    // while preserving its original edge coverage and the shared theme color.
    val settingsColor = remember(iconInk) {
        ColorFilter.colorMatrix(ColorMatrix(floatArrayOf(
            0f, 0f, 0f, 0f, iconInk.red * 255f,
            0f, 0f, 0f, 0f, iconInk.green * 255f,
            0f, 0f, 0f, 0f, iconInk.blue * 255f,
            0f, 0f, 0f, 255f / 128f, 0f
        )))
    }
    val caption = if (s.privateMode) s.text("Инкогнито", "Incognito")
        else if (account.phase == "authenticated" && account.accountId != null) "id: ${account.accountId}" else "Mouse ID"
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        // Mouse3 moves only the central Home action and the attached room strip.
        // The other four tools retain their original vertical position.
        val dockDrop = if (attachToRooms) maxWidth * (20f / 1080f) else 0.dp
        val captionGapAdjustment = if (attachToRooms) maxWidth / 1080f else 0.dp
        val height = (if (LocalConfiguration.current.fontScale > 1.3f) 84.dp else if (attachToRooms) 62.dp else 72.dp) + dockDrop
        Row(Modifier.fillMaxWidth().height(height).testTag("home_toolbar")
            .padding(horizontal = 12.dp, vertical = if (attachToRooms) 0.dp else 6.dp),
            verticalAlignment = Alignment.CenterVertically) {
            HeaderAction(caption, caption, "home_account", mutedInk = iconInk, docked = attachToRooms, dockDrop = dockDrop,
                onClick = { if (!s.privateMode) open(HomePanel.ACCOUNT) }, enabled = !s.privateMode) {
                ProfileAvatar(activity, Modifier.size(30.dp), defaultTint = iconInk)
            }
            HeaderAction(s.text("Флэш", "Flash"), s.text("Флэш", "Flash"), "home_quick_flash", mutedInk = iconInk, enabled = !s.privateMode, docked = attachToRooms, dockDrop = dockDrop,
                onClick = { open(HomePanel.NONE); activity.openFlash() }) {
                Image(painterResource(R.drawable.home_flash_figma), null, Modifier.size(28.dp),
                    colorFilter = ColorFilter.tint(iconInk), alpha = if (s.privateMode) .38f else 1f)
            }
            HeaderAction(s.text("Дом", "Home"), s.text("Дом — обзор окон", "Home — window overview"), "home_burrow", mutedInk = iconInk, isSelected = overview, labelAbove = true, docked = attachToRooms,
                captionGapAdjustment = captionGapAdjustment,
                onClick = { focus.clearFocus(); c.showOverview(); open(HomePanel.NONE) }) { BurrowIcon(tint = iconInk) }
            HeaderAction(s.text("Настройки", "Settings"), s.text("Настройки", "Settings"), "home_settings", mutedInk = iconInk, docked = attachToRooms, dockDrop = dockDrop,
                onClick = { open(HomePanel.SETTINGS) }) {
                Image(painterResource(R.drawable.home_settings_figma), null, Modifier.size(28.dp), colorFilter = settingsColor)
            }
            HeaderAction(s.text("Свет", "Light"), s.text("Сменить тему", "Change theme"), "home_quick_theme", mutedInk = iconInk, docked = attachToRooms, dockDrop = dockDrop,
                onClick = { s.chooseTheme(if (dark) "light" else "dark") }, onLongClick = { open(HomePanel.SETTINGS) }) {
                Image(painterResource(R.drawable.home_theme_figma), null, Modifier.size(28.dp), colorFilter = ColorFilter.tint(iconInk))
            }
        }
    }
}

@Composable private fun RowScope.HeaderAction(label: String, description: String, tag: String, mutedInk: Color, enabled: Boolean = true,
    isSelected: Boolean = false, labelAbove: Boolean = false, docked: Boolean = false,
    dockDrop: Dp = 0.dp, captionGapAdjustment: Dp = 0.dp,
    onClick: () -> Unit, onLongClick: (() -> Unit)? = null, icon: @Composable () -> Unit) {
    Column(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(14.dp)).testTag(tag)
        .semantics(mergeDescendants = true) { contentDescription = description; selected = isSelected }
        .combinedClickable(enabled = enabled, role = Role.Button, onClick = onClick, onLongClick = onLongClick)
        .padding(bottom = dockDrop),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = if (docked) Arrangement.Bottom else Arrangement.Center) {
        val dark = MaterialTheme.colorScheme.background.luminance() < .3f
        val captionInk = if (dark) {
            if (isSelected) MaterialTheme.colorScheme.onSurface else mutedInk
        } else if (isSelected) Color(0xFF525151) else mutedInk
        val caption: @Composable () -> Unit = {
            Text(label, Modifier.testTag("${tag}_label"),
                color = captionInk.copy(alpha = if (enabled) 1f else .38f),
                fontSize = 11.sp, lineHeight = 14.sp, fontWeight = if (labelAbove) FontWeight.Bold else FontWeight.Normal,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (labelAbove) { caption(); Spacer(Modifier.height(if (docked) (10.dp - captionGapAdjustment).coerceAtLeast(0.dp) else 3.dp)) }
        // The original burrow's base meets the authored line directly. Other
        // tools retain their icon/caption order and the same caption baseline.
        Box(Modifier.height(if (docked && labelAbove) 26.dp else 30.dp).testTag("${tag}_icon"),
            contentAlignment = Alignment.Center) { icon() }
        if (!labelAbove) { Spacer(Modifier.height(4.dp)); caption() }
        if (docked && !labelAbove) Spacer(Modifier.height(2.dp))
    }
}

@Composable internal fun HomeRoomStrip(activity: MainActivity, open: (HomePanel) -> Unit) {
    val s = activity.home
    val focus = LocalFocusManager.current
    if (s.privateMode) {
        Row(Modifier.fillMaxWidth().height(48.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(s.text("Окна инкогнито", "Incognito windows"), Modifier.weight(1f), fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            TextButton({ activity.controller.closePrivate(); activity.controller.showOverview() }, Modifier.testTag("close_private")) { Text(s.text("Закрыть все", "Close all"), fontSize = 12.sp) }
        }
        return
    }
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val mutedInk = homeAccent(s.background, dark)
    val fontScale = LocalConfiguration.current.fontScale
    val density = LocalDensity.current
    val textMeasurer = rememberTextMeasurer()
    val selectedLabel = s.text("Комната ${s.rooms.indexOfFirst { it.id == s.activeRoomId }.coerceAtLeast(0) + 1}",
        "Room ${s.rooms.indexOfFirst { it.id == s.activeRoomId }.coerceAtLeast(0) + 1}")
    val labelStyle = LocalTextStyle.current.copy(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Bold)
    val measuredLabel = textMeasurer.measure(AnnotatedString(selectedLabel), labelStyle, softWrap = false, maxLines = 1)
    val labelWidth = with(density) { measuredLabel.size.width.toDp() }
    val labelHeight = with(density) { measuredLabel.size.height.toDp() }
    val activeRoomRequester = remember { BringIntoViewRequester() }
    BoxWithConstraints(Modifier.fillMaxWidth().testTag("home_rooms_strip")) {
        // Mouse3(1).fig, local nodes2004:2/2006:4, normalized to the1080-wide
        // Home background. The one-unit round stroke bridges burrow and capsule.
        val left = maxWidth * (53f / 1080f)
        val right = maxWidth * (51f / 1080f)
        val capsuleWidth = maxWidth - left - right
        val bridgeHeight = (maxWidth / 1080f).coerceAtLeast(with(density) { 1.toDp() })
        val capsuleHeight = (maxWidth * (120f / 1080f)).coerceAtLeast(48.dp)
            .coerceAtLeast((labelHeight + 16.dp) * 1.5f)
        val pillSize = capsuleHeight * (80f / 120f)
        val gap = 4.dp
        // Measure the real localized caption: its room number must never be
        // clipped when Android text scaling or a longer translation is used.
        val selectedWidth = (pillSize * (180f / 80f)).coerceAtLeast(labelWidth + 12.dp)
        val width = ((capsuleWidth - selectedWidth - gap * 4) / 4).coerceAtLeast(48.dp)
        // Owner's later screenshot sets all four outer corners to 40 Figma units.
        val capsuleRadius = maxWidth * (40f / 1080f)
        val shape = RoundedCornerShape(capsuleRadius)
        LaunchedEffect(s.activeRoomId, maxWidth, fontScale, selectedLabel) { activeRoomRequester.bringIntoView() }
        Column(Modifier.fillMaxWidth().padding(start = left, end = right)) {
          Spacer(Modifier.fillMaxWidth().height(bridgeHeight).testTag("home_rooms_gradient").drawBehind {
              val edge = mutedInk.copy(alpha = 0f)
              val brush = Brush.horizontalGradient(0f to edge, .45f to mutedInk, .55f to mutedInk, 1f to edge)
              drawLine(brush, Offset(size.height / 2, size.height / 2),
                  Offset(size.width - size.height / 2, size.height / 2),
                  strokeWidth = size.height, cap = StrokeCap.Round)
          })
          Box(Modifier.fillMaxWidth().height(capsuleHeight).testTag("home_rooms_capsule").clip(shape)
              .homeMaterialGlass(capsuleRadius)) {
          Row(Modifier.horizontalScroll(rememberScrollState()).height(capsuleHeight), horizontalArrangement = Arrangement.spacedBy(gap),
            verticalAlignment = Alignment.CenterVertically) {
            // Existing room names/IDs stay intact. This strip creates a missing
            // room only after its explicit tap; pager prefetch never creates one.
            repeat(maxOf(5, s.rooms.size)) { index ->
                val room = s.rooms.getOrNull(index)
                val name = room?.let { stateRoomName(s, it) } ?: s.text("Комната ${index + 1}", "Room ${index + 1}")
                val active = room?.id == s.activeRoomId
                // The compact strip follows the owner's numeric room labels.
                // Stored/custom names remain in room management and accessibility.
                val label = if (active) s.text("Комната ${index + 1}", "Room ${index + 1}") else (index + 1).toString()
                Box(Modifier.width(if (active) selectedWidth else width).height(capsuleHeight).testTag("home_room_$index")
                    .then(if (active) Modifier.bringIntoViewRequester(activeRoomRequester) else Modifier)
                    .semantics(mergeDescendants = true) { contentDescription = name; selected = active }
                    .combinedClickable(role = Role.Tab,
                        enabled = room != null || (s.rooms.size < 5 && s.windows.size + index + 1 - s.rooms.size <= 1000),
                        onClick = {
                            focus.clearFocus()
                            selectHomeRoom(activity, index)
                        }), contentAlignment = Alignment.Center) {
                    // All five Mouse3 rooms, including the selected one, have
                    // the same ten-percent white fill and individual glass.
                    Box(Modifier.width(if (active) selectedWidth else pillSize).height(pillSize)
                        .clip(RoundedCornerShape(pillSize * (30f / 80f)))
                        .homeMaterialGlass(pillSize * (30f / 80f), nested = true)
                        .testTag("home_room_material_$index").padding(horizontal = 6.dp),
                        contentAlignment = Alignment.Center) {
                        // Use the same paragraph layout for sizing, drawing and accessibility.
                        // Compose's String fast path reconstructs semantics with the wider pill
                        // constraints, so its reported overflow can differ from the drawn caption.
                        Text(AnnotatedString(label), Modifier.testTag("home_room_label_$index"), style = labelStyle,
                            color = if (dark) {
                                if (active) MaterialTheme.colorScheme.onSurface else mutedInk
                            } else if (active) Color(0xFF525151) else mutedInk,
                            softWrap = false, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
          }
          }
        }
    }
}

private val roomHintHeight = 24.dp

@Composable internal fun HomeOverview(activity: MainActivity, onAdd: () -> Unit, open: (HomePanel) -> Unit,
    headerDocked: Boolean = false) {
    val s = activity.home
    val focus = LocalFocusManager.current
    Column(Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().testTag("home_grid")) {
            // The 976-unit grid and room capsule share their outer edges. Arrows
            // are painted over this viewport and consume no tile width.
            val left = maxWidth * (53f / 1080f)
            val right = maxWidth * (51f / 1080f)
            val gap = maxWidth * (38f / 1080f)
            val topInset = if (headerDocked) maxWidth * (48f / 1080f) else gap
            val radius = maxWidth * (40f / 1080f)
            val tileWidth = (maxWidth - left - right - gap * 2) / 3
            // Use the same integer-pixel spacing as LazyVerticalGrid. The cards
            // have a maximum aspect ratio, so tall screens have spare space
            // below row four. Center the hints on the cards, not the viewport.
            val density = LocalDensity.current
            val gridHeightPx = constraints.maxHeight
            val tileHeight = with(density) {
                val available = gridHeightPx - topInset.roundToPx() - gap.roundToPx() * 3 - roomHintHeight.roundToPx()
                (available / 4).toDp().coerceAtLeast(tileWidth * 1.10f).coerceAtMost(tileWidth * (350f / 300f))
            }
            val hintBand = with(density) {
                val fourRows = tileHeight.roundToPx() * 4 + gap.roundToPx() * 3
                (gridHeightPx - topInset.roundToPx() - fourRows).toDp().coerceAtLeast(roomHintHeight)
            }
            if (s.privateMode) {
                HomeRoomGrid(activity, s.visibleWindows, true, left, right, topInset, gap, tileHeight, hintBand, radius, onAdd, open)
            } else {
                val activeIndex = s.rooms.indexOfFirst { it.id == s.activeRoomId }.coerceAtLeast(0)
                val pager = rememberPagerState(initialPage = activeIndex, pageCount = { maxOf(5, s.rooms.size) })
                // A room-strip tap is already an explicit selection. Synchronize
                // the viewport without creating any prefetched room or window.
                LaunchedEffect(activeIndex) {
                    if (pager.settledPage != activeIndex) pager.scrollToPage(activeIndex)
                }
                LaunchedEffect(pager) {
                    snapshotFlow { pager.settledPage }.drop(1).collect { index ->
                        val selectedIndex = s.rooms.indexOfFirst { it.id == s.activeRoomId }.coerceAtLeast(0)
                        if (index != selectedIndex) {
                            focus.clearFocus()
                            // Only a settled swipe reaches this mutation. Merely
                            // composing the adjacent page leaves stored data alone.
                            if (!selectHomeRoom(activity, index)) pager.scrollToPage(selectedIndex)
                        }
                    }
                }
                HorizontalPager(state = pager, modifier = Modifier.fillMaxSize().testTag("home_rooms_pager"),
                    key = { index -> s.rooms.getOrNull(index)?.id ?: "pending_room_$index" }) { index ->
                    val room = s.rooms.getOrNull(index)
                    val windows = room?.let { existing -> s.windows.filter { !it.privateMode && it.roomId == existing.id } }
                        ?: emptyList()
                    Box(Modifier.fillMaxSize().testTag("home_room_page_$index")) {
                        HomeRoomGrid(activity, windows, index == activeIndex, left, right, topInset, gap, tileHeight, hintBand, radius,
                            onAdd = { if (selectHomeRoom(activity, index)) onAdd() },
                            open = { panel -> if (selectHomeRoom(activity, index)) open(panel) })
                    }
                }
                val arrowTop = with(density) {
                    val middle = topInset.roundToPx() + 2 * tileHeight.roundToPx() + 1.5f * gap.roundToPx()
                    val h = roomHintHeight.roundToPx()
                    // A keyboard or landscape mode can leave fewer than two
                    // rows visible. Keep the swipe hints within that viewport.
                    val center = if (middle + h / 2f <= gridHeightPx - h) middle else gridHeightPx / 2f
                    (center - h / 2f).coerceAtLeast(0f).toDp()
                }
                RoomArrow(previous = true, enabled = activeIndex > 0,
                    modifier = Modifier.align(Alignment.TopStart).width(left).offset(y = arrowTop))
                RoomArrow(previous = false,
                    enabled = activeIndex + 1 < s.rooms.size || (activeIndex < 4 && s.rooms.size < 5 && s.windows.size < 1000),
                    modifier = Modifier.align(Alignment.TopEnd).width(right).offset(y = arrowTop))
            }
        }

    }
}

// Unlike the stationary header, scrolling cards have no need for sampled
// glass bitmaps. A solid fill also keeps white previews distinct on light walls.
private fun Modifier.windowCard(radius: Dp, dark: Boolean, occupied: Boolean, active: Boolean = false): Modifier {
    val shape = RoundedCornerShape(radius)
    val fill = when {
        dark -> if (occupied) Color(0xFF393B43) else Color(0xFF303239)
        active -> Color(0xFFD8E0F7)
        occupied -> Color(0xFFF4F6FD)
        else -> Color(0xFFDCE3F0)
    }
    val outline = when {
        active -> if (dark) Color(0xFFBCB3EA) else Color(0xFF66639A)
        dark -> Color(0xFF535560)
        else -> Color(0xFF929DB6)
    }
    return clip(shape).background(fill).border(if (active) 1.5.dp else 1.dp, outline, shape)
}

@Composable private fun BoxScope.HomeRoomGrid(activity: MainActivity, roomWindows: List<HomeWindow>, currentPage: Boolean,
    left: Dp, right: Dp, topInset: Dp, gap: Dp, tileHeight: Dp, hintBand: Dp, radius: Dp,
    onAdd: () -> Unit, open: (HomePanel) -> Unit) {
    val s = activity.home
    val layout = remember(roomWindows) { RoomWindowLayout.from(roomWindows) }
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val addInk = if (dark) Color(0xFFE5E7F2) else Color(0xFF424F6F)
    val gridState = rememberLazyGridState()
    val previewOwner = remember { Any() }
    val previewWindows by remember(roomWindows, gridState) { derivedStateOf {
        val visibleIds = gridState.layoutInfo.visibleItemsInfo.map { it.key }.toSet()
        roomWindows.filter { it.id in visibleIds }.ifEmpty { layout.tiles }.take(12)
    } }
    LaunchedEffect(currentPage, s.profileKey, s.privateMode, previewWindows.map { Triple(it.id, it.url, it.desktopMode) }) {
        if (currentPage) activity.controller.observePreviewCards(previewOwner, previewWindows)
        else activity.controller.releasePreviewCards(previewOwner)
    }
    DisposableEffect(previewOwner) { onDispose { activity.controller.releasePreviewCards(previewOwner) } }
    val focus = LocalFocusManager.current
    val host = LocalView.current
    val itemViewConfiguration = LocalViewConfiguration.current
    val viewportViewConfiguration = remember(itemViewConfiguration) {
        object : ViewConfiguration by itemViewConfiguration { override val minimumTouchTargetSize = DpSize.Zero }
    }
    LaunchedEffect(gridState, host, currentPage) {
        var announcedPosition: Pair<Int, Int>? = null
        snapshotFlow { Triple(gridState.firstVisibleItemIndex, gridState.firstVisibleItemScrollOffset, gridState.isScrollInProgress) }
            .filter { !it.third }.collect { (index, offset, _) ->
                val position = index to offset
                if (currentPage && announcedPosition != null && announcedPosition != position) host.post {
                    if (isActive && host.isAttachedToWindow && host.isShown && host.hasWindowFocus() &&
                        !gridState.isScrollInProgress && gridState.firstVisibleItemIndex == index &&
                        gridState.firstVisibleItemScrollOffset == offset) {
                        host.parent?.notifySubtreeAccessibilityStateChanged(host, host, AccessibilityEvent.CONTENT_CHANGE_TYPE_SUBTREE)
                    }
                }
                announcedPosition = position
            }
    }
    // Only the viewport clamps expanded touch bounds. Each visible item keeps
    // Android's normal touch target; narrow/keyboard layouts can scroll vertically.
    CompositionLocalProvider(LocalViewConfiguration provides viewportViewConfiguration) {
        LazyVerticalGrid(columns = GridCells.Fixed(3), state = gridState,
            modifier = Modifier.fillMaxSize().padding(start = left, end = right, top = topInset, bottom = hintBand).clipToBounds()
                .currentPageTag(currentPage, "home_grid_viewport"),
            horizontalArrangement = Arrangement.spacedBy(gap), verticalArrangement = Arrangement.spacedBy(gap)) {
            items(RoomWindowLayout.CAPACITY, key = { index -> if (index == 0 && layout.showAddTile) "add"
                else layout.tiles.getOrNull(index - if (layout.showAddTile) 1 else 0)?.id ?: "empty_$index" }) { index ->
                CompositionLocalProvider(LocalViewConfiguration provides itemViewConfiguration) {
                    val window = layout.tiles.getOrNull(index - if (layout.showAddTile) 1 else 0)
                    Box(Modifier.fillMaxWidth().height(tileHeight).currentPageTag(currentPage, "home_grid_slot_$index")) {
                        if (window != null) HomeWindowTile(activity, window, radius, currentPage,
                            onClick = { focus.clearFocus(); activity.controller.select(window.id) },
                            onLongClick = {})
                        else {
                            val first = index == 0 && layout.showAddTile
                            Box(Modifier.fillMaxSize().windowCard(radius, dark, occupied = false)
                                .currentPageTag(currentPage, if (first) "home_grid_add" else "home_grid_empty_$index")
                                .semantics { contentDescription = s.text("Новое окно", "New window") }
                                .combinedClickable(role = Role.Button, enabled = currentPage && s.windows.size < 1000, onClick = onAdd),
                                contentAlignment = Alignment.Center) {
                                if (first) Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Image(painterResource(R.drawable.home_add_window_figma), null, Modifier.size(30.dp), colorFilter = ColorFilter.tint(addInk))
                                    Text(s.text("Окно", "Window"), fontSize = 11.sp, lineHeight = 14.sp,
                                        fontWeight = FontWeight.SemiBold, color = addInk)
                                }
                            }
                        }
                    }
                }
            }
            if (!s.privateMode) {
                item(key = "mouse_store", span = { GridItemSpan(3) }) {
                    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Mouse Store", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                        TextButton({ open(HomePanel.APPS) }, enabled = currentPage) {
                            Text(s.text("Все приложения", "All apps"))
                        }
                    }
                }
                items(s.webApps.toList(), key = { "tool_" + it.id }) { tool ->
                    FilledTonalButton(onClick = {
                        if (currentPage && !s.privateMode) activity.controller.open(tool.startUrl, true, false)
                    }, enabled = currentPage, modifier = Modifier.fillMaxWidth().height(92.dp),
                        shape = RoundedCornerShape(18.dp), contentPadding = PaddingValues(5.dp)) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            SiteIcon(activity, tool.startUrl, Modifier.size(25.dp), tint = addInk)
                            Spacer(Modifier.height(6.dp))
                            Text(tool.name, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                        }
                    }
                }
                item(key = "store_add") {
                    OutlinedButton({ open(HomePanel.APPS) }, enabled = currentPage,
                        modifier = Modifier.fillMaxWidth().height(92.dp), shape = RoundedCornerShape(18.dp)) {
                        Icon(Icons.Outlined.Add, s.text("Добавить приложение", "Add app"))
                    }
                }
            }
            if (layout.overflow.isNotEmpty()) {
                item(key = "overflow_hint", span = { GridItemSpan(3) }) {
                    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).testTag("home_overflow"),
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(s.text("Остальные окна", "More windows"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                items(layout.overflow, key = { it.id }) { window ->
                    Box(Modifier.fillMaxWidth().height(tileHeight).currentPageTag(currentPage, "home_overflow_window_${window.id}")) {
                        HomeWindowTile(activity, window, radius, currentPage,
                            onClick = { focus.clearFocus(); activity.controller.select(window.id) }, onLongClick = {})
                    }
                }
            }
        }
    }
    // The hint lives in the gap below the viewport. A full, stationary page
    // gets a muted chevron like a boundary room; reaching the end hides it.
    val moreBelow = gridState.canScrollForward
    val fullPage = layout.tiles.size == RoomWindowLayout.CAPACITY && layout.overflow.isEmpty()
    if (moreBelow || (fullPage && !gridState.canScrollBackward)) {
        Box(Modifier.align(Alignment.BottomCenter).height(hintBand), contentAlignment = Alignment.Center) {
            val ink = homeAccent(if (s.privateMode) "plain" else s.background, dark)
            Icon(Icons.Outlined.KeyboardArrowDown, null,
                Modifier.size(roomHintHeight).currentPageTag(currentPage, "home_room_down"),
                tint = if (moreBelow) ink else ink.copy(alpha = .45f))
        }
    }
}

private fun Modifier.currentPageTag(current: Boolean, tag: String): Modifier = if (current) testTag(tag) else this

private fun selectHomeRoom(activity: MainActivity, index: Int): Boolean {
    val state = activity.home
    // Existing/synced profiles may own more than five rooms. Creation stays
    // capped at five and never discards their rooms, windows, IDs or URLs.
    val missing = (index + 1 - state.rooms.size).coerceAtLeast(0)
    if (index < 0 || state.privateMode || (missing > 0 && index >= 5) || state.windows.size + missing > 1000) return false
    while (state.rooms.size <= index && state.rooms.size < 5)
        state.addRoom(state.text("Комната ${state.rooms.size + 1}", "Room ${state.rooms.size + 1}"))
    val room = state.rooms.getOrNull(index) ?: return false
    activity.controller.selectRoom(room.id)
    activity.controller.showOverview()
    return state.activeRoomId == room.id
}

@Composable private fun RoomArrow(previous: Boolean, enabled: Boolean, modifier: Modifier) {
    // A visual hint, not a control: no click handler, touch target or button role.
    Box(modifier.height(roomHintHeight).testTag(if (previous) "home_room_previous" else "home_room_next"),
        contentAlignment = Alignment.Center) {
        Image(painterResource(if (previous) R.drawable.home_chevron_left_figma else R.drawable.home_chevron_right_figma), null,
            Modifier.requiredSize(22.dp), alpha = if (enabled) 1f else .3f,
            colorFilter = ColorFilter.tint(MaterialTheme.colorScheme.onSurface))
    }
}

@Composable private fun HomeWindowTile(activity: MainActivity, window: HomeWindow, radius: Dp, currentPage: Boolean,
    onClick: () -> Unit, onLongClick: () -> Unit) {
    var actions by remember(window.id) { mutableStateOf(false) }
    var moving by remember(window.id) { mutableStateOf(false) }
    val preview = activity.controller.previewFor(window)
    val active = window.id == activity.home.activeWindowId
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val title = window.title.ifBlank { HomeUrls.host(window.url) }
    Column(Modifier.fillMaxSize().windowCard(radius, dark, occupied = true, active = active)
        .currentPageTag(currentPage, "home_grid_window_${window.id}")
        .semantics(mergeDescendants = true) { contentDescription = title; selected = active }
        .combinedClickable(role = Role.Button, enabled = currentPage, onClick = onClick, onLongClick = { actions = true })) {
        DropdownMenu(expanded = actions, onDismissRequest = { actions = false }) {
            DropdownMenuItem(text = { Text(activity.home.text("Закрыть окно", "Close window")) },
                onClick = { actions = false; activity.controller.close(window.id); activity.controller.showOverview() },
                leadingIcon = { Icon(Icons.Outlined.Close, null) }, modifier = Modifier.testTag("close_window_${window.id}"))
            if (!window.privateMode) DropdownMenuItem(text = { Text(activity.home.text("Перенести в комнату", "Move to room")) },
                onClick = { actions = false; moving = true }, leadingIcon = { Icon(Icons.Outlined.DriveFileMove, null) })
        }
        if (moving) AlertDialog(onDismissRequest = { moving = false },
            title = { Text(activity.home.text("Перенести в комнату", "Move to room")) },
            text = { Column { activity.home.rooms.forEach { room ->
                TextButton(onClick = { activity.home.moveWindow(window.id, room.id); moving = false }) { Text(stateRoomName(activity.home, room)) }
            } } }, confirmButton = {}, dismissButton = { TextButton(onClick = { moving = false }) { Text(activity.home.text("Отмена", "Cancel")) } })
        Row(Modifier.fillMaxWidth().heightIn(min = 24.dp).padding(horizontal = 8.dp)
            .currentPageTag(currentPage, "home_grid_title_${window.id}"),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            SiteIcon(activity, window.url, Modifier.size(12.dp))
            Text(title, color = if (dark) MaterialTheme.colorScheme.onSurface else Color(0xFF293149),
                fontSize = 10.sp, lineHeight = 13.sp, fontWeight = FontWeight.Bold,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Box(Modifier.weight(1f).fillMaxWidth().padding(start = 4.dp, end = 4.dp, bottom = 4.dp)
            .clip(RoundedCornerShape((radius - 4.dp).coerceAtLeast(0.dp)))
            .background(if (dark) Color(0xFF2B2D34) else Color(0xFFE3E8F3))
            .currentPageTag(currentPage, "home_grid_preview_${window.id}"), contentAlignment = Alignment.Center) {
            if (preview != null) Image(preview.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter)
            else SiteIcon(activity, window.url, Modifier.size(28.dp))
        }
    }
}

@Composable internal fun HomeAddressBar(activity: MainActivity, overview: Boolean, focusRequest: Boolean,
    onFocusRequestConsumed: () -> Unit, open: (HomePanel) -> Unit,
    glassFrame: PageGlass? = null, onBoundsChanged: (Rect) -> Unit = {}, suggestionsEnabled: Boolean = true,
    pageFill: Color? = null, onEditingChanged: (Boolean) -> Unit = {}) {
    val s = activity.home; val c = activity.controller; val page = s.current
    val returnPage = page?.takeIf { overview && c.returnWindowId == it.id &&
        it.privateMode == s.privateMode && (it.privateMode || it.roomId == s.activeRoomId) &&
        it.url != HomeUrls.START }
    val returnUrl = remember(returnPage?.url) {
        returnPage?.url?.let { if (HomeUrls.safeToRemember(it)) it else HomeUrls.origin(it).orEmpty() }.orEmpty()
    }
    var editor by remember(s.profileKey, page?.id) { mutableStateOf(TextFieldValue(returnUrl)) }
    var userEdited by remember(s.profileKey, page?.id) { mutableStateOf(false) }
    var resumeAfterProvider by remember(s.profileKey, page?.id) { mutableStateOf(false) }
    var preserveEditorOnNextFocus by remember(s.profileKey, page?.id) { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    var normalBeforePrivate by remember(s.profileKey) { mutableStateOf(s.current?.takeUnless { it.privateMode }?.id) }
    var privateBeforeNormal by remember(s.profileKey) { mutableStateOf(s.current?.takeIf { it.privateMode }?.id) }
    val backdrop = glassFrame
    val requester = remember { FocusRequester() }
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    // Mix once against the opaque footer, then choose the higher-contrast
    // ink for the resulting field and both buttons, independently of Home.
    val controlFill = if (pageFill != null) {
        val overlay = if (pageFill.prefersDarkInk()) Color.Black.copy(alpha = .08f) else Color.White.copy(alpha = .11f)
        overlay.compositeOver(pageFill)
    } else if (MaterialTheme.colorScheme.background.luminance() < .5f) Color(0xFF393A42) else Color(0xFFE7E8ED)
    val ink = if (pageFill == null) MaterialTheme.colorScheme.onSurface
        else if (controlFill.prefersDarkInk()) Color.Black else Color.White
    val circle = Modifier.size(48.dp).clip(CircleShape).background(controlFill)
    val placeholderInk = if (overview) MaterialTheme.colorScheme.onSurfaceVariant
        else if (pageFill != null) ink else ink.copy(alpha = .65f)
    val editingInk = if (overview) MaterialTheme.colorScheme.primary else ink
    val engines = SearchEngines.choices(s.ru)
    val providerName = engines.firstOrNull { it.first == s.searchEngine }?.second ?: "Google"
    LaunchedEffect(page?.id, page?.url, overview, focused, s.profileKey, returnUrl) {
        if (!focused && !resumeAfterProvider) {
            val text = if (overview) returnUrl else page?.url?.takeUnless { it == HomeUrls.START }?.let { HomeUrls.host(it) }.orEmpty()
            // Keep the origin in view for long links, never the tail of a query.
            editor = TextFieldValue(text, TextRange(if (overview) 0 else text.length)); userEdited = false
        }
    }
    LaunchedEffect(page?.id, s.privateMode) {
        if (s.privateMode) privateBeforeNormal = page?.id else normalBeforePrivate = page?.id
    }
    LaunchedEffect(focusRequest) {
        if (focusRequest) {
            requester.requestFocus(); keyboard?.show()
            // Home and page compose separate bars. A handled Add-window request
            // must not replay when returning to Home or closing its drawer.
            onFocusRequestConsumed()
        }
    }
    LaunchedEffect(suggestionsEnabled) {
        if (suggestionsEnabled && resumeAfterProvider) {
            resumeAfterProvider = false
            preserveEditorOnNextFocus = true
            requester.requestFocus(); keyboard?.show()
        }
    }
    fun returnToPage() {
        if (returnPage == null || !c.overviewVisible || c.returnWindowId != returnPage.id ||
            s.activeWindowId != returnPage.id || s.privateMode != returnPage.privateMode) return
        focus.clearFocus(); keyboard?.hide()
        c.showCurrentPage()
    }
    fun submit(text: String = editor.text) {
        if (returnPage != null && text == returnUrl) {
            returnToPage()
            return
        }
        userEdited = false
        c.open(text, newWindow = overview && page?.url != HomeUrls.START)
        focus.clearFocus(); keyboard?.hide()
    }
    val suggestionQuery = editor.text
    val suggestionEngine = s.searchEngine
    val suggestions = rememberSearchSuggestions(activity, suggestionQuery, focused, userEdited, suggestionsEnabled)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
      val left = if (overview) maxWidth * (53f / 1080f) else 8.dp
      val right = if (overview) maxWidth * (51f / 1080f) else 8.dp
      val radius = if (overview) (maxWidth * (60f / 1080f)).coerceAtMost(24.dp) else 24.dp
      val verticalPadding = if (overview) 8.dp else 4.dp
      val barHeight = 48.dp + verticalPadding * 2
      val shape = RoundedCornerShape(radius)
      val availableSuggestionHeight = (maxHeight - barHeight).coerceIn(0.dp, 232.dp)
      Column(Modifier.fillMaxWidth()) {
        HomeSearchSuggestions(activity, suggestions.rows, availableSuggestionHeight) { text ->
            if (focused && suggestionsEnabled && editor.text == suggestionQuery &&
                s.searchEngine == suggestionEngine && suggestions.accepts(text)) submit(text)
        }
    Row(Modifier.fillMaxWidth().height(barHeight).testTag("home_address_bar")
        .onGloballyPositioned { coordinates ->
            val r = coordinates.boundsInWindow()
            onBoundsChanged(Rect(r.left.roundToInt(), r.top.roundToInt(), r.right.roundToInt(), r.bottom.roundToInt()))
        }.padding(start = left, end = right, top = verticalPadding, bottom = verticalPadding),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val privateToggle: @Composable () -> Unit = {
            IconButton(onClick = {
                c.captureCurrentPreview()
                if (s.privateMode) privateBeforeNormal = s.activeWindowId else normalBeforePrivate = s.activeWindowId
                val previous = if (s.privateMode) normalBeforePrivate else privateBeforeNormal
                val target = s.windows.firstOrNull { it.id == previous && it.privateMode != s.privateMode }
                    ?: s.windows.lastOrNull { it.privateMode != s.privateMode && it.roomId == s.activeRoomId }
                if (target != null) c.select(target.id) else c.newWindow(!s.privateMode)
                c.showOverview()
            }, Modifier.size(48.dp).clip(CircleShape).homeBarMaterial(overview, backdrop, 24.dp)
                .then(if (s.privateMode) Modifier.border(1.dp, Color(0xFFA855F7), CircleShape) else Modifier)
                .testTag("home_private_toggle").semantics { selected = s.privateMode }) {
                Image(painterResource(R.drawable.home_private_glasses_figma), s.text(if (s.privateMode) "Вернуться к обычным окнам" else "Открыть инкогнито",
                    if (s.privateMode) "Return to normal windows" else "Open incognito"), Modifier.size(29.dp, 11.dp), contentScale = ContentScale.Fit)
            }
        }
        val returning = returnPage != null && !focused
        val backLabel = s.text("Вернуться на страницу", "Return to page")
        if (overview && !focused && !s.privateMode) {
            IconButton({ open(HomePanel.APPS) }, Modifier.size(48.dp).clip(CircleShape)
                .homeBarMaterial(true, backdrop, 24.dp).testTag("mouse_store")) {
                Icon(Icons.Outlined.Extension, "Mouse Store", Modifier.size(24.dp), tint = Color(0xFF478AE6))
            }
        }
        if (returning) {
            IconButton({ returnToPage() }, Modifier.size(48.dp).clip(CircleShape)
                .homeBarMaterial(true, backdrop, 24.dp).testTag("home_return_to_page")) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, backLabel, Modifier.size(24.dp), tint = ink)
            }
        } else if (overview && !focused) {
            privateToggle()
        } else if (!overview && !focused) {
            IconButton({ open(HomePanel.MENU) }, circle.testTag("home_page_menu")) {
                Icon(Icons.Outlined.Tune, s.text("Настройки страницы", "Page settings"), Modifier.size(24.dp), tint = ink)
            }
        }

        Row(Modifier.weight(1f).fillMaxHeight().clip(shape)
            .then(if (overview) Modifier.homeMaterialGlass(radius) else Modifier.background(controlFill))
            .then(if (focused) Modifier.border(1.dp, editingInk.copy(alpha = .7f), shape) else Modifier)
            .testTag("home_glass_backdrop"), verticalAlignment = Alignment.CenterVertically) {
            if (returning) {
                IconButton({ returnToPage() }, Modifier.size(48.dp).testTag("home_return_favicon")
                    .semantics { contentDescription = backLabel }) {
                    SiteIcon(activity, page?.url.orEmpty(), Modifier.size(21.dp), tint = ink)
                }
            } else if (overview || focused) {
                    IconButton({ resumeAfterProvider = focused; open(HomePanel.SEARCH) }, Modifier.size(48.dp).testTag("home_search_provider")) {
                        SearchEngineIcon(s.searchEngine, providerName, Modifier.size(24.dp))
                    }
            } else Box(Modifier.size(40.dp).testTag("home_address_favicon"), contentAlignment = Alignment.Center) {
                    SiteIcon(activity, page?.url.orEmpty(), Modifier.size(21.dp), tint = ink)
            }
            BasicTextField(editor, { next ->
                if (next.text != editor.text) userEdited = true
                editor = next
            }, Modifier.weight(1f).fillMaxHeight().testTag("home_address")
                .focusRequester(requester).onFocusChanged {
                    if (it.isFocused && !focused) {
                        if ((!overview || returnPage != null) && !preserveEditorOnNextFocus) {
                            val url = if (overview) returnUrl else page?.url.orEmpty()
                            editor = TextFieldValue(url, TextRange(0, url.length))
                        }
                        preserveEditorOnNextFocus = false
                    }
                    focused = it.isFocused; onEditingChanged(focused)
                },
                singleLine = true, textStyle = LocalTextStyle.current.copy(fontSize = 14.sp, color = ink),
                cursorBrush = SolidColor(editingInk),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
                keyboardActions = KeyboardActions(onGo = { submit() }),
                decorationBox = { field -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                    if (editor.text.isEmpty()) Text(s.text("Поиск или адрес", "Search or address"), color = placeholderInk,
                        fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    field()
                } })
            if (focused) IconButton({
                if (focused) submit() else if (c.currentStatus.loading) c.stop() else { page?.let { c.close(it.id) } }
            }, Modifier.size(48.dp).testTag("home_reload")) {
                Icon(if (focused) Icons.AutoMirrored.Outlined.ArrowForward else Icons.Outlined.Close,
                    if (focused) s.text("Открыть", "Open") else if (c.currentStatus.loading) s.text("Остановить загрузку", "Stop loading") else s.text("Закрыть окно", "Close window"), Modifier.size(20.dp), tint = ink)
            } else if (overview && suggestionsEnabled) {
                HomeMediaShortcut(activity, homeAccent(if (s.privateMode) "plain" else s.background,
                    MaterialTheme.colorScheme.background.luminance() < .3f))
            } else Spacer(Modifier.width(16.dp))
        }
        if (focused) IconButton({ focus.clearFocus(); keyboard?.hide() }, Modifier.size(48.dp).clip(CircleShape)
            .then(if (overview) Modifier.homeMaterialGlass(24.dp) else Modifier.background(controlFill))
            .testTag("home_close_search")) {
            Icon(Icons.Outlined.Close, s.text("Закрыть поиск", "Close search"), Modifier.size(22.dp), tint = ink)
        } else if (returning) {
            privateToggle()
        } else if (!overview) {
            val count by remember(s) { derivedStateOf { s.visibleWindows.size } }
            val description = s.text("Дом, окон: $count", "Home, windows: $count")
            IconButton({ c.showOverview(fromWindowCounter = true); open(HomePanel.NONE) }, circle.testTag("home_windows")
                .semantics { contentDescription = description }) {
                Box(Modifier.height(23.dp).widthIn(min = 23.dp).border(1.7.dp, ink, RoundedCornerShape(6.dp))
                    .padding(horizontal = 4.dp), contentAlignment = Alignment.Center) {
                    Text(if (count > 99) "99+" else count.toString(), Modifier.clearAndSetSemantics { },
                        color = ink, fontWeight = FontWeight.Bold, fontSize = 12.sp, lineHeight = 14.sp, maxLines = 1)
                }
            }
        }

    }
      }
    }
}

private fun Modifier.homeBarMaterial(overview: Boolean, frame: PageGlass?, radius: Dp): Modifier =
    if (overview) homeMaterialGlass(radius) else this

/** Translate only the old generated desk IDs/names for presentation. Storage, sync and custom names stay intact. */
internal fun stateRoomName(state: HomeState, room: black.mouse.home.model.HomeRoom): String {
    val number = room.id.removePrefix("desk-").toIntOrNull()
    return if (number != null && number in 1..18 && room.id == "desk-$number" && room.name in setOf("Стол $number", "Desk $number"))
        state.text("Комната $number", "Room $number") else room.name
}

@Composable internal fun homeBackdrop(s: HomeState): Brush {
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    if (!dark && s.background == "dusk" && !s.privateMode) return Brush.verticalGradient(
        0f to Color(0xFFF6F3F8),
        .37f to Color(0xFFE4DFEE),
        1f to Color(0xFFB6C5DC))
    val colors = if (s.background == "plain" || s.privateMode) listOf(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.background)
    else if (dark) when (s.background) {
        "sea" -> listOf(Color(0xFF242A2D), Color(0xFF252A2E))
        "aurora" -> listOf(Color(0xFF292A2E), Color(0xFF25262C))
        else -> listOf(Color(0xFF25262C), Color(0xFF25262C))
    } else when (s.background) {
        "sea" -> listOf(Color(0xFFCAE2E8), Color(0xFF9DBFCB), Color(0xFF7999AF))
        "aurora" -> listOf(Color(0xFFD9E1EC), Color(0xFFADBCCF), Color(0xFF9B9CB9))
        else -> listOf(Color(0xFFF1D7D0), Color(0xFFD4C1D0), Color(0xFFA4B0C8), Color(0xFF94A3BB))
    }
    return Brush.verticalGradient(colors)
}
