package black.mouse.home

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.WindowManager
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import black.mouse.home.engine.HomePreviewKey
import black.mouse.home.engine.HomePreviewStore
import black.mouse.home.engine.previewSha
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoSession
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.roundToInt

/** Actual Gecko pages and original native frames. No physical-phone acceptance. */
@RunWith(AndroidJUnit4::class)
class HomePreview63NativeTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private var fixtureBase = ""
    private val fixtureProfiles = mutableSetOf<String>()
    private var lastEditorObservation = JSONObject()
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val store get() = HomePreviewStore(File(context.noBackupFilesDir, "home-previews-v1"))
    private fun <T> onMain(action: () -> T): T {
        var value: Result<T>? = null
        instrumentation.runOnMainSync { value = runCatching(action) }
        return requireNotNull(value).getOrThrow()
    }
    private fun current(): MainActivity = onMain {
        ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()?.takeUnless { it.isFinishing || it.isDestroyed }
    }.let { requireNotNull(it) }.also { activity = it }
    private fun eventually(message: String, timeout: Long = 20000, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < end) {
            compose.waitForIdle()
            if (condition()) return
            SystemClock.sleep(100)
        }
        fail(message)
    }
    private fun click(tag: String) {
        HomeNativeNavigation.action(device, tag, settle = { compose.waitForIdle() }).click()
        compose.waitForIdle()
    }
    private fun window(id: String) = onMain { activity.home.windows.single { it.id == id } }
    private fun normalWindows() = onMain { activity.home.windows.filterNot { it.privateMode }
        .map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() }
    private fun preview(id: String) = onMain { activity.controller.previewFor(activity.home.windows.single { it.id == id }) }
    private fun key(id: String) = requireNotNull(onMain { HomePreviewKey.of(activity.home.profileKey, activity.home.windows.single { it.id == id }) })
    private fun encoded(id: String) = store.read(key(id))
    /** Read the existing AtomicFile bytes; do not manufacture or rewrite state
     * for the evidence. Both snapshots belong only to this disposable fixture.
     */
    private fun persistedHome(profile: String): JSONObject = onMain {
        check(profile in fixtureProfiles && activity.home.profileKey == profile && !activity.home.privateMode &&
            activity.accountReady && !activity.startupLocked)
        val bytes = android.util.AtomicFile(File(context.filesDir, "home/$profile.json")).readFully()
        check(bytes.size in 1..1024 * 1024)
        val utf8 = bytes.toString(Charsets.UTF_8)
        check(utf8.toByteArray(Charsets.UTF_8).contentEquals(bytes))
        JSONObject(utf8).getJSONArray("history")
        JSONObject().put("utf8", utf8).put("size", bytes.size).put("sha256", previewSha(bytes))
    }
    private fun historyCount(snapshot: JSONObject, url: String): Int {
        val history = JSONObject(snapshot.getString("utf8")).getJSONArray("history")
        return (0 until history.length()).count { history.getJSONObject(it).getString("url") == url }
    }
    private fun bounds(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun composeBounds(tag: String): Rect {
        val r = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val offset = onMain { IntArray(2).also(activity.window.decorView::getLocationOnScreen) }
        return Rect(r.left.roundToInt() + offset[0], r.top.roundToInt() + offset[1],
            r.right.roundToInt() + offset[0], r.bottom.roundToInt() + offset[1])
    }
    private data class FrameOwner(val activity: MainActivity, val profile: String, val window: String, val url: String,
                                  val overview: Boolean, val windows: List<String>)
    private fun freezeOwner() = onMain { FrameOwner(activity, activity.home.profileKey, activity.home.activeWindowId,
        activity.home.current?.url.orEmpty(), activity.controller.overviewVisible,
        activity.home.windows.filterNot { it.privateMode }.map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted()) }
    private fun guard(expected: FrameOwner): JSONObject = onMain {
        val values = linkedMapOf(
            "activityResumed" to (ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull() === activity),
            "focused" to activity.hasWindowFocus(),
            "sameProfile" to (activity.home.profileKey in fixtureProfiles),
            "publicMode" to !activity.home.privateMode,
            "nonSecure" to (activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0),
            "accountUnlocked" to (activity.accountReady && !activity.startupLocked),
            "controllerReady" to activity.controller.ready,
            "sameActivity" to (activity === expected.activity),
            "sameOwnerProfile" to (activity.home.profileKey == expected.profile),
            "sameWindow" to (activity.home.activeWindowId == expected.window),
            "sameUrl" to (activity.home.current?.url == expected.url),
            "samePresentation" to (activity.controller.overviewVisible == expected.overview),
            "sameWorkspace" to (activity.home.windows.filterNot { it.privateMode }
                .map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() == expected.windows),
            "ownedFixtureUrl" to (expected.url == HomeUrls.START || Regex(Regex.escape(fixtureBase) + "/preview-[abcd]").matches(expected.url)),
            "pageSessionBound" to (expected.overview || (activity.controller.activeSession != null &&
                activity.controller.visibleBrowserView()?.session === activity.controller.activeSession)))
        JSONObject(values).put("allowed", values.values.all { it })
    }
    private fun binding(file: File, bitmap: Bitmap? = null): JSONObject = JSONObject()
        .put("file", file.name).put("size", file.length()).put("sha256", previewSha(file.readBytes())).also {
            if (bitmap != null) it.put("width", bitmap.width).put("height", bitmap.height)
        }
    private fun probes(bitmap: Bitmap, r: Rect): JSONArray = JSONArray().also { rows ->
        for (y in listOf(55, 70, 85)) for (x in listOf(23, 77)) {
            val px = r.left + r.width() * x / 100; val py = r.top + r.height() * y / 100
            rows.put(JSONObject().put("x", px).put("y", py).put("argb", bitmap.getPixel(px, py)))
        }
    }
    private fun matches(rows: JSONArray, page: String): Boolean {
        val colors = PreviewPages.colors.getValue(page)
        return (0 until rows.length()).all { index ->
            val actual = rows.getJSONObject(index).getInt("argb"); val expected = colors[index % 2]
            listOf(0, 8, 16, 24).all { shift -> abs((actual ushr shift and 255) - (expected ushr shift and 255)) <= 18 }
        }
    }
    private fun frame(phase: String, cards: List<Pair<String, String>> = emptyList(),
                      page: Pair<String, String>? = null, absent: Boolean = false): JSONObject {
        val end = SystemClock.elapsedRealtime() + 15000
        val expectedOwner = freezeOwner()
        val png = File(evidence, "home63-preview-$phase.png"); val xml = File(evidence, "home63-preview-$phase.xml")
        png.delete(); xml.delete()
        while (SystemClock.elapsedRealtime() < end) {
            compose.waitForIdle()
            val before = guard(expectedOwner); check(before.getBoolean("allowed"))
            val cardBounds = cards.map { (id, name) -> Triple(id, name,
                composeBounds("home_grid_window_$id") to composeBounds("home_grid_preview_$id")) }
            val pageBounds = if (page == null) null else onMain { requireNotNull(activity.controller.browserBounds()) }
            val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            try {
                check(guard(expectedOwner).getBoolean("allowed"))
                val rows = JSONArray()
                var pixelsMatch = true
                for ((id, name, rectangles) in cardBounds) {
                    val samples = probes(bitmap, rectangles.second)
                    val present = preview(id) != null
                    pixelsMatch = pixelsMatch && present != absent && (matches(samples, name) != absent)
                    rows.put(JSONObject().put("windowId", id).put("page", name).put("bounds", bounds(rectangles.first))
                        .put("imageBounds", bounds(rectangles.second)).put("previewPresent", present).put("probes", samples))
                }
                val pageRow = page?.let { (id, name) ->
                    val samples = probes(bitmap, requireNotNull(pageBounds))
                    pixelsMatch = pixelsMatch && matches(samples, name)
                    JSONObject().put("windowId", id).put("page", name).put("bounds", bounds(pageBounds)).put("probes", samples)
                }
                if (pixelsMatch && guard(expectedOwner).getBoolean("allowed")) {
                    try {
                        png.outputStream().use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
                        check(guard(expectedOwner).getBoolean("allowed"))
                        device.dumpWindowHierarchy(xml)
                        check(guard(expectedOwner).getBoolean("allowed"))
                        val result = JSONObject().put("phase", phase).put("screenshot", binding(png, bitmap)).put("hierarchy", binding(xml))
                            .put("profile", expectedOwner.profile).put("activeWindowId", expectedOwner.window).put("url", expectedOwner.url)
                            .put("windowSnapshot", JSONArray(expectedOwner.windows)).put("overview", expectedOwner.overview).put("captureGuard", before)
                            .put("cards", rows).put("page", pageRow ?: JSONObject.NULL)
                        check(guard(expectedOwner).getBoolean("allowed"))
                        return result
                    } catch (error: Throwable) { png.delete(); xml.delete(); throw error }
                }
            } finally { bitmap.recycle() }
            SystemClock.sleep(100)
        }
        error("The real $phase frame never displayed its expected page pixels")
    }
    private fun cacheFile(name: String, bytes: ByteArray): JSONObject {
        val file = File(evidence, "home63-preview-cache-$name.png").apply { writeBytes(bytes) }
        val bitmap = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
        return try { binding(file, bitmap).put("probes", probes(bitmap, Rect(0, 0, bitmap.width, bitmap.height))) }
        finally { bitmap.recycle() }
    }
    /** Gecko exposes native text, description and hint separately. Observe
     * the real owned EditText; a value fallback must identify exactly one node.
     */
    private fun realEditor(expectedValue: String? = null): UiObject2? {
        val owner = freezeOwner()
        val allowed = guard(owner).getBoolean("allowed") && !owner.overview
        lastEditorObservation = JSONObject().put("ownerExactFixture", allowed).put("matched", false)
        if (!allowed) return null
        val configurator = Configurator.getInstance()
        val previousIdle = configurator.waitForIdleTimeout
        configurator.setWaitForIdleTimeout(0L)
        try {
            if (Build.VERSION.SDK_INT >= 34) assertTrue(instrumentation.uiAutomation.clearCache())
            val page = owner.url.substringAfterLast("/preview-")
            fun ownedValue(value: String?): Boolean = value != null && value.length <= 128 &&
                (Regex("retained-" + Regex.escape(page) + "-[1-9][0-9]{0,8}").matches(value) ||
                    (page == "a" && value in setOf("unsent-preview-a", "unsent-during-queue")))
            val candidates = device.findObjects(By.pkg(context.packageName).clazz("android.widget.EditText")).filter {
                val value = it.text
                it.resourceName.orEmpty().substringAfterLast('/') !in setOf("home_address", "home_address_bar") &&
                    !it.visibleBounds.isEmpty && ownedValue(value) && (expectedValue == null || value == expectedValue)
            }
            val labelled = candidates.filter { it.contentDescription == "Retained preview text" }
            val node = if (labelled.size == 1) labelled.single() else if (labelled.isEmpty() && candidates.size == 1) candidates.single() else null
            val stillOwned = guard(owner).getBoolean("allowed")
            lastEditorObservation = JSONObject().put("ownerExactFixture", stillOwned)
                .put("labelMatches", labelled.size).put("valueMatches", candidates.size)
                .put("expectedValue", expectedValue ?: JSONObject.NULL).put("matched", node != null && stillOwned)
            if (node == null || !stillOwned) return null
            lastEditorObservation.put("matchedBy", if (labelled.size == 1) "label" else "unique-native-value")
                .put("class", node.className).put("value", node.text).put("focused", node.isFocused)
            return node
        } finally { configurator.setWaitForIdleTimeout(previousIdle) }
    }

    private fun firstPageReady(fixture: PreviewPages, windowId: String, trace: MutableList<JSONObject>): Boolean {
        val observed = onMain {
            val view = activity.controller.visibleBrowserView()
            val session = activity.controller.activeSession
            JSONObject().put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
                .put("loading", activity.controller.currentStatus.loading).put("pageErrorPresent", activity.controller.currentStatus.error != null)
                .put("visibleBrowserView", view != null).put("activeSessionPresent", session != null)
                .put("activeSessionId", session?.let(System::identityHashCode) ?: JSONObject.NULL)
                .put("visibleViewSessionId", view?.session?.let(System::identityHashCode) ?: JSONObject.NULL)
                .put("viewMatchesActiveSession", view != null && session != null && view.session === session)
                .put("expectedWindowSelected", activity.home.activeWindowId == windowId)
        }
        val editor = realEditor("retained-a-1")
        val failed = listOfNotNull(
            "pageStillLoading".takeIf { observed.getBoolean("loading") },
            "visibleBrowserViewMissing".takeIf { !observed.getBoolean("visibleBrowserView") },
            "expectedWindowNotSelected".takeIf { !observed.getBoolean("expectedWindowSelected") },
            "realExpectedEditorMissing".takeIf { editor == null })
        observed.put("editor", JSONObject(lastEditorObservation.toString())).put("pageGets", fixture.count("a"))
            .put("lastFalseConditions", JSONArray(failed))
        trace.add(observed)
        while (trace.size > 32) trace.removeAt(0)
        return failed.isEmpty()
    }

    /** Passive metadata only. Before the tap, do not touch the warm session's
     * lazy accessibility getter: the product must initialize its provider.
     */
    private fun selectionObservation(expected: GeckoSession, windowId: String, fixture: PreviewPages,
                                     afterTap: Boolean): JSONObject {
        val owner = freezeOwner()
        val before = guard(owner)
        fun owned(value: JSONObject) = value.keys().asSequence()
            .filterNot { it in setOf("allowed", "controllerReady", "pageSessionBound") }
            .all { value.getBoolean(it) } && owner.windows.all { row ->
                row.substringAfterLast('\u0000').let { url -> url == HomeUrls.START ||
                    Regex(Regex.escape(fixtureBase) + "/preview-[abcd]").matches(url) } }
        val row = JSONObject().put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
            .put("afterTap", afterTap).put("captureGuardBefore", before)
            .put("ownerExactFixture", false).put("pageGets", fixture.count("b"))
        if (!owned(before)) return row
        val state = onMain {
            val controller = activity.controller
            JSONObject().put("expectedSessionId", System.identityHashCode(expected))
                .put("activeSessionId", controller.activeSession?.let(System::identityHashCode) ?: JSONObject.NULL)
                .put("mappedSessionMatchesExpected", controller.sessions[windowId] === expected)
                .put("expectedWindowSelected", activity.home.activeWindowId == windowId)
                .put("overview", controller.overviewVisible).put("loading", controller.currentStatus.loading)
                .put("expectedPageLoading", controller.status[windowId]?.loading ?: JSONObject.NULL)
                .put("pageErrorPresent", controller.currentStatus.error != null).also { observed ->
                    if (afterTap) {
                        val view = controller.visibleBrowserView()
                        val bound = view?.session
                        observed.put("visibleBrowserView", view != null)
                            .put("visibleViewSessionId", bound?.let(System::identityHashCode) ?: JSONObject.NULL)
                            .put("viewMatchesExpectedSession", bound === expected)
                        if (view != null && bound != null) {
                            // setSession already initialized this bound provider;
                            // observing its view neither primes nor replaces it.
                            observed.put("providerViewMatchesVisible", bound.accessibility.view === view)
                                .put("viewShown", view.isShown).put("viewAttached", view.isAttachedToWindow)
                                .put("viewFocused", view.isFocused).put("viewWindowFocused", view.hasWindowFocus())
                                .put("displayId", view.display?.displayId ?: JSONObject.NULL)
                                .put("importantForAccessibility", view.importantForAccessibility)
                                .put("importantForAutofill", view.importantForAutofill)
                                .put("viewBounds", bounds(Rect().also { view.getGlobalVisibleRect(it) }))
                        }
                    }
                }
        }
        val after = guard(owner)
        row.put("captureGuardAfter", after)
        if (owned(after)) row.put("ownerExactFixture", true).put("state", state)
        return row
    }

    /** Failure evidence is captured before cleanup, only while the exact
     * disposable public fixture still owns the focused native window.
     */
    private fun failureDiagnostics(fixture: PreviewPages, trace: List<JSONObject>) {
        val png = File(evidence, "home63-preview-failure.png")
        val xml = File(evidence, "home63-preview-failure.xml")
        png.delete(); xml.delete()
        val owner = freezeOwner()
        fun captureGuard(): JSONObject = guard(owner)
        fun exactFixture(value: JSONObject): Boolean = value.keys().asSequence()
            .filterNot { it in setOf("allowed", "controllerReady") }.all { value.getBoolean(it) } &&
            owner.windows.all { row -> row.substringAfterLast('\u0000').let { url ->
                url == HomeUrls.START || Regex(Regex.escape(fixtureBase) + "/preview-[abcd]").matches(url) } }
        val before = captureGuard()
        val record = JSONObject().put("schema", "mouse-home63-preview-failure-diagnostics/v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("passed", false)
            .put("captureGuardBefore", before).put("metadataOnly", true)
            .put("firstPageObservations", JSONArray(trace.takeLast(32)))
            .put("lastFalseConditions", trace.lastOrNull()?.optJSONArray("lastFalseConditions") ?: JSONArray())
            .put("fixtureRequests", fixture.diagnostics())
        if (exactFixture(before)) {
            record.put("profile", owner.profile).put("windowId", owner.window).put("url", owner.url).put("overview", owner.overview)
            try {
                val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
                try {
                    check(exactFixture(captureGuard()))
                    png.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
                    check(exactFixture(captureGuard()))
                    device.dumpWindowHierarchy(xml)
                    val after = captureGuard(); check(exactFixture(after))
                    record.put("captureGuardAfter", after).put("metadataOnly", false)
                        .put("screenshot", binding(png, bitmap)).put("hierarchy", binding(xml))
                } finally { bitmap.recycle() }
            } catch (error: Throwable) {
                png.delete(); xml.delete()
                record.put("captureErrorClass", error.javaClass.name).put("metadataOnly", true)
            }
        }
        val bytes = record.toString(2).toByteArray(Charsets.UTF_8)
        check(bytes.size <= 512 * 1024)
        File(evidence, "home63-preview-failure-diagnostics.json").writeBytes(bytes)
    }

    private fun form(value: String? = null): String {
        val node = realEditor() ?: error("The real Gecko form is missing")
        if (value != null) {
            node.click()
            eventually("The real page editor and keyboard must be focused") {
                realEditor()?.isFocused == true && onMain {
                    ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
                }
            }
            requireNotNull(realEditor()).text = value
            device.pressBack()
            eventually("The keyboard must close without navigating the page") {
                onMain { ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == false }
            }
        }
        return requireNotNull(realEditor(value)?.text)
    }

    @Test fun lastPagePreviewsSurviveAndFillBeforeSelection() {
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device, settle = { compose.waitForIdle() })
        eventually("Unlocked Home must be ready") { runCatching { current(); onMain { activity.accountReady && !activity.startupLocked && activity.controller.ready } }.getOrDefault(false) }
        val originalProfile = onMain { activity.home.profileKey }
        val originalWindows = normalWindows()
        val originalTheme = onMain { activity.home.theme }; val originalLanguage = onMain { activity.home.language }
        val fixture = PreviewPages()
        fixtureBase = fixture.url("a").substringBeforeLast('/')
        val proof = JSONObject().put("schema", "mouse-home63-window-previews/v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("actualNativeUi", true).put("nativeTestMethods", 1)
            .put("package", context.packageName).put("versionCode", BuildConfig.VERSION_CODE).put("sdk", Build.VERSION.SDK_INT)
            .put("passed", false)
        val frames = JSONArray()
        val firstPageObservations = mutableListOf<JSONObject>()
        try {
            val fixtureProfile = onMain { activity.home.newGuest().also { fixtureProfiles.add(it); activity.controller.switchProfile(it) }
                .also { activity.home.chooseTheme("light"); activity.home.chooseLanguage("en") } }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device, settle = { compose.waitForIdle() })
            onMain { activity.controller.open(fixture.url("a")) }
            val a = onMain { activity.home.activeWindowId }
            eventually("The actual first page must finish") { firstPageReady(fixture, a, firstPageObservations) }
            assertEquals("unsent-preview-a", form("unsent-preview-a"))
            val originalSession = onMain { requireNotNull(activity.controller.activeSession) }
            val getsBeforeHome = fixture.count("a"); assertEquals(1, getsBeforeHome)
            frames.put(frame("loaded", page = a to "a"))
            click("home_burrow")
            eventually("Home must retain the first real page image") { preview(a) != null && encoded(a) != null }
            frames.put(frame("home", listOf(a to "a")))
            click("home_grid_window_$a")
            eventually("The old page must return without a new session") { onMain { activity.controller.visibleBrowserView()?.session === originalSession } && realEditor("unsent-preview-a") != null }
            assertEquals("unsent-preview-a", form())
            proof.put("retainedForm", JSONObject().put("valueBefore", "unsent-preview-a").put("valueAfter", form())
                .put("sessionBefore", System.identityHashCode(originalSession)).put("sessionAfter", onMain { System.identityHashCode(activity.controller.activeSession) })
                .put("pageGetsBefore", getsBeforeHome).put("pageGetsAfter", fixture.count("a")))
            onMain { activity.controller.newWindow(false) }
            val blank = onMain { activity.home.activeWindowId }
            eventually("The retained cache must be durable") { encoded(a) != null }
            val originalCache = requireNotNull(encoded(a))
            val getsBeforeRecreate = fixture.count("a")
            val oldActivity = activity
            val oldController = onMain { activity.controller }
            val restoreStart = SystemClock.elapsedRealtime()
            onMain { activity.recreate() }
            eventually("A new controller must restore Home from disk before selecting a page") {
                runCatching { current(); activity !== oldActivity && onMain { activity.controller !== oldController &&
                    activity.home.profileKey == fixtureProfile && activity.home.activeWindowId == blank && activity.controller.overviewVisible &&
                    activity.accountReady && !activity.startupLocked && activity.controller.ready } && preview(a) != null }.getOrDefault(false)
            }
            val restoredCache = requireNotNull(encoded(a))
            assertArrayEquals(originalCache, restoredCache)
            assertEquals(getsBeforeRecreate, fixture.count("a"))
            assertFalse(onMain { activity.controller.sessions.containsKey(a) })
            frames.put(frame("restored", listOf(a to "a")))
            proof.put("restore", JSONObject().put("newActivity", activity !== oldActivity).put("newController", onMain { activity.controller !== oldController })
                .put("windowId", a).put("selectedWindowId", blank).put("pageGetsBefore", getsBeforeRecreate).put("pageGetsAfter", fixture.count("a"))
                .put("pageSessionCreated", false).put("elapsedMs", SystemClock.elapsedRealtime() - restoreStart)
                .put("original", cacheFile("original", originalCache)).put("restored", cacheFile("restored", restoredCache)))
            // Keep one real user form alive while the other cards fill. It must
            // retain its exact session, current selection and unsent value.
            click("home_grid_window_$a")
            eventually("The explicitly selected page must be usable") { onMain { !activity.controller.currentStatus.loading && activity.controller.visibleBrowserView() != null } && realEditor("retained-a-2") != null }
            assertEquals("unsent-during-queue", form("unsent-during-queue"))
            val userSession = onMain { requireNotNull(activity.controller.activeSession) }
            click("home_burrow")
            val room = onMain { activity.home.activeRoomId }
            val b = HomeWindow(roomId = room, url = fixture.url("b"), title = "Preview B")
            val c = HomeWindow(roomId = room, url = fixture.url("c"), title = "Preview C")
            onMain { activity.home.windows.addAll(listOf(b, c)); activity.home.changed() }
            val beforeQueue = normalWindows()
            val selectedBeforeQueue = onMain { activity.home.activeWindowId }
            val queueOwner = freezeOwner()
            val retryObservations = mutableListOf<JSONObject>()
            var rejectedBeforePaint: JSONObject? = null
            var retainedAfterPaint: JSONObject? = null
            var unexpectedRetainedFrame: JSONObject? = null
            var retrySession: GeckoSession? = null
            var retryPassed = false
            fun observeRetry(): JSONObject {
                val before = guard(queueOwner)
                val row = JSONObject().put("observedElapsedMs", SystemClock.elapsedRealtime())
                    .put("captureGuardBefore", before).put("ownerExactFixture", false)
                    .put("pageGets", fixture.count("c")).put("paintControl", fixture.paintDiagnostics())
                if (!before.getBoolean("allowed")) return row
                val state = onMain {
                    val controller = activity.controller
                    val status = controller.previewAttemptStatus(fixtureProfile, c.id)
                    if (status == null) null else JSONObject()
                        .put("sessionId", controller.sessions[c.id]?.let(System::identityHashCode) ?: JSONObject.NULL)
                        .put("currentUrlMatchesFixture", activity.home.windows.singleOrNull { it.id == c.id }?.url == fixture.url("c"))
                        .put("loading", controller.status[c.id]?.loading ?: JSONObject.NULL)
                        .put("attempts", status.attempts).put("nullFrames", status.nullFrames)
                        .put("rejectedFrames", status.rejectedFrames).put("captureFailures", status.captureFailures)
                        .put("retained", status.retained).put("startedElapsedMs", status.startedElapsedMs)
                        .put("deadlineElapsedMs", status.deadlineElapsedMs).put("running", status.running)
                        .put("inFlight", status.inFlight).put("retryPending", status.retryPending)
                }
                val after = guard(queueOwner)
                row.put("captureGuardAfter", after)
                if (after.getBoolean("allowed")) row.put("ownerExactFixture", true).put("state", state ?: JSONObject.NULL)
                return row
            }
            fun preserveUnexpectedRetainedFrame() {
                val png = File(evidence, "home63-preview-cache-unexpected-c.png")
                png.delete()
                val before = guard(queueOwner)
                val record = JSONObject().put("saved", false).put("captureGuardBefore", before)
                unexpectedRetainedFrame = record
                if (!before.getBoolean("allowed")) {
                    record.put("skippedReason", "fixture-owner-not-allowed")
                    return
                }
                try {
                    // Preserve the actual owned cache bytes; do not redraw or
                    // invent the pixels that the product accepted as content.
                    val bytes = requireNotNull(encoded(c.id))
                    check(bytes.size in 1..2 * 1024 * 1024)
                    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                    check(options.outMimeType == "image/png" && options.outWidth in 2..360 && options.outHeight in 2..720)
                    check(preview(c.id) != null && guard(queueOwner).getBoolean("allowed"))
                    png.writeBytes(bytes)
                    val after = guard(queueOwner)
                    record.put("captureGuardAfter", after)
                    check(after.getBoolean("allowed"))
                    record.put("original", binding(png).put("width", options.outWidth).put("height", options.outHeight))
                        .put("bitmapBounds", bounds(Rect(0, 0, options.outWidth, options.outHeight)))
                    check(guard(queueOwner).getBoolean("allowed"))
                    record.put("saved", true)
                } catch (error: Throwable) {
                    png.delete()
                    record.remove("original"); record.remove("bitmapBounds")
                    record.put("captureErrorClass", error.javaClass.name)
                }
            }
            fun saveRetryDiagnostics() {
                val bytes = JSONObject().put("schema", "mouse-home63-preview-retry-diagnostics/v1")
                    .put("fixture", true).put("physicalPhoneVerified", false).put("passed", retryPassed)
                    .put("profile", fixtureProfile).put("windowId", c.id)
                    .put("rejectedBeforePaint", rejectedBeforePaint ?: JSONObject.NULL)
                    .put("retainedAfterPaint", retainedAfterPaint ?: JSONObject.NULL)
                    .put("unexpectedRetainedFrame", unexpectedRetainedFrame ?: JSONObject.NULL)
                    .put("observations", JSONArray(retryObservations)).put("paintControl", fixture.paintDiagnostics())
                    .put("fixtureRequests", fixture.diagnostics()).toString(2).toByteArray(Charsets.UTF_8)
                check(bytes.size <= 512 * 1024)
                File(evidence, "home63-preview-retry-diagnostics.json").writeBytes(bytes)
            }
            try {
                eventually("Both never-selected visible pages must acquire real previews", 45000) {
                    val observed = observeRetry()
                    retryObservations.add(observed)
                    while (retryObservations.size > 32) retryObservations.removeAt(0)
                    val state = observed.optJSONObject("state")
                    val control = observed.getJSONObject("paintControl")
                    if (rejectedBeforePaint == null && state != null && observed.getBoolean("ownerExactFixture") &&
                        state.getBoolean("currentUrlMatchesFixture") && state.getInt("rejectedFrames") > 0 &&
                        !state.getBoolean("loading") && state.getBoolean("running") &&
                        control.getInt("requests") == 1 && control.getBoolean("waiting")) {
                        assertFalse(state.getBoolean("retained")); assertNull(preview(c.id)); assertNull(encoded(c.id))
                        rejectedBeforePaint = observed
                        retrySession = onMain { requireNotNull(activity.controller.sessions[c.id]) }
                        fixture.releasePaint()
                    }
                    preview(b.id) != null && preview(c.id) != null && encoded(b.id) != null && encoded(c.id) != null
                }
                retainedAfterPaint = observeRetry()
                if (rejectedBeforePaint == null && retainedAfterPaint?.optJSONObject("state")?.optBoolean("retained") == true) {
                    runCatching { preserveUnexpectedRetainedFrame() }.onFailure {
                        unexpectedRetainedFrame = JSONObject().put("saved", false).put("captureErrorClass", it.javaClass.name)
                    }
                }
                val before = requireNotNull(rejectedBeforePaint).getJSONObject("state")
                val after = requireNotNull(retainedAfterPaint).getJSONObject("state")
                assertTrue("A real rejected blank frame must be retried", after.getInt("attempts") >= 2 && after.getInt("rejectedFrames") > 0)
                assertTrue(after.getBoolean("retained")); assertFalse(after.getBoolean("running"))
                assertFalse(after.getBoolean("inFlight")); assertFalse(after.getBoolean("retryPending"))
                assertEquals(12000L, before.getLong("deadlineElapsedMs") - before.getLong("startedElapsedMs"))
                assertEquals(before.getLong("startedElapsedMs"), after.getLong("startedElapsedMs"))
                assertEquals(before.getLong("deadlineElapsedMs"), after.getLong("deadlineElapsedMs"))
                assertEquals(before.getInt("sessionId"), after.getInt("sessionId"))
                assertSame(requireNotNull(retrySession), onMain { activity.controller.sessions[c.id] })
                val control = fixture.paintDiagnostics()
                assertEquals(1, fixture.count("c")); assertEquals(1, control.getInt("requests"))
                assertEquals(200, control.getInt("responseStatus")); assertFalse(control.getBoolean("waiting"))
                assertTrue(control.getLong("releasedElapsedMs") >= requireNotNull(rejectedBeforePaint).getLong("observedElapsedMs"))
                assertTrue(control.getLong("finishedElapsedMs") >= control.getLong("releasedElapsedMs"))
                assertTrue(control.getLong("finishedElapsedMs") < after.getLong("deadlineElapsedMs"))
                retryPassed = true
            } finally {
                runCatching { saveRetryDiagnostics() }.onFailure { proof.put("retryDiagnosticErrorClass", it.javaClass.name) }
            }
            assertEquals(beforeQueue, normalWindows())
            assertEquals(selectedBeforeQueue, onMain { activity.home.activeWindowId })
            assertSame(userSession, onMain { activity.controller.activeSession })
            assertEquals(1, fixture.count("b")); assertEquals(1, fixture.count("c")); assertEquals(1, fixture.maxConcurrent())
            frames.put(frame("preloaded", listOf(a to "a", b.id to "b", c.id to "c")))
            val bSession = onMain { requireNotNull(activity.controller.sessions[b.id]) }
            val getsBeforeSelection = fixture.count("b")
            val historyBeforeTap = persistedHome(fixtureProfile)
            assertEquals("Background page B must not become browsing history", 0, historyCount(historyBeforeTap, fixture.url("b")))
            assertEquals("Background page C must not become browsing history", 0, historyCount(historyBeforeTap, fixture.url("c")))
            proof.put("queue", JSONObject().put("windowsBefore", JSONArray(beforeQueue)).put("windowsAfter", JSONArray(normalWindows()))
                .put("selectedBefore", selectedBeforeQueue).put("selectedAfter", onMain { activity.home.activeWindowId })
                .put("sessionBefore", System.identityHashCode(userSession)).put("sessionAfter", onMain { System.identityHashCode(activity.controller.activeSession) })
                .put("preloadedIds", JSONArray(listOf(b.id, c.id))).put("pageGets", JSONObject().put("b", fixture.count("b")).put("c", fixture.count("c")))
                .put("maximumConcurrentPageRequests", fixture.maxConcurrent()).put("requests", fixture.requests()))
            val beforeSelection = selectionObservation(bSession, b.id, fixture, afterTap = false)
            val selectionObservations = mutableListOf<JSONObject>()
            var selectionPassed = false
            fun saveSelectionDiagnostics() {
                val bytes = JSONObject().put("schema", "mouse-home63-preview-selection-diagnostics/v1")
                    .put("fixture", true).put("physicalPhoneVerified", false).put("passed", selectionPassed)
                    .put("beforeSelection", beforeSelection).put("observations", JSONArray(selectionObservations))
                    .put("fixtureRequests", fixture.diagnostics()).toString(2).toByteArray(Charsets.UTF_8)
                check(bytes.size <= 512 * 1024)
                File(evidence, "home63-preview-selection-diagnostics.json").writeBytes(bytes)
            }
            saveSelectionDiagnostics()
            try {
                click("home_grid_window_${b.id}")
                eventually("Selecting a filled card must transfer its exact session") {
                    val sessionMatches = onMain { activity.controller.visibleBrowserView()?.session === bSession }
                    val editorMatches = if (sessionMatches) realEditor("retained-b-1") != null else null
                    val observed = selectionObservation(bSession, b.id, fixture, afterTap = true)
                        .put("sessionPredicate", sessionMatches).put("editorPredicateEvaluated", sessionMatches)
                        .put("editorPredicate", editorMatches ?: JSONObject.NULL)
                    if (sessionMatches) observed.put("editor", JSONObject(lastEditorObservation.toString()))
                    observed.put("lastFalseConditions", JSONArray(listOfNotNull(
                        "expectedSessionNotBound".takeIf { !sessionMatches },
                        "realExpectedEditorMissing".takeIf { editorMatches == false })))
                    selectionObservations.add(observed)
                    while (selectionObservations.size > 32) selectionObservations.removeAt(0)
                    (sessionMatches && editorMatches == true).also { selectionPassed = it }
                }
            } finally {
                runCatching { saveSelectionDiagnostics() }.onFailure {
                    proof.put("selectionDiagnosticErrorClass", it.javaClass.name)
                }
            }
            assertEquals("retained-b-1", form())
            assertEquals(1, fixture.count("b"))
            eventually("An explicit tap must persist the completed page B visit") {
                historyCount(persistedHome(fixtureProfile), fixture.url("b")) == 1
            }
            val historyAfterTap = persistedHome(fixtureProfile)
            assertEquals(1, historyCount(historyAfterTap, fixture.url("b")))
            assertEquals("The unselected page C must remain outside history", 0, historyCount(historyAfterTap, fixture.url("c")))
            proof.put("history", JSONObject().put("profile", fixtureProfile)
                .put("beforeTap", historyBeforeTap).put("afterTap", historyAfterTap))
            frames.put(frame("selected", page = b.id to "b"))
            proof.put("selection", JSONObject().put("windowId", b.id).put("sessionBefore", System.identityHashCode(bSession))
                .put("sessionAfter", onMain { System.identityHashCode(activity.controller.activeSession) }).put("pageGetsBefore", getsBeforeSelection)
                .put("pageGetsAfter", fixture.count("b")).put("formValue", form()))
            onMain { activity.controller.select(a) }
            eventually("The queued work must preserve the original user form") { realEditor("unsent-during-queue") != null && onMain { activity.controller.visibleBrowserView()?.session === userSession } }
            assertEquals("unsent-during-queue", form())
            proof.getJSONObject("queue").put("retainedFormAfter", form())

            // Let the real preview deadline stop a never-painted page. Its
            // first HTTP request remains unanswered until after that deadline;
            // selecting the card must retry the same session exactly once.
            click("home_burrow")
            val d = HomeWindow(roomId = room, url = fixture.url("d"), title = "Preview D")
            val timeoutStartedAt = SystemClock.elapsedRealtime()
            onMain { activity.home.windows.add(d); activity.home.changed() }
            eventually("The slow page must start its first real background request") {
                fixture.count("d") == 1 && onMain { activity.controller.status[d.id]?.loading == true }
            }
            val dSession = onMain { requireNotNull(activity.controller.sessions[d.id]) }
            eventually("The actual preview timeout must stop the unanswered page", 20000) {
                onMain { activity.controller.status[d.id]?.loading == false }
            }
            val timeoutElapsedMs = SystemClock.elapsedRealtime() - timeoutStartedAt
            assertTrue("An early cancellation cannot stand in for the real twelve-second timeout", timeoutElapsedMs >= 12000)
            assertTrue(onMain { activity.controller.overviewVisible && activity.home.activeWindowId == a })
            assertSame(userSession, onMain { activity.controller.activeSession })
            assertSame(dSession, onMain { activity.controller.sessions[d.id] })
            val timeoutGetsBefore = fixture.count("d")
            assertEquals(1, timeoutGetsBefore); assertNull(preview(d.id)); assertNull(encoded(d.id))
            val timeoutHistoryBefore = persistedHome(fixtureProfile)
            assertEquals("The timed-out background request is not a visit", 0, historyCount(timeoutHistoryBefore, fixture.url("d")))
            fixture.releaseFirstTimeoutResponse()
            eventually("The unanswered first request must close before the tap") { fixture.firstTimeoutResponseFinished() }
            click("home_grid_window_${d.id}")
            eventually("Selecting the stopped card must load its second response in the same session") {
                onMain { activity.home.activeWindowId == d.id && activity.controller.visibleBrowserView()?.session === dSession &&
                    !activity.controller.currentStatus.loading } &&
                    realEditor("retained-d-2") != null
            }
            val timeoutSessionAfter = onMain { activity.controller.activeSession }
            val timeoutFormValue = form()
            assertSame(dSession, timeoutSessionAfter)
            assertEquals(2, fixture.count("d")); assertEquals("retained-d-2", timeoutFormValue)
            eventually("Only the successfully selected retry must persist a visit") {
                historyCount(persistedHome(fixtureProfile), fixture.url("d")) == 1
            }
            val timeoutHistoryAfter = persistedHome(fixtureProfile)
            onMain { activity.controller.select(a) }
            eventually("The original user session must return after the retry case") {
                onMain { activity.controller.visibleBrowserView()?.session === userSession } &&
                    realEditor("unsent-during-queue") != null
            }
            assertSame(userSession, onMain { activity.controller.activeSession })
            assertEquals("unsent-during-queue", form())
            File(evidence, "home63-preview-timeout-selection.json").writeText(JSONObject()
                .put("schema", "mouse-home63-preview-timeout-selection/v1").put("fixture", true)
                .put("physicalPhoneVerified", false).put("profile", fixtureProfile).put("windowId", d.id).put("url", fixture.url("d"))
                .put("elapsedBeforeSelectionMs", timeoutElapsedMs).put("pageGetsBefore", timeoutGetsBefore).put("pageGetsAfter", fixture.count("d"))
                .put("sessionBefore", System.identityHashCode(dSession)).put("sessionAfter", System.identityHashCode(timeoutSessionAfter))
                .put("formValue", timeoutFormValue).put("historyBefore", timeoutHistoryBefore).put("historyAfter", timeoutHistoryAfter)
                .put("originalUserSessionRestored", true).put("passed", true).toString(2))

            val privateId = onMain { activity.controller.open(fixture.url("private"), newWindow = true, isPrivate = true); activity.home.activeWindowId }
            eventually("The private fixture must own its real page") { onMain { activity.home.privateMode && !activity.controller.currentStatus.loading && activity.controller.activeSession != null } }
            val filesBeforePrivateCapture = File(context.noBackupFilesDir, "home-previews-v1").walkTopDown().count { it.isFile }
            val privateKey = onMain { HomePreviewKey.of(activity.home.profileKey, activity.home.current!!) }
            onMain { activity.controller.captureCurrentPreview(); activity.controller.showOverview() }
            SystemClock.sleep(400)
            assertNull(privateKey); assertNull(preview(privateId))
            val privateFileDelta = File(context.noBackupFilesDir, "home-previews-v1").walkTopDown().count { it.isFile } - filesBeforePrivateCapture
            assertEquals(0, privateFileDelta)
            onMain { activity.controller.closePrivate(); activity.controller.select(a) }
            eventually("The public owner must be restored after the private case") { onMain { !activity.home.privateMode && activity.controller.visibleBrowserView()?.session === userSession } }
            val secureCacheBefore = requireNotNull(encoded(a))
            var securePreviewVisible = true
            try {
                onMain { activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE); activity.controller.captureCurrentPreview()
                    securePreviewVisible = activity.controller.previewFor(activity.home.current!!) != null }
                SystemClock.sleep(300)
                assertFalse(securePreviewVisible)
                assertArrayEquals(secureCacheBefore, encoded(a))
            } finally { onMain { activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) } }
            fixture.close()
            val otherProfile = onMain { activity.home.newGuest().also { fixtureProfiles.add(it); activity.controller.switchProfile(it) } }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device, settle = { compose.waitForIdle() })
            val otherRoom = onMain { activity.home.activeRoomId }
            onMain { activity.home.windows.add(HomeWindow(id = a, roomId = otherRoom, url = fixture.url("a"), title = "Other profile")); activity.home.changed(); activity.controller.showOverview() }
            eventually("The second profile must show its own empty card") {
                if (Build.VERSION.SDK_INT >= 34) assertTrue(instrumentation.uiAutomation.clearCache())
                device.hasObject(By.res("home_grid_window_$a")) && onMain { activity.home.profileKey == otherProfile && activity.controller.overviewVisible }
            }
            assertNull(encoded(a)); assertNull(preview(a))
            frames.put(frame("partition", listOf(a to "a"), absent = true))
            proof.put("guards", JSONObject().put("privateWindowId", privateId).put("privateDiskKey", JSONObject.NULL)
                .put("privatePreviewPresent", false).put("privateFileCountDelta", privateFileDelta).put("securePreviewVisible", securePreviewVisible)
                .put("secureCacheUnchanged", true).put("firstProfile", fixtureProfile).put("secondProfile", otherProfile)
                .put("sameWindowId", a).put("sameUrl", fixture.url("a")).put("secondProfileCachePresent", false))
            proof.put("frames", frames).put("passed", true)
            File(evidence, "home63-window-previews.json").writeText(proof.toString(2))
        } catch (error: Throwable) {
            runCatching { failureDiagnostics(fixture, firstPageObservations) }.onFailure {
                proof.put("diagnosticErrorClass", it.javaClass.name)
            }
            proof.put("frames", frames).put("errorClass", error.javaClass.name).put("errorMessage", error.message ?: JSONObject.NULL)
            File(evidence, "home63-window-previews-failed.json").writeText(proof.toString(2))
            throw error
        } finally {
            fixture.close()
            val live = current()
            onMain { live.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                if (live.home.privateMode) live.controller.closePrivate()
                live.controller.switchProfile(originalProfile); live.home.chooseTheme(originalTheme); live.home.chooseLanguage(originalLanguage); live.home.persist() }
            assertEquals(originalProfile, onMain { live.home.profileKey })
            assertEquals(originalWindows, normalWindows())
        }
    }

    private class PreviewPages {
        companion object { val colors = mapOf("a" to listOf(0xffd93f54.toInt(), 0xff2b6fd6.toInt()),
            "b" to listOf(0xff258b55.toInt(), 0xffefc440.toInt()), "c" to listOf(0xff8649ba.toInt(), 0xff32adbb.toInt()),
            "d" to listOf(0xff258b55.toInt(), 0xffefc440.toInt()),
            "private" to listOf(0xffd93f54.toInt(), 0xff2b6fd6.toInt())) }
        private val server = ServerSocket(0)
        private val port = server.localPort
        private val workers = Executors.newCachedThreadPool()
        private val counts = mutableMapOf<String, Int>()
        private val log = mutableListOf<JSONObject>()
        private val firstTimeoutRelease = CountDownLatch(1)
        private val firstTimeoutFinished = CountDownLatch(1)
        private val paintRelease = CountDownLatch(1)
        private var paintRequests = 0
        private var paintStartedMs = 0L
        private var paintReleasedMs = 0L
        private var paintFinishedMs = 0L
        private var paintWaiting = false
        private var paintResponseStatus = 0
        private var concurrent = 0
        private var maximum = 0
        fun url(page: String) = "http://127.0.0.1:$port/preview-$page"
        @Synchronized fun count(page: String) = counts[page] ?: 0
        @Synchronized fun maxConcurrent() = maximum
        @Synchronized fun requests() = JSONArray(log.map { JSONObject(it.toString()) })
        @Synchronized fun diagnostics() = JSONObject().put("counts", JSONObject(counts.toMap()))
            .put("requests", JSONArray(log.takeLast(32).map { JSONObject(it.toString()) }))
            .put("requestLogTruncated", log.size > 32).put("activeRequests", concurrent)
        fun releaseFirstTimeoutResponse() = firstTimeoutRelease.countDown()
        fun firstTimeoutResponseFinished() = firstTimeoutFinished.count == 0L
        @Synchronized fun paintDiagnostics() = JSONObject().put("requests", paintRequests).put("waiting", paintWaiting)
            .put("startedElapsedMs", paintStartedMs).put("releasedElapsedMs", paintReleasedMs)
            .put("finishedElapsedMs", paintFinishedMs).put("responseStatus", paintResponseStatus)
        @Synchronized fun releasePaint() {
            check(paintRequests == 1 && paintWaiting && paintReleasedMs == 0L)
            paintReleasedMs = SystemClock.elapsedRealtime(); paintRelease.countDown()
        }
        init { workers.execute { while (!server.isClosed) try {
            val socket = server.accept(); workers.execute { runCatching { reply(socket) } }
        } catch (_: java.io.IOException) { break } } }
        private fun reply(client: Socket) = client.use { socket ->
            socket.soTimeout = 5000
            val input = socket.getInputStream().bufferedReader(Charsets.US_ASCII)
            val request = input.readLine() ?: return@use
            var headerCount = 0; while (headerCount++ < 100 && !input.readLine().isNullOrEmpty()) { }
            val path = request.split(' ').getOrNull(1)?.substringBefore('?').orEmpty()
            if (path == "/paint-c") {
                // This control request starts after window.load. It cannot hold
                // the page response open or count as another page navigation.
                synchronized(this) { paintRequests++; paintStartedMs = SystemClock.elapsedRealtime(); paintWaiting = true }
                try {
                    val released = paintRelease.await(12, TimeUnit.SECONDS)
                    val accepted = synchronized(this) { released && paintReleasedMs != 0L }
                    val status = if (accepted) 200 else 504
                    socket.getOutputStream().apply {
                        write(("HTTP/1.1 $status ${if (accepted) "OK" else "Gateway Timeout"}\r\n" +
                            "Content-Length: 0\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").toByteArray()); flush()
                    }
                    synchronized(this) { paintResponseStatus = status }
                } finally { synchronized(this) { paintWaiting = false; paintFinishedMs = SystemClock.elapsedRealtime() } }
                return@use
            }
            val page = path.removePrefix("/preview-")
            if (page !in colors) {
                socket.getOutputStream().write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
                return@use
            }
            val started = SystemClock.elapsedRealtime()
            val sequence = synchronized(this) { concurrent++; maximum = maxOf(maximum, concurrent)
                ((counts[page] ?: 0) + 1).also { counts[page] = it } }
            try {
                if (page == "d" && sequence == 1) {
                    check(firstTimeoutRelease.await(25, TimeUnit.SECONDS)) { "The timeout fixture was not released" }
                    return@use // No headers or body: the cancelled first load never succeeds.
                }
                if (page in listOf("b", "c")) SystemClock.sleep(400)
                val pair = colors.getValue(page).map { "#%06x".format(it and 0xffffff) }
                val delayedStyle = if (page == "c") "html{background:#fff}body{visibility:hidden}" +
                    "html:not(.preview-painted),html:not(.preview-painted) body{overflow:hidden}" +
                    "html.preview-painted body{visibility:visible}" else ""
                val delayedPaint = if (page == "c") "<script>window.addEventListener('load',()=>setTimeout(()=>{" +
                    "fetch('/paint-c',{cache:'no-store'}).then(response=>{if(response.ok)document.documentElement.classList.add('preview-painted')}).catch(()=>{});" +
                    "},0),{once:true});</script>" else ""
                val html = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'>" +
                    "<title>Preview ${page.uppercase()}</title><style>html,body{margin:0;height:100%;font:18px sans-serif}" +
                    "body{background:linear-gradient(90deg,${pair[0]} 0%,${pair[0]} 50%,${pair[1]} 50%,${pair[1]} 100%)}" +
                    "input{position:absolute;left:12px;top:125px;width:75%;font:18px sans-serif}h1{position:absolute;top:75px;left:12px;font-size:22px}" + delayedStyle + "</style>" +
                    "<input aria-label='Retained preview text' value='retained-$page-$sequence'><h1>Preview ${page.uppercase()}</h1>" + delayedPaint
                val data = html.toByteArray()
                socket.getOutputStream().apply { write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${data.size}\r\n" +
                    "Cache-Control: no-store\r\nConnection: close\r\n\r\n").toByteArray()); write(data); flush() }
            } finally {
                synchronized(this) { concurrent--; log.add(JSONObject().put("page", page).put("sequence", sequence)
                    .put("startedElapsedMs", started).put("finishedElapsedMs", SystemClock.elapsedRealtime())) }
                if (page == "d" && sequence == 1) firstTimeoutFinished.countDown()
            }
        }
        fun close() { firstTimeoutRelease.countDown(); paintRelease.countDown(); if (!server.isClosed) server.close(); workers.shutdownNow() }
    }
}
