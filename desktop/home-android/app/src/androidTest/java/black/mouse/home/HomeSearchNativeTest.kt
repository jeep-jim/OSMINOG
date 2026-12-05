package black.mouse.home

import android.content.Intent
import android.graphics.Rect
import android.os.SystemClock
import android.view.WindowManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.UiDevice
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.SearchEngines
import black.mouse.home.search.SearchSuggestionCall
import black.mouse.home.search.SearchSuggestionPolicy
import black.mouse.home.search.SearchSuggestionTransport
import black.mouse.home.search.SearchSuggestions
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.URI
import java.net.URLDecoder
import kotlin.coroutines.Continuation
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine
import kotlin.math.roundToInt

/** Real Compose input, picker taps and Android IME with an owned deterministic
 * transport. No assertion here claims that an external provider is available.
 */
@RunWith(AndroidJUnit4::class)
class HomeSearchNativeTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private var fixtureProfile: String? = null
    private var phase = "startup"
    private var lastTyped = ""
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val providers = listOf("google", "yandex", "duckduckgo", "bing", "baidu", "naver", "seznam",
        "coccoc", "ecosia", "brave", "yahoo", "yahoo-jp")
    private val adapters = providers.filterNot { it == "yahoo-jp" }

    private fun <T> onMain(block: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return requireNotNull(result).getOrThrow()
    }

    private fun beforeDeadline(deadline: Long, condition: () -> Boolean): Boolean {
        while (SystemClock.elapsedRealtime() < deadline) {
            // The production debounce runs on Compose's test scheduler. Idle
            // frames alone do not advance a future delay(240), and sleeping the
            // instrumentation thread advances only Android's separate clock.
            compose.mainClock.advanceTimeBy(minOf(80, deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0))
            compose.waitForIdle()
            if (SystemClock.elapsedRealtime() >= deadline) break
            if (condition() && SystemClock.elapsedRealtime() < deadline) return true
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(80, remaining))
        }
        return false
    }

    private fun eventually(message: String, condition: () -> Boolean) {
        assertTrue(message, beforeDeadline(SystemClock.elapsedRealtime() + 15000, condition))
    }

    private fun current(): MainActivity = onMain {
        ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()?.takeUnless { it.isFinishing || it.isDestroyed }
    }?.also { activity = it } ?: error("The owned Home Activity must be resumed")

    private fun launch() {
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device, settle = compose::waitForIdle)
        eventually("The real unlocked Home must be ready") {
            runCatching { val live = current(); onMain { live.accountReady && !live.startupLocked && live.controller.ready } }.getOrDefault(false)
        }
    }

    private fun windows() = onMain { activity.home.windows.filterNot { it.privateMode }
        .map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() }

    private fun owned(allowPrivate: Boolean = false) = onMain {
        fixtureProfile != null && activity.home.profileKey == fixtureProfile && activity.accountReady &&
            !activity.startupLocked && !activity.isFinishing && !activity.isDestroyed &&
            (allowPrivate || !activity.home.privateMode)
    }

    private fun node(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true)
    private fun tap(tag: String) { node(tag).assertIsDisplayed().performTouchInput { click() } }
    private fun absent(tag: String) = compose.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()
    private fun field() = compose.onNode(hasSetTextAction() and
        (hasTestTag("home_address") or hasAnyAncestor(hasTestTag("home_address"))), useUnmergedTree = true)

    private fun editor(): JSONObject {
        check(owned(allowPrivate = true))
        val config = field().fetchSemanticsNode().config
        return JSONObject().put("text", requireNotNull(config.getOrNull(SemanticsProperties.InputText)).text)
            .put("focused", config.getOrNull(SemanticsProperties.Focused) == true)
    }

    private fun type(text: String) {
        check(owned(allowPrivate = true))
        lastTyped = text
        val deadline = SystemClock.elapsedRealtime() + 15000
        fun awaitEditor(message: String, matches: (JSONObject) -> Boolean) {
            fun ready() = owned(allowPrivate = true) && matches(editor()) && onMain {
                activity.hasWindowFocus() && activity.window.decorView.hasWindowFocus() &&
                    ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
            }
            assertTrue(message, beforeDeadline(deadline, ::ready))
        }
        if (!editor().getBoolean("focused")) field().performTouchInput { click() }
        // A Compose SetText action alone does not establish Android IME ownership.
        // Observe the result of the real tap before replacing the fixture text.
        awaitEditor("The real address tap must focus its editor and open the Android keyboard") {
            it.getBoolean("focused")
        }
        assertTrue("The original input deadline must still own the replacement", SystemClock.elapsedRealtime() < deadline)
        field().performTextReplacement(text)
        awaitEditor("The actual address editor must own the replacement and Android keyboard") {
            it.getString("text") == text && it.getBoolean("focused")
        }
    }

    /** These raw bounds deliberately do not use the clipping applied by
     * boundsInRoot, boundsInWindow or UiObject2.visibleBounds. */
    private fun rawBounds(node: SemanticsNode): Rect {
        val position = node.positionOnScreen
        assertTrue(position.x.isFinite() && position.y.isFinite())
        return Rect(position.x.roundToInt(), position.y.roundToInt(),
            (position.x + node.size.width).roundToInt(), (position.y + node.size.height).roundToInt())
    }
    private fun bounds(tag: String) = rawBounds(node(tag).fetchSemanticsNode())
    private fun array(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun rect(array: JSONArray) = Rect(array.getInt(0), array.getInt(1), array.getInt(2), array.getInt(3))
    private fun inside(outer: Rect, inner: Rect) = !inner.isEmpty && outer.contains(inner)
    private fun descendants(root: SemanticsNode): List<SemanticsNode> {
        val queue = ArrayDeque<SemanticsNode>().apply { add(root) }
        val result = ArrayList<SemanticsNode>()
        while (queue.isNotEmpty()) {
            check(result.size + queue.size <= 128) { "Owned search row exceeded its bounded semantics walk" }
            val next = queue.removeFirst(); result.add(next); queue.addAll(next.children)
        }
        return result
    }
    private fun child(root: SemanticsNode, tag: String) = descendants(root)
        .single { it.config.getOrNull(SemanticsProperties.TestTag) == tag }

    private fun selectedLogo(engine: String): JSONObject {
        val owner = node("home_search_provider").fetchSemanticsNode()
        val logo = rawBounds(child(owner, "search_icon_$engine"))
        val ownerBounds = rawBounds(owner)
        assertTrue("The selected provider must display its own actual logo", inside(ownerBounds, logo))
        return JSONObject().put("tag", "search_icon_$engine").put("bounds", array(logo)).put("providerBounds", array(ownerBounds))
    }

    private fun choose(engine: String): JSONObject {
        check(owned())
        val before = editor()
        tap("home_search_provider")
        val row = node("search_provider_$engine").performScrollTo().assertIsDisplayed()
        val raw = row.fetchSemanticsNode()
        val rowBounds = rawBounds(raw)
        val viewport = bounds("home_search_engines")
        val logoBounds = rawBounds(child(raw, "search_icon_$engine"))
        assertTrue("The entire selected picker row must be visible", inside(viewport, rowBounds))
        assertTrue("Each of the twelve picker rows needs its own original logo", inside(rowBounds, logoBounds))
        val expectedLabel = SearchEngines.choices(false).single { it.first == engine }.second
        val texts = descendants(raw).flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty() }.map { it.text }
        assertTrue("The picker must label this exact provider", expectedLabel in texts)
        row.performTouchInput { click() }
        eventually("An actual picker tap must select the requested engine and close its sheet") {
            onMain { activity.home.searchEngine == engine && activity.hasWindowFocus() &&
                activity.window.decorView.hasWindowFocus() } && absent("home_search_engines")
        }
        if (before.getBoolean("focused")) {
            eventually("Changing provider while editing must preserve the query and focus") {
                val after = editor()
                after.getString("text") == before.getString("text") && after.getBoolean("focused")
            }
        }
        selectedLogo(engine)
        return JSONObject().put("rowBounds", array(rowBounds)).put("logoBounds", array(logoBounds))
            .put("logoTag", "search_icon_$engine").put("viewportBounds", array(viewport)).put("label", expectedLabel)
            .put("queryBefore", before.getString("text")).put("queryAfter", editor().getString("text"))
            .put("focusedBefore", before.getBoolean("focused")).put("nativeClick", true)
    }

    private fun visibleTexts(): List<String> {
        if (absent("home_search_suggestions")) return emptyList()
        return (0..2).map { index ->
            val row = node("home_search_suggestion_$index").fetchSemanticsNode()
            descendants(row).flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty() }.single().text
        }
    }

    private fun awaitRows(engine: String, query: String, transport: FixtureTransport): RequestRecord {
        eventually("The selected provider must supply exactly its owned current-query suggestions") {
            !absent("home_search_suggestions") && visibleTexts() == FixtureTransport.rows(engine, query)
        }
        val request = requireNotNull(transport.latest(engine, query))
        assertTrue("The real service must receive its owned transport response", request.delivered && request.returned)
        return request
    }

    private fun geometry(engine: String, query: String): JSONObject {
        check(owned())
        assertEquals(query, editor().getString("text")); assertTrue(editor().getBoolean("focused"))
        val native = onMain {
            val decor = activity.window.decorView
            val origin = IntArray(2); decor.getLocationOnScreen(origin)
            val insets = requireNotNull(ViewCompat.getRootWindowInsets(decor))
            JSONObject().put("rootBounds", array(Rect(origin[0], origin[1], origin[0] + decor.width, origin[1] + decor.height)))
                .put("imeVisible", insets.isVisible(WindowInsetsCompat.Type.ime()))
                .put("imeTop", origin[1] + decor.height - insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
                .put("density", activity.resources.displayMetrics.density.toDouble())
                .put("fontScale", activity.resources.configuration.fontScale.toDouble()).put("theme", activity.home.theme)
        }
        val root = rect(native.getJSONArray("rootBounds"))
        val panel = bounds("home_search_suggestions")
        val address = bounds("home_address_bar")
        val input = bounds("home_address")
        assertTrue("Suggestions, address and editor must fit the real unclipped window", inside(root, panel) && inside(root, address) && inside(address, input))
        assertTrue("The suggestions must be above the address editor", panel.bottom <= address.top)
        assertTrue("The entire address and suggestions must be above the real IME",
            native.getBoolean("imeVisible") && address.bottom <= native.getInt("imeTop") && panel.bottom <= native.getInt("imeTop"))
        val rows = JSONArray()
        val expected = FixtureTransport.rows(engine, query)
        var previousBottom = panel.top
        for (index in expected.indices) {
            val row = node("home_search_suggestion_$index").fetchSemanticsNode()
            val box = rawBounds(row)
            val logo = rawBounds(child(row, "search_icon_$engine"))
            val text = descendants(row).single { it.config.getOrNull(SemanticsProperties.Text)?.singleOrNull()?.text == expected[index] }
            val textBox = rawBounds(text)
            val layouts = mutableListOf<TextLayoutResult>()
            assertTrue(onMain { text.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(layouts) == true })
            assertEquals(1, layouts.size)
            assertEquals(expected[index], layouts.single().layoutInput.text.text)
            assertTrue("Suggestion text must use at most two actual layout lines", layouts.single().lineCount in 1..2)
            assertTrue("Every complete suggestion and its contents must stay inside its panel",
                inside(panel, box) && inside(box, logo) && inside(box, textBox) && previousBottom <= box.top)
            assertTrue("Each native suggestion retains its minimum touch height", box.height() >= 44 * native.getDouble("density") - 2)
            previousBottom = box.bottom
            rows.put(JSONObject().put("index", index).put("text", expected[index]).put("bounds", array(box))
                .put("logoTag", "search_icon_$engine").put("logoBounds", array(logo)).put("textBounds", array(textBox))
                .put("lineCount", layouts.single().lineCount))
        }
        return native.put("engine", engine).put("query", query).put("panelBounds", array(panel)).put("addressBounds", array(address))
            .put("editorBounds", array(input)).put("rows", rows).put("aboveAddress", true).put("aboveIme", true).put("noOverflow", true)
    }

    private fun screenshot(name: String) {
        assertTrue("Only the owned public Home fixture may be captured", owned() && onMain {
            activity.controller.overviewVisible && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        })
        compose.waitForIdle()
        assertTrue(device.takeScreenshot(File(evidence, name)))
    }

    /** Capture an owned fixture failure before its finally block restores and
     * finishes Home. Never substitute this diagnostic for any acceptance gate.
     */
    private fun failedEditorSnapshot(proof: JSONObject) {
        val observation = JSONObject().put("phase", phase).put("composeClockMillis", compose.mainClock.currentTime)
        proof.put("failureObservation", observation)
        runCatching {
            val mine = owned(allowPrivate = true)
            observation.put("ownedFixtureProfile", mine)
            if (!mine) return@runCatching
            val state = editor()
            observation.put("textMatchesLastInput", state.getString("text") == lastTyped)
                .put("textLength", state.getString("text").length).put("focused", state.getBoolean("focused"))
            val safeCapture = onMain {
                val secure = activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0
                observation.put("activityWindowFocused", activity.hasWindowFocus())
                    .put("decorWindowFocused", activity.window.decorView.hasWindowFocus())
                    .put("imeVisible", ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true)
                    .put("privateMode", activity.home.privateMode).put("secure", secure)
                    .put("overview", activity.controller.overviewVisible)
                !secure && !activity.home.privateMode && activity.controller.overviewVisible &&
                    activity.home.current?.url == HomeUrls.START && activity.hasWindowFocus()
            }
            observation.put("editorBounds", array(bounds("home_address")))
                .put("pickerAbsent", absent("home_search_engines"))
            if (safeCapture) {
                observation.put("screenshot", "home61-search-failed.png")
                    .put("screenshotSaved", device.takeScreenshot(File(evidence, "home61-search-failed.png")))
                device.dumpWindowHierarchy(File(evidence, "home61-search-failed.xml"))
            }
        }.onFailure { observation.put("diagnosticErrorType", it.javaClass.simpleName) }
    }

    private fun dispatch(engine: String, query: String, suggestion: Boolean): JSONObject {
        val selected = if (suggestion) FixtureTransport.rows(engine, query).first() else query
        val expected = requireNotNull(HomeUrls.address(selected, engine))
        tap(if (suggestion) "home_search_suggestion_0" else "home_reload")
        eventually("The actual selected query must dispatch through this engine's HomeUrls") {
            onMain { activity.home.current?.url == expected && !activity.controller.overviewVisible }
        }
        val actual = onMain { requireNotNull(activity.home.current).url }
        // This gate tests dispatch, not the external provider's page availability.
        // Stop the owned synthetic search and reset its guest window before any capture.
        onMain { activity.controller.stop(); activity.controller.open(HomeUrls.START) }
        eventually("The synthetic dispatch must return to its owned Home") { onMain { activity.controller.overviewVisible } && !absent("home_grid") }
        return JSONObject().put("engine", engine).put("query", query).put("method", if (suggestion) "suggestion" else "manual")
            .put("selectedText", selected).put("expectedUrl", expected).put("actualUrl", actual).put("nativeClick", true).put("passed", true)
    }

    private fun quiet(transport: FixtureTransport, before: Int, kind: String, expectedQuery: String, privateMode: Boolean): JSONObject {
        val start = SystemClock.elapsedRealtime()
        val clockStart = compose.mainClock.currentTime
        do {
            // Negative privacy cases must observe elapsed debounce time too;
            // a paused coroutine cannot establish that no request is emitted.
            compose.mainClock.advanceTimeBy(80)
            compose.waitForIdle()
            assertEquals("$kind must not contact a suggestion transport", before, transport.count())
            assertTrue("$kind must not show a remote suggestion", absent("home_search_suggestions"))
            SystemClock.sleep(80)
        } while (SystemClock.elapsedRealtime() - start < 800 || compose.mainClock.currentTime - clockStart < 800)
        assertTrue("$kind must also observe the real debounce on the Compose clock", compose.mainClock.currentTime - clockStart >= 800)
        val value = editor()
        assertEquals(expectedQuery, value.getString("text"))
        assertEquals(privateMode, onMain { activity.home.privateMode })
        return JSONObject().put("kind", kind).put("requestCountBefore", before).put("requestCountAfter", transport.count())
            .put("observedMillis", SystemClock.elapsedRealtime() - start).put("inputMatchesFixture", true)
            .put("focused", value.getBoolean("focused")).put("privateMode", privateMode)
            .put("secure", onMain { activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0 })
            .put("suggestionsAbsent", true).put("passed", true)
    }

    @Test fun originalLogosOwnedSuggestionsAndPrivacyBoundaries() {
        val transport = FixtureTransport()
        val proof = JSONObject().put("schema", "mouse-home61-search/v1").put("fixture", true).put("actualNativeUi", true)
            .put("deterministicTransport", true).put("liveProviderAvailabilityVerified", false).put("physicalPhoneVerified", false)
            .put("providers", JSONArray(providers)).put("adapters", JSONArray(adapters))
        val cases = JSONArray(); val themes = JSONArray(); val dispatches = JSONArray()
        proof.put("cases", cases).put("themes", themes).put("dispatch", dispatches)
        try {
            SearchSuggestions.withTransportForTest(transport) {
                launch()
                val originalProfile = onMain { activity.home.profileKey }
                val originalTheme = onMain { activity.home.theme }
                val originalLanguage = onMain { activity.home.language }
                val originalEngine = onMain { activity.home.searchEngine }
                val originalSyncEngine = onMain { activity.home.lastSyncableSearchEngine }
                val originalWindows = windows()
                var primary: Throwable? = null
                try {
                    assertEquals(providers.toSet(), SearchEngines.ids)
                    assertEquals("Only the eleven documented adapters may be used; missing providers cannot be skipped", adapters.toSet(), SearchSuggestionPolicy.supportedEngines)
                    onMain {
                        activity.controller.switchProfile(activity.home.newGuest())
                        activity.home.chooseTheme("light"); activity.home.chooseLanguage("en")
                    }
                    HomeNativeNavigation.skipAvatarChoiceIfShown(device, settle = compose::waitForIdle)
                    fixtureProfile = onMain { activity.home.profileKey }
                    for (engine in providers) {
                        phase = "provider-$engine"
                        val picker = choose(engine)
                        val query = "mouse61 fixture $engine"
                        val before = transport.count()
                        type(query)
                        val row = JSONObject().put("engine", engine).put("query", query).put("picker", picker)
                            .put("selectedLogo", selectedLogo(engine)).put("editor", editor()).put("adapterSupported", engine in adapters)
                        cases.put(row)
                        if (engine in adapters) {
                            val request = awaitRows(engine, query, transport)
                            val layout = geometry(engine, query)
                            row.put("requestId", request.id).put("suggestions", layout)
                            if (engine == "google") {
                                screenshot("home61-search-light.png")
                                themes.put(JSONObject(layout.toString()).put("screenshot", "home61-search-light.png"))
                            }
                            type("")
                            eventually("Clearing the actual query must remove its suggestions") { absent("home_search_suggestions") }
                        } else {
                            assertEquals("Yahoo Japan is the explicit unavailable adapter, not a generic fallback", "yahoo-jp", engine)
                            row.put("requestId", JSONObject.NULL).put("suggestions", JSONObject.NULL)
                                .put("unsupported", quiet(transport, before, "no-adapter", query, false))
                            dispatches.put(dispatch(engine, query, suggestion = false))
                        }
                        row.put("noFallback", true).put("passed", true)
                    }
                    phase = "dark-layout"
                    onMain { activity.home.chooseTheme("dark") }
                    choose("google")
                    val darkQuery = "mouse61 dark layout"
                    type(darkQuery); awaitRows("google", darkQuery, transport)
                    val dark = geometry("google", darkQuery)
                    screenshot("home61-search-dark.png")
                    themes.put(dark.put("screenshot", "home61-search-dark.png"))
                    dispatches.put(dispatch("google", darkQuery, suggestion = true))

                    phase = "late-query"
                    val oldQuery = "mouse61 old query"; val newQuery = "mouse61 new query"
                    transport.hold("google", oldQuery); type(oldQuery)
                    eventually("The old request must really start before replacing its query") { transport.latest("google", oldQuery) != null }
                    val oldRequest = requireNotNull(transport.latest("google", oldQuery))
                    type(newQuery)
                    val newRequest = awaitRows("google", newQuery, transport)
                    transport.release(oldRequest.id)
                    eventually("The cancelled old response must actually return") { oldRequest.returned }
                    compose.waitForIdle()
                    assertTrue(oldRequest.cancelledBeforeDelivery)
                    assertEquals(FixtureTransport.rows("google", newQuery), visibleTexts())
                    proof.put("queryRace", JSONObject().put("oldRequestId", oldRequest.id).put("newRequestId", newRequest.id)
                        .put("oldQuery", oldQuery).put("newQuery", newQuery).put("engine", "google")
                        .put("visible", geometry("google", newQuery)).put("passed", true))

                    phase = "late-provider"
                    val switchQuery = "mouse61 provider switch"
                    transport.hold("google", switchQuery); type(switchQuery)
                    eventually("The previous provider request must really start") { transport.latest("google", switchQuery) != null }
                    val previous = requireNotNull(transport.latest("google", switchQuery))
                    val picker = choose("bing")
                    assertEquals(switchQuery, editor().getString("text"))
                    val replacement = awaitRows("bing", switchQuery, transport)
                    transport.release(previous.id)
                    eventually("The old provider response must actually return") { previous.returned }
                    compose.waitForIdle()
                    assertTrue(previous.cancelledBeforeDelivery)
                    assertEquals(FixtureTransport.rows("bing", switchQuery), visibleTexts())
                    proof.put("providerRace", JSONObject().put("oldRequestId", previous.id).put("newRequestId", replacement.id)
                        .put("oldEngine", "google").put("newEngine", "bing").put("query", switchQuery).put("picker", picker)
                        .put("visible", geometry("bing", switchQuery)).put("queryPreserved", true).put("passed", true))

                    phase = "empty-query"
                    val emptyBefore = transport.count(); type("")
                    val suppression = JSONObject().put("empty", quiet(transport, emptyBefore, "empty", "", false))
                    proof.put("suppression", suppression)
                    phase = "blurred-query"
                    val blurredQuery = "mouse61 blurred query"
                    transport.hold("bing", blurredQuery); type(blurredQuery)
                    eventually("The request must be pending before its real editor loses window focus") { transport.latest("bing", blurredQuery) != null }
                    val blurred = requireNotNull(transport.latest("bing", blurredQuery))
                    tap("home_search_provider")
                    eventually("The real picker must take focus while the query is retained") {
                        !absent("home_search_engines") && !editor().getBoolean("focused") && onMain { !activity.hasWindowFocus() }
                    }
                    val blurBefore = transport.count()
                    transport.release(blurred.id)
                    eventually("The blurred response must actually return") { blurred.returned }
                    assertTrue(blurred.cancelledBeforeDelivery)
                    suppression.put("blur", quiet(transport, blurBefore, "blur", blurredQuery, false).put("oldRequestId", blurred.id))
                    tap("panel_close")
                    eventually("Closing the picker must return to the editor") { absent("home_search_engines") && editor().getBoolean("focused") }
                    type(""); tap("home_close_search")
                    phase = "private-query"
                    tap("home_private_toggle")
                    eventually("The real incognito control must enter the secured private context") { onMain {
                        activity.home.privateMode && activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0
                    } }
                    val privateBefore = transport.count()
                    val privateQuery = "mouse61 private fixture"
                    type(privateQuery)
                    suppression.put("private", quiet(transport, privateBefore, "private", privateQuery, true))
                    tap("home_close_search"); tap("home_private_toggle")
                    eventually("The real incognito control must return to the ordinary Home") { onMain { !activity.home.privateMode } }
                } catch (failure: Throwable) {
                    primary = failure
                    failedEditorSnapshot(proof)
                    throw failure
                } finally {
                    transport.releaseAll()
                    try {
                        current()
                        onMain {
                            if (activity.home.privateMode) activity.controller.closePrivate()
                            activity.controller.switchProfile(originalProfile)
                            activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage); activity.home.persist()
                        }
                        assertEquals(originalProfile, onMain { activity.home.profileKey })
                        assertEquals(originalProfile, context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
                        assertEquals(originalTheme, onMain { activity.home.theme }); assertEquals(originalLanguage, onMain { activity.home.language })
                        assertEquals(originalEngine, onMain { activity.home.searchEngine })
                        assertEquals(originalSyncEngine, onMain { activity.home.lastSyncableSearchEngine })
                        assertEquals(originalWindows, windows())
                        proof.put("restoration", JSONObject().put("profileRestored", true).put("persistedProfileRestored", true)
                            .put("themeRestored", true).put("languageRestored", true).put("engineRestored", true)
                            .put("syncEngineRestored", true).put("ordinaryWindowsPreserved", true)
                            .put("ordinaryWindowCountBefore", originalWindows.size).put("ordinaryWindowCountAfter", windows().size))
                        onMain { activity.finish() }
                    } catch (cleanup: Throwable) {
                        if (primary == null) throw cleanup else primary.addSuppressed(cleanup)
                    }
                }
            }
            assertEquals(12, cases.length()); assertEquals(2, themes.length()); assertEquals(2, dispatches.length())
            proof.put("requests", transport.snapshot()).put("passed", true)
            write("home61-search.json", proof)
        } catch (failure: Throwable) {
            proof.put("requests", transport.snapshot()).put("passed", false).put("phase", phase).put("errorType", failure.javaClass.simpleName)
            write("home61-search-failed.json", proof)
            throw failure
        }
    }

    private fun write(name: String, value: JSONObject) {
        val bytes = value.toString(2).toByteArray(Charsets.UTF_8)
        check(bytes.size <= 512 * 1024) { "Native search evidence exceeds its bounded size" }
        File(evidence, name).writeBytes(bytes)
    }

    private class RequestRecord(val id: Int, val engine: String, val query: String, val url: String, val held: Boolean) {
        @Volatile var cancelled = false
        @Volatile var cancelledBeforeDelivery = false
        @Volatile var delivered = false
        @Volatile var returned = false
        var released = false
        var continuation: Continuation<String?>? = null
        fun json() = JSONObject().put("id", id).put("engine", engine).put("query", query).put("url", url).put("held", held)
            .put("cancelled", cancelled).put("cancelledBeforeDelivery", cancelledBeforeDelivery)
            .put("delivered", delivered).put("returned", returned)
    }

    /** A cancelled held response is deliberately delivered late, so the actual
     * service and editor must reject it. This fixture never opens a socket. */
    private class FixtureTransport : SearchSuggestionTransport {
        private val records = ArrayList<RequestRecord>()
        private val held = HashSet<Pair<String, String>>()
        private val routes = mapOf(
            "www.google.com/complete/search" to ("google" to "q"), "suggest.yandex.ru/suggest-ff.cgi" to ("yandex" to "part"),
            "ac.duckduckgo.com/ac/" to ("duckduckgo" to "q"), "www.bing.com/osjson.aspx" to ("bing" to "query"),
            "www.baidu.com/su" to ("baidu" to "wd"), "ac.search.naver.com/nx/ac" to ("naver" to "q"),
            "suggest.seznam.cz/fulltext_ff" to ("seznam" to "phrase"), "coccoc.com/composer/autocomplete" to ("coccoc" to "q"),
            "ac.ecosia.org/autocomplete" to ("ecosia" to "q"), "search.brave.com/api/suggest" to ("brave" to "q"),
            "search.yahoo.com/sugg/os" to ("yahoo" to "command"))
        @Synchronized fun hold(engine: String, query: String) { held.add(engine to query) }
        @Synchronized fun count() = records.size
        @Synchronized fun latest(engine: String, query: String) = records.lastOrNull { it.engine == engine && it.query == query }
        @Synchronized fun snapshot() = JSONArray(records.map { it.json() })
        override fun newCall(url: String): SearchSuggestionCall {
            val uri = URI(url)
            check(uri.scheme == "https" && uri.rawUserInfo == null && uri.fragment == null && uri.port == -1)
            val (engine, parameter) = requireNotNull(routes[uri.host + uri.rawPath]) { "Unexpected suggestion provider route" }
            val parameters = uri.rawQuery.split('&').map { it.split('=', limit = 2) }
                .map { URLDecoder.decode(it[0], "UTF-8") to URLDecoder.decode(it.getOrElse(1) { "" }, "UTF-8") }
            check(parameters.map { it.first }.distinct().size == parameters.size)
            val query = parameters.single { it.first == parameter }.second
            check(query.startsWith("mouse61 ")) { "Only synthetic owned queries may enter this transport" }
            val record = synchronized(this) {
                check(records.size < 64)
                RequestRecord(records.size + 1, engine, query, url, held.remove(engine to query)).also(records::add)
            }
            return object : SearchSuggestionCall {
                override fun cancel() = synchronized(this@FixtureTransport) {
                    record.cancelled = true
                    if (!record.delivered) record.cancelledBeforeDelivery = true
                }
                override suspend fun execute(): String? {
                    val value = if (record.held) suspendCoroutine<String?> { continuation ->
                        val deliver = synchronized(this@FixtureTransport) {
                            if (record.released) { record.delivered = true; true }
                            else { record.continuation = continuation; false }
                        }
                        if (deliver) continuation.resume(body(record))
                    } else synchronized(this@FixtureTransport) { record.delivered = true; body(record) }
                    record.returned = true
                    return value
                }
            }
        }
        fun release(id: Int) {
            val pair = synchronized(this) {
                val record = records.single { it.id == id }
                if (record.released) return
                record.released = true
                record.continuation?.let { record.continuation = null; record.delivered = true; it to body(record) }
            }
            pair?.let { it.first.resume(it.second) }
        }
        fun releaseAll() { val ids = synchronized(this) { records.filter { it.held }.map { it.id } }; ids.forEach(::release) }
        private fun body(record: RequestRecord) = JSONArray().put(record.query).put(JSONArray(rows(record.engine, record.query))).toString()
        companion object {
            fun rows(engine: String, query: String) = listOf("$query $engine alpha", "$query $engine beta",
                "$query $engine a longer suggestion that must stay inside the visible search panel")
        }
    }
}
