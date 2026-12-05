package black.mouse.home.ui

import android.view.ViewTreeObserver
import android.view.WindowManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import black.mouse.home.MainActivity
import black.mouse.home.search.SearchSuggestionContext
import black.mouse.home.search.SearchSuggestions
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlin.coroutines.coroutineContext

private data class SuggestionInput(val query: String, val focused: Boolean, val edited: Boolean, val enabled: Boolean)
private data class VisibleSuggestions(val query: String, val owner: SearchSuggestionContext, val rows: List<String>)
internal data class SearchSuggestionChoices(val rows: List<String>, val accepts: (String) -> Boolean)

/** Each response belongs to this editor, provider and browsing context, never to a later one. */
@Composable internal fun rememberSearchSuggestions(activity: MainActivity, query: String,
    focused: Boolean, userEdited: Boolean, enabled: Boolean): SearchSuggestionChoices {
    val view = LocalView.current
    var resumed by remember(activity) { mutableStateOf(activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    var windowFocused by remember(view) { mutableStateOf(view.hasWindowFocus()) }
    val input by rememberUpdatedState(SuggestionInput(query, focused, userEdited, enabled))
    DisposableEffect(activity, view) {
        val observer = LifecycleEventObserver { _, _ ->
            resumed = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
        }
        val listener = ViewTreeObserver.OnWindowFocusChangeListener { windowFocused = it }
        activity.lifecycle.addObserver(observer)
        view.viewTreeObserver.addOnWindowFocusChangeListener(listener)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            if (view.viewTreeObserver.isAlive) view.viewTreeObserver.removeOnWindowFocusChangeListener(listener)
        }
    }
    fun currentContext(): SearchSuggestionContext {
        val state = activity.home
        val page = state.current
        return SearchSuggestionContext(engine = state.searchEngine, privateMode = state.privateMode,
            available = input.enabled && input.focused && input.edited &&
                activity.accountReady && !activity.startupLocked && !activity.isFinishing && !activity.isDestroyed &&
                activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) && view.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0,
            ownerToken = listOf(state.profileKey, page?.id.orEmpty(), page?.url.orEmpty(),
                activity.controller.privateSessionId.orEmpty(), activity.controller.overviewVisible.toString()).joinToString("\u0000"))
    }
    val latestContext by rememberUpdatedState({ currentContext() })
    val service = remember(activity, view) { SearchSuggestions { latestContext() } }
    DisposableEffect(service) { onDispose { service.close() } }
    val context = currentContext()
    var visible by remember(service) { mutableStateOf<VisibleSuggestions?>(null) }
    val locale = if (activity.home.ru) "ru" else "en"
    LaunchedEffect(query, context, locale, resumed, windowFocused) {
        visible = null
        service.cancel()
        if (!context.available || context.privateMode || query.isBlank()) return@LaunchedEffect
        // Mobile keyboards keep composing text while the user types. The debounce uses
        // that current visible text and never waits for the keyboard's final Go action.
        delay(240)
        val rows = service.request(query, context.engine, locale)
        coroutineContext.ensureActive()
        if (input.query == query && currentContext() == context)
            visible = VisibleSuggestions(query, context, rows)
    }
    val shown = visible?.takeIf { it.query == query && it.owner == context &&
        context.available && !context.privateMode && resumed && windowFocused }
    return SearchSuggestionChoices(shown?.rows.orEmpty()) { choice ->
        // A queued tap must still belong to the same live profile, page and
        // editor, including changes made before the next recomposition.
        shown != null && choice in shown.rows && input.query == shown.query &&
            currentContext() == shown.owner && shown.owner.available && !shown.owner.privateMode
    }
}

@Composable internal fun HomeSearchSuggestions(activity: MainActivity, rows: List<String>, maxHeight: Dp,
    onChoose: (String) -> Unit) {
    if (rows.isEmpty() || maxHeight < 44.dp) return
    val state = activity.home
    val dark = MaterialTheme.colorScheme.background.luminance() < .3f
    val shape = RoundedCornerShape(22.dp)
    LazyColumn(Modifier.fillMaxWidth().padding(horizontal = 12.dp).heightIn(max = maxHeight)
        .clip(shape).background(if (dark) Color(0xF029282F) else Color(0xF5FFFFFF))
        .border(.7.dp, if (dark) Color.White.copy(alpha = .17f) else Color.White.copy(alpha = .80f), shape)
        .testTag("home_search_suggestions"), contentPadding = PaddingValues(vertical = 4.dp)) {
        itemsIndexed(rows, key = { index, text -> "$index:$text" }) { index, text ->
            Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).testTag("home_search_suggestion_$index")
                .clickable(role = Role.Button) { onChoose(text) }.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                SearchEngineIcon(state.searchEngine, null, Modifier.size(22.dp))
                Text(text, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 14.sp, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Icon(Icons.AutoMirrored.Outlined.ArrowForward, state.text("Найти", "Search"), Modifier.size(18.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
