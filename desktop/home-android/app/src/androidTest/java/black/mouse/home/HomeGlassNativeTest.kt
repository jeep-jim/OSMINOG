package black.mouse.home

import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Xml
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.view.inspector.WindowInspector
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.StaleObjectException
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.graphics.ColorUtils
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.TextLayoutResult
import black.mouse.home.model.HomeRoom
import black.mouse.home.model.SearchEngines
import black.mouse.home.engine.HomeIconDecoder
import black.mouse.home.ui.GlassDiagnostics
import black.mouse.home.ui.BROWSER_GLASS_FADE_DP
import black.mouse.home.ui.stateRoomName
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.ByteArrayOutputStream
import java.net.ServerSocket
import java.net.URL
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.ArrayDeque
import javax.net.ssl.HttpsURLConnection
import kotlin.math.abs
import kotlin.math.roundToInt

/** Installed native UI and real Gecko SurfaceView pixels. No physical-device claim. */
@RunWith(AndroidJUnit4::class)
class HomeGlassNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private lateinit var activity: MainActivity
    private var phase = "startup"
    private var diagnosticDumpRemaining = 1024 * 1024
    private val searchSelections = JSONArray()
    private val contrastSettleAttempts = JSONArray()
    private var passwordObservation: JSONObject? = null
    private val passwordTestCaret = 5
    private fun <T> onMain(block: () -> T): T {
        val value = AtomicReference<T>(); instrumentation.runOnMainSync { value.set(block()) }; return value.get()
    }
    private fun eventually(message: String, test: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 30000
        while (SystemClock.elapsedRealtime() < end && !test()) SystemClock.sleep(100)
        assertTrue(message, test())
    }
    private fun node(tag: String) = HomeNativeNavigation.action(device, tag)
    private fun click(tag: String) { node(tag).click(); device.waitForIdle(500) }
    private fun bounds(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun address(url: String) {
        val field = node("home_address"); field.click()
        val editable = if (field.className == "android.widget.EditText") field else requireNotNull(field.findObject(By.clazz("android.widget.EditText")))
        editable.text = url; click("home_reload")
    }
    private fun searchChoice(id: String, label: String) {
        val deadline = SystemClock.elapsedRealtime() + 15000
        var scrolls = 0
        var staleRetries = 0
        while (SystemClock.elapsedRealtime() < deadline) {
            try {
                // The settings sheet is replaced in place. Only act on this
                // freshly observed provider list, never a retained page scroller.
                val list = device.findObject(By.res("home_search_engines"))
                if (list != null && !list.visibleBounds.isEmpty) {
                    val choice = list.findObject(By.res("search_provider_$id"))
                    if (choice != null && choice.isEnabled && choice.isClickable && !choice.visibleBounds.isEmpty) {
                        assertTrue("The observed provider row must contain its label", choice.text == label || choice.findObject(By.text(label)) != null)
                        choice.click()
                        searchSelections.put(JSONObject().put("id", id).put("scrolls", scrolls).put("staleRetries", staleRetries))
                        return
                    }
                    check(scrolls < 14) { "Search choice not reachable: $id" }
                    list.scroll(Direction.DOWN, .6f)
                    scrolls++
                }
            } catch (_: StaleObjectException) {
                // Reacquire only an accessibility node invalidated by the sheet
                // update. Assertion failures and other errors remain fatal.
                staleRetries++
                check(staleRetries <= 20) { "Provider list did not settle: $id" }
            }
            device.waitForIdle(200)
            SystemClock.sleep(100)
        }
        error("Search choice did not appear before its deadline: $id")
    }
    @Test fun pageGlassBothThemesAndPreservedControls() {
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Home must restore before the fixture") {
            onMain {
                val current = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().singleOrNull()
                if (current != null) activity = current
                current?.let { it.accountReady && !it.startupLocked && it.controller.ready } == true
            }
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val fixture = GlassPage()
        val facts = JSONObject().put("schema", "mouse-home61-glass/v1").put("fixture", true).put("physicalPhoneVerified", false)
        var fixtureProfile: String? = null
        try {
            phase = "guest-workspace"
            onMain { activity.controller.switchProfile(activity.home.newGuest()); activity.home.chooseLanguage("en") }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            fixtureProfile = onMain { activity.home.profileKey }
            val room = onMain { activity.home.activeRoomId }
            // An unrelated room verifies the visible counter cannot count the whole account.
            onMain { activity.home.addRoom("Separate room"); activity.home.newWindow(); activity.controller.selectRoom(room) }
            phase = "http-page-loading"
            address(fixture.url)
            assertTrue(device.wait(Until.hasObject(By.text("Mouse glass fixture")), 30000))
            assertNull("An HTTP page must keep the icon fallback under the unchanged HTTPS-only policy",
                onMain { activity.controller.iconForUrl(fixture.url) })
            val expected = onMain { activity.home.visibleWindows.size }
            assertTrue(onMain { activity.home.windows.size > expected })
            val themes = JSONArray()
            facts.put("themes", themes)
            for (theme in listOf("light", "dark")) {
                phase = "http-$theme-blur"
                val framesBeforeTheme = onMain { GlassDiagnostics.frames }
                val barFramesBefore = onMain { GlassDiagnostics.barContrastSamples }
                onMain { activity.home.chooseTheme(theme) }
                eventually("The real bottom page pixels must be blurred") {
                    onMain { GlassDiagnostics.frames > framesBeforeTheme && GlassDiagnostics.sourceRoughness > 2 &&
                        GlassDiagnostics.blurredRoughness < GlassDiagnostics.sourceRoughness * .35 }
                }
                awaitPageBarContrast(barFramesBefore, darkIcons = false)
                assertFalse("A page has no permanent Home header", device.hasObject(By.res("home_toolbar")))
                assertFalse(device.hasObject(By.res("home_watch_tv"))); assertFalse(device.hasObject(By.res("home_tv_remote")))
                val bar = node("home_address_bar").visibleBounds
                assertNotNull(node("home_address_favicon")); assertNotNull(node("home_site"))
                assertNull("The HTTP fixture must not acquire a cached network icon", onMain { activity.controller.iconForUrl(fixture.url) })
                val countButton = node("home_windows")
                assertTrue("Window count belongs to the active room", countButton.text == expected.toString() || countButton.findObject(By.text(expected.toString())) != null)
                val pageBounds = onMain { requireNotNull(activity.controller.browserBounds()) }
                val contentSize = onMain { activity.window.decorView.width to activity.window.decorView.height }
                assertTrue("Page continues under the entire floating address bar", pageBounds.contains(bar))
                assertEquals("The recovery host retains the full window origin", 0, pageBounds.top)
                assertEquals("The native recovery host retains the full window height", contentSize.second, pageBounds.height())
                onMain {
                    assertEquals(android.graphics.Color.TRANSPARENT, activity.window.statusBarColor)
                    assertEquals(android.graphics.Color.TRANSPARENT, activity.window.navigationBarColor)
                    if (Build.VERSION.SDK_INT >= 29) assertFalse(activity.window.isNavigationBarContrastEnforced)
                    assertTrue(GlassDiagnostics.maxSamplePixels <= 384 * 192)
                    assertTrue(GlassDiagnostics.edgeFrames > 0)
                    assertTrue(GlassDiagnostics.maxEdgeSamplePixels <= 384 * (192 + 96))
                }
                val observation = onMain { JSONObject().put("sourceRoughness", GlassDiagnostics.sourceRoughness)
                    .put("blurredRoughness", GlassDiagnostics.blurredRoughness).put("samplePixels", GlassDiagnostics.lastBlurredPixels)
                    .put("maxSamplePixels", GlassDiagnostics.maxSamplePixels).put("frames", GlassDiagnostics.frames)
                    .put("framesBeforeTheme", framesBeforeTheme) }
                observation.put("theme", theme).put("pageBounds", bounds(pageBounds)).put("addressBounds", bounds(bar))
                    .put("systemBars", systemBarsProof(barFramesBefore))
                themes.put(observation)
                eventually("The actual fixture viewport must be reported after the IME closes") {
                    fixture.viewport() != null && onMain { ViewCompat.getRootWindowInsets(activity.window.decorView)
                        ?.isVisible(WindowInsetsCompat.Type.ime()) == false }
                }
                device.waitForIdle(500)
                instrumentation.waitForIdleSync()
                awaitCommittedFrame()
                val pageFile = File(evidence, "home61-page-$theme.png")
                assertTrue(device.takeScreenshot(pageFile))
                val compositor = measurePageCompositor(pageFile, node("home_glass_backdrop").visibleBounds,
                    requireNotNull(fixture.viewport()))
                observation.put("compositorProof", compositor)
                if (theme == "light") facts.put("debugWindowDumps", recordFixtureWindows("http-light", requireNotNull(fixtureProfile), fixture.url))
                verifyPageCompositor(compositor, pageBounds)
                phase = "http-$theme-drawer"
                click("home_windows")
                val sheet = node("home_sheet").visibleBounds
                assertNotNull(node("home_toolbar")); assertTrue(sheet.top < bar.top && sheet.bottom > bar.top)
                assertTrue(device.takeScreenshot(File(evidence, "home61-drawer-$theme.png")))
                click("panel_close")
                assertTrue(device.wait(Until.gone(By.res("home_toolbar")), 15000))
                observation.put("drawerBounds", bounds(sheet)).put("roomWindows", expected).put("accountWindows", onMain { activity.home.windows.size })
                    .put("pageEdgeBackdropFromSurface", true).put("documentSafeAreas", true).put("systemBarsTransparent", true).put("homeMenuHidden", true)
                    .put("tvPageControlsAbsent", true).put("addressIconVisible", true).put("iconKind", "fallback")
                    .put("httpIconUnavailable", true).put("pageUrl", fixture.url).put("roomCountMatches", true)
                    .put("drawerOpensUpward", true).put("blurPixelsVerified", true)
            }
            facts.put("httpsFaviconProof", verifyHttpsFavicon(requireNotNull(fixtureProfile)))
            val controlledContrast = JSONArray()
            facts.put("pageContrastProof", controlledContrast)
            verifyControlledContrast(fixture, requireNotNull(fixtureProfile), controlledContrast)
            phase = "home-system-bars"
            click("home_burrow")
            eventually("Returning from the white page must restore the dark Home's own system icons") {
                onMain {
                    val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
                    activity.controller.overviewVisible && activity.home.theme == "dark" &&
                        !bars.isAppearanceLightStatusBars && !bars.isAppearanceLightNavigationBars
                }
            }
            // Start the no-capture interval after Home is actually visible; a
            // permitted page sample during the preceding tap is not a leak.
            val samplesBeforeHome = onMain { GlassDiagnostics.barContrastSamples }
            awaitCommittedFrame()
            SystemClock.sleep(1100)
            onMain { assertEquals("Home must not keep sampling a hidden page", samplesBeforeHome, GlassDiagnostics.barContrastSamples) }
            facts.put("homeSystemBarsRestored", onMain {
                val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
                JSONObject().put("theme", activity.home.theme).put("statusDarkIcons", bars.isAppearanceLightStatusBars)
                    .put("navigationDarkIcons", bars.isAppearanceLightNavigationBars)
                    .put("samplesBefore", samplesBeforeHome).put("samplesAfter", GlassDiagnostics.barContrastSamples)
            })
            phase = "room-captions"
            // New default captions are a presentation alias, never a data migration.
            onMain {
                assertEquals("Room 3", stateRoomName(activity.home, HomeRoom("desk-3", "Стол 3")))
                assertEquals("My named desk", stateRoomName(activity.home, HomeRoom("desk-3", "My named desk")))
                assertEquals("Стол 3", stateRoomName(activity.home, HomeRoom("custom-id", "Стол 3")))
            }
            phase = "search-providers"
            facts.put("searchSelections", searchSelections)
            click("home_menu"); click("home_settings")
            for ((id, label) in SearchEngines.choices(false)) {
                phase = "search-provider-$id"
                click("search_engine"); searchChoice(id, label)
                eventually("Visible search selection must use $id") { onMain { activity.home.searchEngine == id } }
            }
            assertEquals(12, SearchEngines.choices(false).size)
            facts.put("searchCatalogVerified", true).put("searchProviderCount", 12).put("searchSelections", searchSelections)
            phase = "account-password"
            click("panel_close"); click("home_menu"); click("home_account")
            val dummy = "Mouse-glass-test-123"
            val inputDeadline = SystemClock.elapsedRealtime() + 15000
            withPasswordEditor(requireNotNull(fixtureProfile), inputDeadline) { it.click() }
            device.waitForIdle(500)
            withPasswordEditor(requireNotNull(fixtureProfile), inputDeadline) { it.text = dummy }
            val caretDeadline = SystemClock.elapsedRealtime() + 5000
            var caretApplied = false
            while (!caretApplied && SystemClock.elapsedRealtime() < caretDeadline) {
                caretApplied = passwordLayoutState(requireNotNull(fixtureProfile), dummy,
                    minOf(caretDeadline, SystemClock.elapsedRealtime() + 1000), selectCaret = true).optBoolean("selectionActionApplied")
                if (!caretApplied) SystemClock.sleep(100)
            }
            assertTrue("The owned synthetic field must accept a non-end caret", caretApplied)
            assertTrue("The password must initially render masked and preserve its non-end caret",
                awaitPasswordState(requireNotNull(fixtureProfile), dummy, revealed = false, timeout = 5000))
            assertNotNull(device.findObject(By.desc("Show password")))
            click("account_password_toggle")
            assertTrue("The same account field must reveal its synthetic input and expose the matching eye state",
                awaitPasswordState(requireNotNull(fixtureProfile), dummy, revealed = true, timeout = 5000))
            assertNotNull(device.findObject(By.desc("Hide password")))
            device.pressHome(); device.waitForIdle(500)
            context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
            assertTrue("A backgrounded password must be masked again",
                awaitPasswordState(requireNotNull(fixtureProfile), dummy, revealed = false, timeout = 15000))
            assertNotNull(device.findObject(By.desc("Show password")))
            onMain { assertTrue(activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0) }
            facts.put("passwordEyeVerified", true).put("passwordMaskedOnBackground", true).put("passwordWindowSecure", true)
            val dialogFlags = onMain {
                if (Build.VERSION.SDK_INT >= 29) {
                    val dialog = WindowInspector.getGlobalWindowViews().singleOrNull {
                        it !== activity.window.decorView && it.isShown && it.hasWindowFocus()
                    } ?: error("The account must occupy its own focused dialog window")
                    (dialog.layoutParams as? WindowManager.LayoutParams)?.flags
                        ?: error("The actual account dialog window attributes are unavailable")
                } else error("This installed glass gate requires public window inspection")
            }
            assertTrue("The password dialog itself must prevent capture", dialogFlags and WindowManager.LayoutParams.FLAG_SECURE != 0)
            facts.put("passwordDialogSecure", true).put("passwordDialogFlags", dialogFlags)
            val modeClear = JSONObject()
            facts.put("passwordModeClear", modeClear)
            verifyPasswordModeClear(requireNotNull(fixtureProfile), dummy, modeClear)
            // No screenshot of the account field, even with a synthetic password.
            device.pressBack(); device.pressBack()
            phase = "removed-components"
            @Suppress("DEPRECATION")
            val manifest = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_ACTIVITIES or PackageManager.GET_SERVICES)
            assertTrue(manifest.activities.orEmpty().none { it.name.contains(".port.") })
            assertTrue(manifest.services.orEmpty().none { it.name.contains(".port.") })
            facts.put("portComponentsAbsent", true).put("passed", true)
            File(evidence, "home61-glass.json").writeText(facts.toString(2))
        } catch (error: Throwable) {
            recordFailureDiagnostics(facts, fixtureProfile, fixture.knownUrls(),
                if (onMain { activity.home.current?.url == fixture.url }) fixture.viewport() else null)
            File(evidence, "home61-glass-failed.json").writeText(facts.put("passed", false).put("errorType", error.javaClass.simpleName).toString(2))
            throw error
        } finally {
            fixture.close()
            onMain {
                if (activity.home.privateMode) activity.controller.closePrivate()
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
            }
            assertEquals(originalWindows, onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } })
        }
    }

    /** A text-only accessibility match is not a completed password-eye state.
     * Read only booleans/counts from this test's secured guest account dialog;
     * the synthetic text is compared in memory and never retained in evidence.
     */
    private fun accountFixtureIsCurrent(profile: String, editorBounds: Rect? = null): Boolean = onMain {
        if (phase != "account-password" || activity.home.profileKey != profile || activity.home.privateMode ||
            activity.account.state.value.phase != "guest" || !activity.accountReady || activity.startupLocked ||
            activity.isFinishing || activity.isDestroyed ||
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0) return@onMain false
        if (Build.VERSION.SDK_INT < 29) return@onMain false
        val dialog = WindowInspector.getGlobalWindowViews().singleOrNull {
            it !== activity.window.decorView && it.isShown && it.hasWindowFocus()
        } ?: return@onMain false
        val flags = (dialog.layoutParams as? WindowManager.LayoutParams)?.flags ?: return@onMain false
        if (editorBounds != null) {
            val location = IntArray(2)
            dialog.getLocationOnScreen(location)
            val dialogBounds = Rect(location[0], location[1], location[0] + dialog.width, location[1] + dialog.height)
            if (editorBounds.isEmpty || !dialogBounds.contains(editorBounds)) return@onMain false
        }
        flags and WindowManager.LayoutParams.FLAG_SECURE != 0
    }

    /** A dialog or IME update can replace the accessibility node after lookup.
     * In pinned UiAutomator 2.3.0, click/setText refresh before their action and
     * throw StaleObjectException only before it. Keep these operations separate:
     * a stale text lookup must never repeat a completed focus click.
     */
    private fun withPasswordEditor(profile: String, deadline: Long, action: (UiObject2) -> Unit) {
        var staleRetries = 0
        while (SystemClock.elapsedRealtime() < deadline) {
            if (!accountFixtureIsCurrent(profile)) { SystemClock.sleep(100); continue }
            val handles = mutableListOf<UiObject2>()
            try {
                val fields = device.findObjects(By.pkg(context.packageName).res("account_password"))
                handles.addAll(fields)
                check(fields.size <= 1) { "The owned account password field must be unique" }
                val field = fields.singleOrNull()
                if (field != null) {
                    val editors = if (field.className == "android.widget.EditText") listOf(field)
                        else field.findObjects(By.pkg(context.packageName).clazz("android.widget.EditText")).also { handles.addAll(it) }
                    check(editors.size <= 1) { "The owned password field must contain one editor" }
                    val editor = editors.singleOrNull()
                    if (editor != null && editor.isEnabled && accountFixtureIsCurrent(profile, editor.visibleBounds) &&
                        SystemClock.elapsedRealtime() < deadline) {
                        action(editor)
                        return
                    }
                }
            } catch (_: StaleObjectException) {
                staleRetries++
                check(staleRetries <= 20) { "The owned password editor did not settle" }
            } finally {
                handles.forEach { it.recycle() }
            }
            SystemClock.sleep(100)
        }
        fail("The current secured account dialog must expose its password editor before the deadline")
    }

    @Suppress("DEPRECATION") // Recycle platform accessibility handles on supported pre-33 devices.
    private fun observePasswordState(profile: String, dummy: String, deadline: Long): JSONObject {
        val proof = JSONObject().put("ownershipVerified", false).put("observedAtElapsedRealtime", SystemClock.elapsedRealtime())
        if (!accountFixtureIsCurrent(profile)) return proof
        val automation = instrumentation.uiAutomation
        // The API36 gate must query the post-tap tree, including descendants
        // subsequently read by UiAutomator, rather than its pre-tap cache.
        if (Build.VERSION.SDK_INT >= 34) {
            val cleared = automation.clearCache()
            proof.put("accessibilityCacheCleared", cleared)
            if (!cleared) return proof
        }
        val windows = automation.windows
        val queue = ArrayDeque<Triple<AccessibilityNodeInfo, Boolean, Boolean>>()
        var complete = true
        var visited = 0
        var fields = 0
        var editors = 0
        var toggles = 0
        try {
            val focused = windows.filter { it.isFocused && it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
            proof.put("focusedApplicationWindows", focused.size)
            if (focused.size != 1) return proof
            val root = focused.single().root ?: return proof
            if (root.packageName?.toString() != context.packageName) { root.recycle(); return proof }
            queue.add(Triple(root, false, false))
            while (queue.isNotEmpty() && visited < 256 && SystemClock.elapsedRealtime() < deadline) {
                val (node, parentField, parentToggle) = queue.removeFirst()
                try {
                    visited++
                    if (node.packageName?.toString() != context.packageName) continue
                    val tag = node.viewIdResourceName
                    // refresh() updates this node only; getChild() can still
                    // return cached descendants. Read fresh editor and icon
                    // semantics as well as the tagged field/toggle containers.
                    if ((parentField || parentToggle || tag == "account_password" || tag == "account_password_toggle") &&
                        !node.refresh()) { complete = false; break }
                    val inField = parentField || tag == "account_password"
                    val inToggle = parentToggle || tag == "account_password_toggle"
                    if (tag == "account_password") fields++
                    if (tag == "account_password_toggle") {
                        toggles++
                        proof.put("toggleVisible", node.isVisibleToUser).put("toggleEnabled", node.isEnabled)
                        if (Build.VERSION.SDK_INT >= 30) {
                            proof.put("visibleState", node.stateDescription?.toString() == "Password visible")
                                .put("hiddenState", node.stateDescription?.toString() == "Password hidden")
                        }
                    }
                    if (inField && node.className?.toString() == "android.widget.EditText") {
                        editors++
                        proof.put("editorVisible", node.isVisibleToUser).put("editorEnabled", node.isEnabled)
                            .put("editorIsPassword", node.isPassword).put("syntheticInputMatches", node.text?.toString() == dummy)
                    }
                    if (inToggle) {
                        if (node.contentDescription?.toString() == "Hide password") proof.put("hideLabel", true)
                        if (node.contentDescription?.toString() == "Show password") proof.put("showLabel", true)
                    }
                    if (node.childCount > 256 - visited - queue.size) { complete = false; break }
                    for (index in 0 until node.childCount) node.getChild(index)?.let { queue.add(Triple(it, inField, inToggle)) }
                } finally { node.recycle() }
            }
            if (queue.isNotEmpty() || SystemClock.elapsedRealtime() >= deadline) complete = false
        } finally {
            while (queue.isNotEmpty()) queue.removeFirst().first.recycle()
            windows.forEach { it.recycle() }
        }
        proof.put("renderedField", passwordLayoutState(profile, dummy, deadline))
        return proof.put("ownershipVerified", accountFixtureIsCurrent(profile)).put("complete", complete)
            .put("nodesVisited", visited).put("fieldCount", fields).put("editorCount", editors).put("toggleCount", toggles)
    }

    /** Inspect the actual text layout only inside this secured synthetic account
     * dialog. No text, node dump or screenshot leaves this in-memory comparison.
     */
    private fun passwordLayoutState(profile: String, dummy: String, deadline: Long, selectCaret: Boolean = false): JSONObject {
        val proof = JSONObject().put("complete", false)
        if (!accountFixtureIsCurrent(profile) || SystemClock.elapsedRealtime() >= deadline) return proof
        onMain {
            val dialog = WindowInspector.getGlobalWindowViews().singleOrNull {
                it !== activity.window.decorView && it.isShown && it.hasWindowFocus()
            } ?: return@onMain
            val viewQueue = ArrayDeque<View>().apply { add(dialog) }
            val owners = mutableListOf<ViewRootForTest>()
            var viewCount = 0
            while (viewQueue.isNotEmpty() && viewCount < 256 && SystemClock.elapsedRealtime() < deadline) {
                val view = viewQueue.removeFirst(); viewCount++
                if (view is ViewRootForTest) owners.add(view)
                if (view is ViewGroup) {
                    if (view.childCount > 256 - viewCount - viewQueue.size) return@onMain
                    for (index in 0 until view.childCount) viewQueue.add(view.getChildAt(index))
                }
            }
            if (viewQueue.isNotEmpty() || owners.size != 1 || SystemClock.elapsedRealtime() >= deadline) return@onMain
            val owner = owners.single()
            if (!owner.isLifecycleInResumedState || owner.hasPendingMeasureOrLayout) return@onMain
            val nodes = ArrayDeque<Pair<SemanticsNode, Boolean>>().apply { add(owner.semanticsOwner.unmergedRootSemanticsNode to false) }
            var count = 0
            var fields = 0
            var accountIds = 0
            var accountNames = 0
            val editors = mutableListOf<SemanticsNode>()
            while (nodes.isNotEmpty() && count < 256 && SystemClock.elapsedRealtime() < deadline) {
                val (node, parentField) = nodes.removeFirst(); count++
                val config = node.config
                val tag = config.getOrNull(SemanticsProperties.TestTag)
                val tagged = tag == "account_password"
                if (tagged) fields++
                if (tag == "account_id") accountIds++
                if (tag == "account_name") accountNames++
                val inField = parentField || tagged
                if (inField && config.contains(SemanticsProperties.InputText) &&
                    config.contains(SemanticsProperties.TextSelectionRange) && config.contains(SemanticsActions.GetTextLayoutResult)) editors.add(node)
                val children = node.children
                if (children.size > 256 - count - nodes.size) return@onMain
                for (child in children) nodes.add(child to inField)
            }
            proof.put("nodesVisited", count).put("fieldCount", fields).put("editorCount", editors.size)
                .put("signInMode", accountIds == 1 && accountNames == 0)
                .put("registrationMode", accountNames == 1 && accountIds == 0)
            if (nodes.isNotEmpty() || fields != 1 || editors.size != 1 || SystemClock.elapsedRealtime() >= deadline) return@onMain
            val config = editors.single().config
            val inputText = config.getOrNull(SemanticsProperties.InputText)?.text
            val inputMatches = inputText == dummy
            proof.put("inputMatches", inputMatches).put("inputEmpty", inputText != null && inputText.isEmpty())
            if (selectCaret) {
                val applied = inputMatches && config.getOrNull(SemanticsProperties.Focused) == true &&
                    config.getOrNull(SemanticsActions.SetSelection)?.action?.invoke(passwordTestCaret, passwordTestCaret, false) == true
                proof.put("selectionActionApplied", applied)
            }
            val layouts = mutableListOf<TextLayoutResult>()
            val available = config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(layouts) == true && layouts.size == 1
            proof.put("layoutAvailable", available)
            if (available) {
                val rendered = layouts.single().layoutInput.text.text
                proof.put("revealed", rendered == dummy).put("masked", rendered == "\u2022".repeat(dummy.length))
                    .put("layoutEmpty", rendered.isEmpty())
            }
            val selection = config.getOrNull(SemanticsProperties.TextSelectionRange)
            proof.put("caretPreserved", selection != null && selection.start == passwordTestCaret && selection.end == passwordTestCaret)
                .put("caretAtStart", selection != null && selection.start == 0 && selection.end == 0)
                .put("focused", config.getOrNull(SemanticsProperties.Focused) == true)
                .put("complete", SystemClock.elapsedRealtime() < deadline)
        }
        if (!accountFixtureIsCurrent(profile)) proof.put("complete", false)
        return proof
    }

    private fun passwordStateMatches(proof: JSONObject, revealed: Boolean): Boolean {
        if (!proof.optBoolean("ownershipVerified") || !proof.optBoolean("complete") ||
            proof.optInt("focusedApplicationWindows") != 1 || proof.optInt("fieldCount") != 1 ||
            proof.optInt("editorCount") != 1 || proof.optInt("toggleCount") != 1 ||
            !proof.optBoolean("editorVisible") || !proof.optBoolean("editorEnabled") ||
            !proof.optBoolean("toggleVisible") || !proof.optBoolean("toggleEnabled") || !proof.has("editorIsPassword")) return false
        val rendered = proof.optJSONObject("renderedField") ?: return false
        if (!rendered.optBoolean("complete") || !rendered.optBoolean("layoutAvailable") ||
            !rendered.optBoolean("inputMatches") || !rendered.optBoolean("caretPreserved")) return false
        return if (revealed) !proof.getBoolean("editorIsPassword") && proof.optBoolean("syntheticInputMatches") &&
            proof.optBoolean("hideLabel") && !proof.optBoolean("showLabel") && proof.optBoolean("visibleState") && !proof.optBoolean("hiddenState") &&
            rendered.optBoolean("revealed") && !rendered.optBoolean("masked") && rendered.optBoolean("focused")
        else proof.getBoolean("editorIsPassword") &&
            proof.optBoolean("showLabel") && !proof.optBoolean("hideLabel") && proof.optBoolean("hiddenState") && !proof.optBoolean("visibleState") &&
            rendered.optBoolean("masked") && !rendered.optBoolean("revealed")
    }

    private fun awaitPasswordState(profile: String, dummy: String, revealed: Boolean, timeout: Long): Boolean {
        val deadline = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < deadline) {
            val proof = observePasswordState(profile, dummy, minOf(deadline, SystemClock.elapsedRealtime() + 1000))
                .put("expectedRevealed", revealed)
            passwordObservation = proof
            if (passwordStateMatches(proof, revealed) && SystemClock.elapsedRealtime() < deadline) return true
            SystemClock.sleep(100)
        }
        return false
    }

    /** A focused old input session must not write its password back when the
     * real account-mode control clears and replaces the field.
     */
    private fun verifyPasswordModeClear(profile: String, dummy: String, result: JSONObject) {
        assertTrue("The mode-clear action must stay in the secured fixture", accountFixtureIsCurrent(profile))
        withPasswordEditor(profile, SystemClock.elapsedRealtime() + 15000) { it.click() }
        device.waitForIdle(500)
        val selector = By.pkg(context.packageName).text("Create Mouse ID")
        var scrolls = 0
        while (device.findObjects(selector).singleOrNull()?.visibleBounds?.isEmpty != false && scrolls < 3) {
            assertTrue("Scrolling must remain inside the secured account fixture", accountFixtureIsCurrent(profile))
            val scroll = node("home_sheet").findObjects(By.scrollable(true)).singleOrNull()
                ?: error("The owned account form must expose its mode control")
            scroll.scroll(Direction.DOWN, .4f); scrolls++; device.waitForIdle(200)
        }
        val focusDeadline = SystemClock.elapsedRealtime() + 5000
        var focused = false
        while (!focused && SystemClock.elapsedRealtime() < focusDeadline) {
            val before = passwordLayoutState(profile, dummy, minOf(focusDeadline, SystemClock.elapsedRealtime() + 1000))
            result.put("beforeSwitch", before).put("scrolls", scrolls)
            focused = before.optBoolean("complete") && before.optBoolean("layoutAvailable") && before.optBoolean("inputMatches") &&
                before.optBoolean("masked") && !before.optBoolean("revealed") && before.optBoolean("focused") && before.optBoolean("signInMode")
            if (!focused) SystemClock.sleep(100)
        }
        assertTrue("The mode switch must replace a focused, nonempty sign-in password", focused)
        assertTrue("The mode control must belong to the secured fixture", accountFixtureIsCurrent(profile))
        val mode = device.findObjects(selector).singleOrNull()
            ?: error("The sign-in form must expose exactly one Create Mouse ID control")
        assertTrue("The account-mode control must be visible and enabled", mode.isEnabled && !mode.visibleBounds.isEmpty)
        mode.click(); device.waitForIdle(500)
        val deadline = SystemClock.elapsedRealtime() + 5000
        while (SystemClock.elapsedRealtime() < deadline) {
            val proof = observePasswordState(profile, dummy, minOf(deadline, SystemClock.elapsedRealtime() + 1000))
                .put("expectedCleared", true)
            passwordObservation = proof
            result.put("afterSwitch", proof)
            val rendered = proof.optJSONObject("renderedField")
            val cleared = proof.optBoolean("ownershipVerified") && proof.optBoolean("complete") &&
                proof.optInt("focusedApplicationWindows") == 1 && proof.optInt("fieldCount") == 1 &&
                proof.optInt("editorCount") == 1 && proof.optInt("toggleCount") == 1 &&
                proof.optBoolean("editorVisible") && proof.optBoolean("editorEnabled") && proof.optBoolean("editorIsPassword") &&
                proof.optBoolean("toggleVisible") && proof.optBoolean("toggleEnabled") &&
                proof.optBoolean("showLabel") && !proof.optBoolean("hideLabel") && proof.optBoolean("hiddenState") && !proof.optBoolean("visibleState") &&
                rendered != null && rendered.optBoolean("complete") && rendered.optBoolean("layoutAvailable") &&
                rendered.optBoolean("registrationMode") && rendered.optBoolean("inputEmpty") && rendered.optBoolean("layoutEmpty") && rendered.optBoolean("caretAtStart")
            if (cleared && SystemClock.elapsedRealtime() < deadline) { result.put("passed", true); return }
            SystemClock.sleep(100)
        }
        fail("Switching to registration must clear the owned password value and actual layout, with masking and security retained")
    }

    private fun awaitPageBarContrast(before: Long, darkIcons: Boolean? = null) {
        eventually("Transparent system icons must follow the actual page in either app theme") {
            onMain {
                val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
                fun matches(luminance: Double, requestedDark: Boolean): Boolean {
                    val measuredDark = when {
                        luminance > .6 -> true
                        luminance < .16 -> false
                        else -> return false
                    }
                    return requestedDark == measuredDark && (darkIcons == null || measuredDark == darkIcons)
                }
                GlassDiagnostics.barContrastSamples > before &&
                    matches(GlassDiagnostics.topLuminance, bars.isAppearanceLightStatusBars) &&
                    matches(GlassDiagnostics.bottomLuminance, bars.isAppearanceLightNavigationBars)
            }
        }
    }

    private fun systemBarsProof(before: Long): JSONObject = onMain {
        val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
        JSONObject().put("statusDarkIcons", bars.isAppearanceLightStatusBars).put("navigationDarkIcons", bars.isAppearanceLightNavigationBars)
            .put("topLuminance", GlassDiagnostics.topLuminance).put("bottomLuminance", GlassDiagnostics.bottomLuminance)
            .put("framesBefore", before).put("frames", GlassDiagnostics.barContrastSamples)
            .put("samples", GlassDiagnostics.lastBarSamplePixels).put("maxSamplePixels", GlassDiagnostics.maxBarSamplePixels)
    }

    private fun systemBarBounds(): Pair<Rect, Rect> = onMain {
        val view = activity.window.decorView
        val insets = requireNotNull(ViewCompat.getRootWindowInsets(view))
        val top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
        val bottom = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
        check(top > 0 && bottom > 0)
        Rect(0, 0, view.width, top) to Rect(0, view.height - bottom, view.width, view.height)
    }

    /** Independent final-display samples at the page's clear right edge. The
     * sampled Surface buffer and requested appearance alone cannot establish
     * what the display actually rendered behind either system bar.
     */
    private fun measurePageBackdrop(file: File): JSONObject {
        val (status, navigation) = systemBarBounds()
        val screen = requireNotNull(BitmapFactory.decodeFile(file.absolutePath))
        try {
            assertEquals(screen.width, status.width()); assertEquals(screen.height, navigation.bottom)
            val x = screen.width - 4
            fun sample(area: Rect): Pair<JSONArray, Double> {
                val colors = JSONArray()
                val luminance = ArrayList<Double>()
                for (index in 0 until 8) {
                    val y = area.top + area.height() * (index * 2 + 1) / 16
                    val color = screen.getPixel(x, y)
                    assertEquals(255, color ushr 24)
                    colors.put(JSONObject().put("y", y).put("argb", color))
                    luminance.add(ColorUtils.calculateLuminance(color))
                }
                luminance.sort()
                return colors to (luminance[3] + luminance[4]) / 2
            }
            val top = sample(status); val bottom = sample(navigation)
            return JSONObject().put("statusBounds", bounds(status)).put("navigationBounds", bounds(navigation)).put("x", x)
                .put("topSamples", top.first).put("bottomSamples", bottom.first)
                .put("topLuminance", top.second).put("bottomLuminance", bottom.second)
        } finally { screen.recycle() }
    }

    private fun verifyPageBackdrop(backdrop: JSONObject, bars: JSONObject, expectedBackground: Int? = null) {
        for ((prefix, flag) in listOf("top" to "statusDarkIcons", "bottom" to "navigationDarkIcons")) {
            val luminance = backdrop.getDouble(prefix + "Luminance")
            assertTrue("The captured page edge must have a measurable bright or dark palette", luminance > .6 || luminance < .16)
            val darkInk = luminance > .6
            assertEquals("Requested ink must follow the captured page edge", darkInk, bars.getBoolean(flag))
            val sampled = bars.getDouble(prefix + "Luminance")
            assertTrue("The bounded page sample must agree with the actual final-display palette", if (darkInk) sampled > .6 else sampled < .16)
            if (expectedBackground != null) {
                val samples = backdrop.getJSONArray(prefix + "Samples")
                for (index in 0 until samples.length()) assertTrue("The controlled page must continue beneath the transparent system bars",
                    colorDistance(expectedBackground, samples.getJSONObject(index).getInt("argb")) <= 16)
            }
        }
    }

    private fun capturedPaletteMatches(rendered: Double, sampled: Double, requestedDark: Boolean): Boolean {
        if (!rendered.isFinite() || !sampled.isFinite() || rendered !in 0.0..1.0 || sampled !in 0.0..1.0) return false
        return when {
            rendered > .6 -> requestedDark && sampled > .6
            rendered < .16 -> !requestedDark && sampled < .16
            else -> false
        }
    }

    private data class CapturedPageBars(val bars: JSONObject, val backdrop: JSONObject, val attempts: JSONArray)

    /** Document/theme repaint and copied glass can reach the display separately.
     * A new sampled buffer alone may still precede the displayed palette. Require
     * committed screenshots to converge, without retrying any final assertion.
     */
    private fun captureSettledPageBars(before: Long, file: File, profile: String, url: String,
                                       controlledFixture: GlassPage? = null, hierarchy: File? = null): CapturedPageBars {
        val expectedPhase = phase
        val expectation: Pair<String, Boolean?> = when (expectedPhase) {
            "https-light-icon-render" -> "light" to null
            "https-dark-icon-render" -> "dark" to null
            "http-contrast-light-dark" -> "light" to false
            "http-contrast-light-light" -> "light" to true
            "http-contrast-dark-dark" -> "dark" to false
            "http-contrast-dark-light" -> "dark" to true
            else -> error("Only the exact HTTPS icon and owned HTTP contrast phases may be captured")
        }
        val (expectedTheme, expectedDarkIcons) = expectation
        val controlledTone = expectedDarkIcons?.let { if (it) "light" else "dark" }
        if (controlledTone == null) {
            check(controlledFixture == null && hierarchy == null && url == "https://www.google.com/robots.txt")
        } else {
            check(controlledFixture != null && hierarchy != null && url == controlledFixture.contrastUrl(controlledTone))
        }
        val deadline = SystemClock.elapsedRealtime() + 30000
        val attempts = JSONArray()
        var lastAttemptedSample = before
        var stablePalette: Pair<Boolean, Boolean>? = null
        var consecutive = 0
        fun fixtureIsCurrent() = onMain {
            phase == expectedPhase && activity.home.theme == expectedTheme && activity.home.profileKey == profile &&
                activity.home.current?.url == url && !activity.home.privateMode &&
                (expectedDarkIcons != null || activity.controller.currentStatus.secure) &&
                activity.accountReady && !activity.startupLocked && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        }
        while (SystemClock.elapsedRealtime() < deadline) {
            assertTrue("Only the current public guest fixture may be captured", fixtureIsCurrent())
            if (onMain { GlassDiagnostics.barContrastSamples } <= lastAttemptedSample) {
                SystemClock.sleep(100); continue
            }
            awaitCommittedFrame()
            if (SystemClock.elapsedRealtime() >= deadline) break
            val first = systemBarsProof(before)
            val sample = first.getLong("frames")
            if (sample <= lastAttemptedSample) continue
            lastAttemptedSample = sample
            val started = SystemClock.elapsedRealtime()
            if (hierarchy != null) {
                assertTrue("Only the current owned page hierarchy may be captured", fixtureIsCurrent())
                device.dumpWindowHierarchy(hierarchy)
                assertTrue("The owned short fixture hierarchy must stay bounded", hierarchy.length() in 1L..262144L)
            }
            if (SystemClock.elapsedRealtime() >= deadline) break
            assertTrue("The owned page must still be focused immediately before capture", fixtureIsCurrent())
            assertTrue(device.takeScreenshot(file))
            val last = systemBarsProof(before)
            assertTrue("The owned page must remain current after capture", fixtureIsCurrent())
            val backdrop = measurePageBackdrop(file)
            val sameSample = sample == last.getLong("frames") &&
                first.getBoolean("statusDarkIcons") == last.getBoolean("statusDarkIcons") &&
                first.getBoolean("navigationDarkIcons") == last.getBoolean("navigationDarkIcons") &&
                first.getDouble("topLuminance") == last.getDouble("topLuminance") &&
                first.getDouble("bottomLuminance") == last.getDouble("bottomLuminance")
            val intendedTone = expectedDarkIcons == null ||
                (first.getBoolean("statusDarkIcons") == expectedDarkIcons && first.getBoolean("navigationDarkIcons") == expectedDarkIcons)
            val aligned = sameSample && intendedTone &&
                capturedPaletteMatches(backdrop.getDouble("topLuminance"), first.getDouble("topLuminance"), first.getBoolean("statusDarkIcons")) &&
                capturedPaletteMatches(backdrop.getDouble("bottomLuminance"), first.getDouble("bottomLuminance"), first.getBoolean("navigationDarkIcons"))
            val palette = backdrop.getDouble("topLuminance").let { it > .6 } to
                backdrop.getDouble("bottomLuminance").let { it > .6 }
            consecutive = if (aligned) { if (palette == stablePalette) consecutive + 1 else 1 } else 0
            stablePalette = if (aligned) palette else null
            val observation = JSONObject().put("phase", phase).put("startedElapsedRealtime", started)
                .put("finishedElapsedRealtime", SystemClock.elapsedRealtime())
                .put("sampleBeforeCapture", first).put("sampleAfterCapture", last)
                .put("expectedDarkIcons", expectedDarkIcons ?: JSONObject.NULL).put("intendedTone", intendedTone)
                .put("displayedTopLuminance", backdrop.getDouble("topLuminance"))
                .put("displayedBottomLuminance", backdrop.getDouble("bottomLuminance"))
                .put("sampleStable", sameSample).put("aligned", aligned).put("consecutiveAlignedSamples", consecutive)
            check(contrastSettleAttempts.length() < 64) { "Bounded contrast observation budget exceeded" }
            attempts.put(observation); contrastSettleAttempts.put(observation)
            if (consecutive >= 2 && SystemClock.elapsedRealtime() < deadline)
                return CapturedPageBars(first, backdrop, attempts)
        }
        error("Fresh page samples, requested ink and actual displayed backdrop did not converge before the existing 30-second deadline")
    }

    private val systemGlyphs = linkedMapOf(
        "status-clock" to "com.android.systemui:id/clock",
        "status-icons" to "com.android.systemui:id/system_icons",
        "navigation-back" to "com.android.launcher3:id/back",
        "navigation-home" to "com.android.launcher3:id/home",
        "navigation-recents" to "com.android.launcher3:id/recent_apps")

    /** Bind every glyph rectangle to the actual archived native hierarchy. No
     * predicted screen coordinates or requested-icon booleans stand in for it.
     */
    private fun measureSystemGlyphs(image: File, hierarchy: File, background: Int): JSONObject {
        val (status, navigation) = systemBarBounds()
        val observed = mutableMapOf<String, MutableList<Rect>>()
        val parser = Xml.newPullParser()
        hierarchy.reader().use { input ->
            parser.setInput(input)
            while (parser.eventType != XmlPullParser.END_DOCUMENT) {
                if (parser.eventType == XmlPullParser.START_TAG && parser.name == "node") {
                    val id = parser.getAttributeValue(null, "resource-id")
                    if (id in systemGlyphs.values && parser.getAttributeValue(null, "visible-to-user") == "true") {
                        val raw = parser.getAttributeValue(null, "bounds")
                        val match = requireNotNull(Regex("\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]").matchEntire(raw))
                        val values = match.groupValues.drop(1).map(String::toInt)
                        observed.getOrPut(id) { mutableListOf() }.add(Rect(values[0], values[1], values[2], values[3]))
                    }
                }
                parser.next()
            }
        }
        val screen = requireNotNull(BitmapFactory.decodeFile(image.absolutePath))
        try {
            val glyphs = JSONArray()
            for ((role, resource) in systemGlyphs) {
                val rect = observed[resource]?.singleOrNull() ?: error("The actual visible system glyph must be unique: $resource")
                val owner = if (role.startsWith("status-")) status else navigation
                assertTrue("The observed glyph must lie inside its actual system bar", !rect.isEmpty && owner.contains(rect))
                var ink = 0; var backdrop = 0
                for (y in rect.top until rect.bottom) for (x in rect.left until rect.right) {
                    val color = screen.getPixel(x, y)
                    assertEquals(255, color ushr 24)
                    val luminance = ColorUtils.calculateLuminance(color)
                    if (if (background == android.graphics.Color.WHITE) luminance < .16 else luminance > .6) ink++
                    if (colorDistance(color, background) <= 16) backdrop++
                }
                glyphs.put(JSONObject().put("role", role).put("resourceId", resource).put("bounds", bounds(rect))
                    .put("sampledPixels", rect.width() * rect.height()).put("inkPixels", ink).put("backgroundPixels", backdrop))
            }
            return JSONObject().put("statusBounds", bounds(status)).put("navigationBounds", bounds(navigation))
                .put("backgroundArgb", background).put("hierarchy", hierarchy.name).put("glyphs", glyphs)
        } finally { screen.recycle() }
    }

    private fun verifyControlledContrast(fixture: GlassPage, fixtureProfile: String, observations: JSONArray) {
        // Explicit author colors remain independent of the app theme. End on a
        // white page in the dark app, so returning Home must change the ink.
        for (theme in listOf("light", "dark")) for (tone in listOf("dark", "light")) {
            phase = "http-contrast-$theme-$tone"
            onMain { activity.home.chooseTheme(theme) }
            val url = fixture.contrastUrl(tone)
            address(url)
            assertTrue(device.wait(Until.hasObject(By.text("Mouse contrast fixture $tone")), 30000))
            eventually("The controlled page must finish loading with the keyboard hidden") {
                onMain { activity.home.current?.url == url && !activity.controller.currentStatus.loading &&
                    ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == false }
            }
            val before = onMain { GlassDiagnostics.barContrastSamples }
            val stem = "home61-contrast-$theme-$tone"
            val hierarchy = File(evidence, "$stem.xml")
            val image = File(evidence, "$stem.png")
            val capture = captureSettledPageBars(before, image, fixtureProfile, url, fixture, hierarchy)
            val background = if (tone == "light") android.graphics.Color.WHITE else android.graphics.Color.BLACK
            val barProof = capture.bars
            val backdrop = capture.backdrop
            val glyphs = measureSystemGlyphs(image, hierarchy, background)
            val page = onMain { requireNotNull(activity.controller.browserBounds()) }
            val row = JSONObject().put("theme", theme).put("pageTone", tone).put("pageUrl", url)
                .put("frameCommitted", true).put("pageBounds", bounds(page)).put("screenshot", image.name)
                .put("systemBars", barProof).put("pageBackdrop", backdrop).put("systemBarPixels", glyphs)
                .put("contrastSettleAttempts", capture.attempts)
            observations.put(row)
            if (theme == "light" && tone == "dark") row.put("debugWindowDumps", recordFixtureWindows("contrast-light-dark", fixtureProfile, url))
            verifyPageBackdrop(backdrop, barProof, background)
            val measured = glyphs.getJSONArray("glyphs")
            for (index in 0 until measured.length()) {
                val glyph = measured.getJSONObject(index)
                assertTrue("The actual ${glyph.getString("role")} pixels must contrast with the page", glyph.getInt("inkPixels") >= 16)
                assertTrue("The page must remain visible around each system glyph", glyph.getInt("backgroundPixels") > glyph.getInt("sampledPixels") / 2)
            }
            onMain {
                assertEquals(android.graphics.Color.TRANSPARENT, activity.window.statusBarColor)
                assertEquals(android.graphics.Color.TRANSPARENT, activity.window.navigationBarColor)
            }
        }
    }

    /** Inspect the final display, separately from the page Surface's PixelCopy.
     * A stale transparent hole can hide a valid buffer; view bounds and a blurred
     * buffer alone therefore cannot establish that the page is actually visible.
     */
    private fun measurePageCompositor(file: File, glassBounds: Rect, viewport: JSONObject): JSONObject {
        val screen = requireNotNull(BitmapFactory.decodeFile(file.absolutePath))
        val referenceY = screen.height / 3
        val bands = JSONArray()
        val glassSamples = JSONArray()
        try {
            val bar = node("home_address_bar").visibleBounds
            val clearBottom = bar.top - (BROWSER_GLASS_FADE_DP * context.resources.displayMetrics.density).roundToInt() - 8
            for (y in listOf(screen.height * 70 / 100, screen.height * 82 / 100, clearBottom)) {
                var matched = 0
                for (index in 0 until 10) {
                    val x = screen.width * (5 + 10 * index) / 100
                    val reference = screen.getPixel(x, referenceY)
                    if (stripeColor(reference) && colorDistance(reference, screen.getPixel(x, y)) <= 16) matched++
                }
                bands.put(JSONObject().put("y", y).put("samples", 10).put("matched", matched).put("ratio", matched / 10.0))
            }
            val y = glassBounds.top + glassBounds.height() / 8
            for (percent in listOf(35, 65)) {
                val x = screen.width * percent / 100
                glassSamples.put(JSONObject().put("x", x).put("argb", screen.getPixel(x, y)))
            }
            val native = onMain { nativeCompositorGeometry() }
            val (_, navigation) = systemBarBounds()
            val edgeSampleLeft = screen.width * 10 / 100
            val edgeSampleRight = screen.width * 22 / 100
            fun roughnessAt(row: Int): Double {
                val first = edgeSampleLeft
                val last = edgeSampleRight
                var total = 0L
                var pagePixels = 0
                for (x in first until last) {
                    val pixel = screen.getPixel(x, row)
                    val redBlue = (pixel ushr 16 and 255) + (pixel and 255)
                    if (redBlue in 220..330 && (pixel ushr 8 and 255) <= 40) pagePixels++
                }
                assertTrue("Edge samples must show the fixture page, without icon glyphs or an opaque app fill",
                    pagePixels >= (last - first) * .95)
                for (x in first + 1 until last) {
                    val a = screen.getPixel(x - 1, row); val b = screen.getPixel(x, row)
                    total += abs((a ushr 16 and 255) - (b ushr 16 and 255)) +
                        abs((a ushr 8 and 255) - (b ushr 8 and 255)) + abs((a and 255) - (b and 255))
                }
                return total.toDouble() / ((last - first - 1) * 3)
            }
            val clearRoughness = roughnessAt(clearBottom)
            val edgeY = navigation.centerY()
            val edgeRoughness = roughnessAt(edgeY)
            // Match the measured document's protected status/cutout area.
            // statusBars alone can be shorter than the display cutout.
            val topY = maxOf(1, native.getJSONObject("browserInsets").getInt("top") / 8)
            val topRoughness = roughnessAt(topY)
            assertTrue("The displayed clear fixture texture must be measurable", clearRoughness > 2)
            assertTrue("The actual navigation-edge pixels must contain progressive blur", edgeRoughness < clearRoughness * .55)
            assertTrue("The actual status-edge pixels must contain progressive blur", topRoughness < clearRoughness * .55)
            return native.put("frameCommitted", true).put("screenshot", file.name).put("referenceY", referenceY)
                .put("pageBands", bands).put("glassBounds", bounds(glassBounds)).put("glassSampleY", y)
                .put("glassSamples", glassSamples).put("viewport", viewport)
                .put("edgeProof", JSONObject().put("clearY", clearBottom).put("edgeY", edgeY)
                    .put("fadePx", (BROWSER_GLASS_FADE_DP * context.resources.displayMetrics.density).roundToInt())
                    .put("sampleLeft", edgeSampleLeft).put("sampleRight", edgeSampleRight).put("fixturePaletteVerified", true)
                    .put("topY", topY).put("topRoughness", topRoughness)
                    .put("clearRoughness", clearRoughness).put("edgeRoughness", edgeRoughness)
                    .put("edgeFrames", onMain { GlassDiagnostics.edgeFrames })
                    .put("maxSamplePixels", onMain { GlassDiagnostics.maxEdgeSamplePixels }).put("passed", true))
        } finally { screen.recycle() }
    }

    private fun colorDistance(first: Int, second: Int): Int = maxOf(
        abs((first ushr 16 and 255) - (second ushr 16 and 255)),
        abs((first ushr 8 and 255) - (second ushr 8 and 255)), abs((first and 255) - (second and 255)))
    private fun stripeColor(color: Int) = colorDistance(color, 0xFFFF1111.toInt()) <= 16 || colorDistance(color, 0xFF1111FF.toInt()) <= 16

    private fun nativeCompositorGeometry(): JSONObject {
        val browser = requireNotNull(activity.controller.visibleBrowserView())
        fun surfaceIn(view: View): SurfaceView? {
            if (view is SurfaceView) return view
            if (view is ViewGroup) for (index in 0 until view.childCount) surfaceIn(view.getChildAt(index))?.let { return it }
            return null
        }
        fun windowBounds(view: View): Rect {
            val origin = IntArray(2); view.getLocationInWindow(origin)
            return Rect(origin[0], origin[1], origin[0] + view.width, origin[1] + view.height)
        }
        val surface = requireNotNull(surfaceIn(browser))
        val visible = Rect(); assertTrue(surface.getGlobalVisibleRect(visible))
        val root = activity.window.decorView
        val insets = requireNotNull(ViewCompat.getRootWindowInsets(root))
        val ancestorClips = JSONArray()
        var parent = surface.parent as? View
        while (parent != null) {
            ancestorClips.put(JSONObject().put("type", parent.javaClass.name).put("bounds", bounds(windowBounds(parent)))
                .put("clipBounds", parent.clipBounds?.let(::bounds) ?: JSONObject.NULL)
                .put("clipToOutline", parent.clipToOutline)
                .put("clipChildren", (parent as? ViewGroup)?.clipChildren ?: JSONObject.NULL))
            parent = parent.parent as? View
        }
        val safe = browser.browserInsets
        val systemSafe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val document = windowBounds(surface)
        return JSONObject().put("browserInsets", JSONObject().put("top", safe.top).put("left", safe.left)
            .put("right", safe.right).put("bottom", safe.bottom).put("systemTop", systemSafe.top)
            .put("systemLeft", systemSafe.left).put("systemRight", systemSafe.right)
            .put("fade", (BROWSER_GLASS_FADE_DP * context.resources.displayMetrics.density).roundToInt()))
            .put("documentBounds", bounds(document))
            .put("surface", JSONObject().put("type", surface.javaClass.name)
            .put("viewBounds", bounds(windowBounds(surface))).put("globalVisibleBounds", bounds(visible))
            .put("holderFrame", bounds(surface.holder.surfaceFrame)).put("rootBounds", bounds(windowBounds(root)))
            .put("clipBounds", surface.clipBounds?.let(::bounds) ?: JSONObject.NULL).put("ancestors", ancestorClips)
            .put("imeRecovery", JSONObject().put("requests", browser.surfaceRecoveryRequests)
                .put("last", browser.lastSurfaceRecovery?.let { JSONObject().put("width", it.width).put("reducedHeight", it.reducedHeight)
                    .put("restoredHeight", it.restoredHeight).put("imeBottom", it.imeBottom) } ?: JSONObject.NULL)))
            .put("ime", JSONObject().put("visible", insets.isVisible(WindowInsetsCompat.Type.ime()))
                .put("bottom", insets.getInsets(WindowInsetsCompat.Type.ime()).bottom))
    }

    private fun verifyPageCompositor(proof: JSONObject, page: Rect) {
        val bands = proof.getJSONArray("pageBands")
        for (index in 0 until bands.length()) {
            val band = bands.getJSONObject(index)
            assertTrue("The final display must show the page below the former IME clip at y=${band.getInt("y")}", band.getInt("matched") >= 9)
        }
        val samples = proof.getJSONArray("glassSamples")
        val red = samples.getJSONObject(0).getInt("argb")
        val blue = samples.getJSONObject(1).getInt("argb")
        assertTrue("The visible glass must retain the actual red backdrop at its own location",
            (red ushr 16 and 255) - (red and 255) >= 40 && (red ushr 16 and 255) - (red ushr 8 and 255) >= 30)
        assertTrue("The visible glass must retain the actual blue backdrop at its own location",
            (blue and 255) - (blue ushr 16 and 255) >= 40 && (blue and 255) - (blue ushr 8 and 255) >= 30)
        val surface = proof.getJSONObject("surface")
        val safe = proof.getJSONObject("browserInsets")
        assertEquals(safe.getInt("systemTop"), safe.getInt("top"))
        assertEquals(safe.getInt("systemLeft"), safe.getInt("left"))
        assertEquals(safe.getInt("systemRight"), safe.getInt("right"))
        assertTrue(safe.getInt("bottom") > 0)
        val expectedSurface = Rect(page.left + safe.getInt("left"), page.top + safe.getInt("top"),
            page.right - safe.getInt("right"), page.bottom - safe.getInt("bottom"))
        for (key in listOf("viewBounds", "globalVisibleBounds"))
            assertEquals("The actual surface $key is the clear document above glass and below status/cutout", bounds(expectedSurface).toString(), surface.getJSONArray(key).toString())
        assertEquals(bounds(page).toString(), surface.getJSONArray("rootBounds").toString())
        assertEquals(bounds(Rect(0, 0, expectedSurface.width(), expectedSurface.height())).toString(), surface.getJSONArray("holderFrame").toString())
        assertEquals("The physical surface ends the document above the address controls and fade",
            node("home_address_bar").visibleBounds.top - safe.getInt("fade"), expectedSurface.bottom)
        assertEquals(bounds(expectedSurface).toString(),
            proof.getJSONArray("documentBounds").toString())
        val ime = proof.getJSONObject("ime")
        assertFalse(ime.getBoolean("visible")); assertEquals(0, ime.getInt("bottom"))
        val viewport = proof.getJSONObject("viewport")
        val scale = viewport.getDouble("devicePixelRatio")
        assertTrue(scale.isFinite() && scale > 0)
        for (key in listOf("innerHeight", "clientHeight", "visualHeight"))
            assertEquals("The actual DOM $key must equal the physical clear surface height",
                expectedSurface.height().toDouble(), viewport.getDouble(key) * scale, maxOf(4.0, scale))
        assertEquals(0.0, viewport.getDouble("scrollY"), .1)
    }

    /** A real HTTPS document exercises the unmodified site's own /favicon.ico loader.
     * The high-contrast loopback document stays HTTP and therefore shows a fallback.
     * No bitmap is inserted into the controller, and no TLS verifier is replaced.
     */
    private fun verifyHttpsFavicon(fixtureProfile: String): JSONObject {
        val pageUrl = "https://www.google.com/robots.txt"
        val iconUrl = "https://www.google.com/favicon.ico"
        phase = "https-page-loading"
        address(pageUrl)
        eventually("The real HTTPS page must be secure and load its own actual favicon") {
            onMain { activity.home.current?.url == pageUrl && activity.controller.currentStatus.secure &&
                !activity.controller.currentStatus.loading && activity.controller.iconForUrl(pageUrl) != null }
        }
        phase = "https-icon-network"
        val connection = URL(iconUrl).openConnection() as HttpsURLConnection
        var mime = ""
        val bytes = try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 10000; connection.readTimeout = 10000
            connection.setRequestProperty("Accept", "image/avif,image/webp,image/png,image/x-icon,image/*;q=0.8")
            assertEquals("The independent HTTPS icon request must succeed without a redirect", 200, connection.responseCode)
            assertTrue(connection.contentLengthLong <= 262144)
            mime = connection.contentType.orEmpty()
            connection.inputStream.use { input ->
                val output = ByteArrayOutputStream(); val buffer = ByteArray(8192)
                while (output.size() <= 262144) {
                    val count = input.read(buffer, 0, minOf(buffer.size, 262145 - output.size()))
                    if (count < 0) break
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            }
        } finally { connection.disconnect() }
        assertTrue(bytes.isNotEmpty() && bytes.size <= 262144)
        val expected = requireNotNull(HomeIconDecoder.decode(bytes)) { "The site's received bytes must decode with the real Android decoder" }
        try {
            val actual = onMain { requireNotNull(activity.controller.iconForUrl(pageUrl)) }
            assertEquals(expected.width, actual.width); assertEquals(expected.height, actual.height)
            val actualPixels = onMain { pixels(actual) }
            assertArrayEquals("The controller bitmap must match the separately fetched real network image", pixels(expected), actualPixels)
            val argb = ByteArray(actualPixels.size * 4)
            actualPixels.forEachIndexed { index, color ->
                argb[index * 4] = (color ushr 24).toByte(); argb[index * 4 + 1] = (color ushr 16).toByte()
                argb[index * 4 + 2] = (color ushr 8).toByte(); argb[index * 4 + 3] = color.toByte()
            }
            File(evidence, "home61-favicon-network.ico").writeBytes(bytes)
            File(evidence, "home61-favicon-bitmap.argb").writeBytes(argb)
            val observations = JSONArray()
            var windowDumps = JSONArray()
            for (theme in listOf("light", "dark")) {
                phase = "https-$theme-icon-render"
                onMain { activity.home.chooseTheme(theme) }
                device.waitForIdle(1000)
                instrumentation.waitForIdleSync()
                awaitCommittedFrame()
                // Plain-text HTTPS documents can adopt Gecko's preferred color
                // scheme. The captured page determines its contrast category;
                // the controlled pages below guarantee both ink branches in
                // both app themes without assuming this site's palette.
                val barFramesBefore = onMain { GlassDiagnostics.barContrastSamples }
                val currentUrl = onMain { activity.home.current?.url }
                assertEquals(pageUrl, currentUrl)
                assertTrue(onMain { activity.controller.currentStatus.secure })
                val favicon = node("home_address_favicon").visibleBounds
                val page = onMain { requireNotNull(activity.controller.browserBounds()) }
                assertTrue("The visible HTTPS favicon must lie on the page's floating controls", page.contains(favicon))
                val name = "home61-favicon-$theme.png"
                val file = File(evidence, name)
                val capture = captureSettledPageBars(barFramesBefore, file, fixtureProfile, pageUrl)
                val barProof = capture.bars
                val backdrop = capture.backdrop
                verifyPageBackdrop(backdrop, barProof)
                observations.put(measureDrawnFavicon(file, favicon, expected)
                    .put("theme", theme).put("currentUrl", currentUrl).put("securePage", true)
                    .put("frameCommitted", true)
                    .put("pageBounds", bounds(page)).put("faviconBounds", bounds(favicon)).put("screenshot", name)
                    .put("systemBars", barProof).put("pageBackdrop", backdrop).put("contrastSettleAttempts", capture.attempts))
                if (theme == "dark") windowDumps = recordFixtureWindows("https-dark", fixtureProfile, pageUrl)
            }
            return JSONObject().put("pageUrl", pageUrl).put("currentUrl", onMain { activity.home.current?.url })
                .put("iconUrl", iconUrl).put("httpStatus", 200).put("mime", mime)
                .put("networkBytes", bytes.size).put("networkSha256", sha256(bytes))
                .put("bitmapWidth", actual.width).put("bitmapHeight", actual.height).put("bitmapPixelsSha256", sha256(argb))
                .put("bitmapMatchesNetworkIcon", true).put("securePage", true).put("redirectsFollowed", false)
                .put("observations", observations).put("debugWindowDumps", windowDumps)
        } finally { expected.recycle() }
    }

    private fun pixels(bitmap: Bitmap) = IntArray(bitmap.width * bitmap.height).also {
        bitmap.getPixels(it, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    }
    private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    private fun awaitCommittedFrame() {
        val committed = CountDownLatch(1)
        val callback = Runnable { committed.countDown() }
        val observer = onMain {
            if (Build.VERSION.SDK_INT >= 29) {
                val decor = activity.window.decorView
                check(decor.isAttachedToWindow && decor.isHardwareAccelerated)
                decor.viewTreeObserver.also {
                    it.registerFrameCommitCallback(callback)
                    decor.postInvalidateOnAnimation()
                }
            } else error("The installed favicon gate requires the public frame-commit API")
        }
        val rendered = committed.await(5, TimeUnit.SECONDS)
        if (!rendered) onMain { if (Build.VERSION.SDK_INT >= 29 && observer.isAlive) observer.unregisterFrameCommitCallback(callback) }
        assertTrue("The actual Compose foreground must commit before its native screenshot", rendered)
    }

    /** Compare opaque colored image pixels with the actual native capture, allowing
     * two pixels of layout rounding. A monochrome globe cannot satisfy this gate.
     */
    private fun measureDrawnFavicon(file: File, bounds: Rect, expected: Bitmap): JSONObject {
        val screen = requireNotNull(BitmapFactory.decodeFile(file.absolutePath))
        val size = (21 * activity.resources.displayMetrics.density).roundToInt()
        val image = Bitmap.createScaledBitmap(expected, size, size, true)
        try {
            val samples = ArrayList<Triple<Int, Int, Int>>()
            for (y in 0 until size) for (x in 0 until size) {
                val color = image.getPixel(x, y)
                val red = color ushr 16 and 255; val green = color ushr 8 and 255; val blue = color and 255
                if (color ushr 24 >= 250 && maxOf(red, green, blue) - minOf(red, green, blue) >= 60)
                    samples.add(Triple(x, y, color))
            }
            assertTrue("The actual icon must contain visible colored pixels", samples.isNotEmpty())
            val left = bounds.centerX() - size / 2; val top = bounds.centerY() - size / 2
            var best = 0
            for (dy in -2..2) for (dx in -2..2) {
                val matched = samples.count { (x, y, source) ->
                    val px = left + x + dx; val py = top + y + dy
                    if (px !in 0 until screen.width || py !in 0 until screen.height) false else {
                        val rendered = screen.getPixel(px, py)
                        abs((source ushr 16 and 255) - (rendered ushr 16 and 255)) <= 36 &&
                            abs((source ushr 8 and 255) - (rendered ushr 8 and 255)) <= 36 &&
                            abs((source and 255) - (rendered and 255)) <= 36
                    }
                }
                best = maxOf(best, matched)
            }
            val ratio = best.toDouble() / samples.size
            assertTrue("The real HTTPS favicon must be visibly drawn in the native address bar ($best/${samples.size})", ratio >= .80)
            return JSONObject().put("drawnSizePx", size).put("sampledPixels", samples.size)
                .put("matchedPixels", best).put("matchRatio", ratio)
        } finally { if (image !== expected) image.recycle(); screen.recycle() }
    }

    /** Concurrent SystemUI/compositor diagnostics from this owned emulator's
     * known public guest fixture, before account UI. These dumps never grant a
     * passing result; final display pixels remain the acceptance authority.
     */
    private fun recordFixtureWindows(label: String, profile: String, url: String): JSONArray {
        fun allowed() = onMain {
            (phase.startsWith("http-") || phase.startsWith("https-")) &&
                activity.home.profileKey == profile && activity.home.current?.url == url &&
                !activity.home.privateMode && activity.accountReady && !activity.startupLocked && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        }
        val result = JSONArray()
        fun appearance() = onMain {
            val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
            val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
            JSONObject().put("requestedStatusDarkIcons", bars.isAppearanceLightStatusBars)
                .put("requestedNavigationDarkIcons", bars.isAppearanceLightNavigationBars)
                .put("imeVisible", insets?.isVisible(WindowInsetsCompat.Type.ime()) == true)
                .put("imeBottom", insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0)
                .put("windowFlags", activity.window.attributes.flags).put("elapsedRealtime", SystemClock.elapsedRealtime())
        }
        val commands = mutableListOf("displays" to "dumpsys -t 3 window displays",
            "windows" to "dumpsys -t 3 window windows", "layers" to "dumpsys -t 3 SurfaceFlinger")
        if (label == "contrast-light-dark" || label == "failure") commands.addAll(listOf(
            "fingerprint" to "getprop ro.build.fingerprint",
            "systemui" to "dumpsys -t 5 activity service com.android.systemui/.SystemUIService LightBarController TaskbarDelegate OverviewProxyService",
            "taskbar" to "dumpsys -t 5 activity service com.android.launcher3/com.android.quickstep.TouchInteractionService"))
        for ((suffix, command) in commands) {
            if (!allowed() || diagnosticDumpRemaining <= 0) break
            val limit = minOf(128 * 1024, diagnosticDumpRemaining)
            val at = SystemClock.elapsedRealtime()
            val before = appearance()
            try {
                val descriptor = instrumentation.uiAutomation.executeShellCommand(command)
                val bytes = ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { input ->
                    val output = ByteArrayOutputStream(); val buffer = ByteArray(4096)
                    while (output.size() <= limit) {
                        val count = input.read(buffer, 0, minOf(buffer.size, limit + 1 - output.size()))
                        if (count < 0) break
                        output.write(buffer, 0, count)
                    }
                    output.toByteArray()
                }
                if (!allowed()) break
                val name = "home61-system-$label-$suffix.txt"
                val kept = if (bytes.size > limit) bytes.copyOf(limit) else bytes
                File(evidence, name).writeBytes(kept)
                diagnosticDumpRemaining -= kept.size
                result.put(JSONObject().put("file", name).put("bytes", kept.size).put("limit", limit)
                    .put("truncated", bytes.size > limit).put("startedElapsedRealtime", at)
                    .put("finishedElapsedRealtime", SystemClock.elapsedRealtime())
                    .put("appearanceBefore", before).put("appearanceAfter", appearance()))
            } catch (error: Exception) {
                result.put(JSONObject().put("file", "home61-system-$label-$suffix.txt").put("errorType", error.javaClass.simpleName))
            }
        }
        return result
    }

    /** Failure metadata never contains text, URLs, passwords or captured bitmap bytes.
     * A diagnostic screenshot is allowed only on the known non-private fixture
     * pages, before account UI, with the ordinary focused window unprotected.
     */
    private fun recordFailureDiagnostics(facts: JSONObject, fixtureProfile: String?, fixtureUrls: Set<String>, viewport: JSONObject?) {
        val diagnostic = runCatching { onMain {
            val browser = activity.controller.visibleBrowserView()
            // Numeric transition history belongs only to this test's public
            // page. It never includes session/profile identifiers or content.
            val recoveryTrace = if (browser != null &&
                browser.session != null && browser.session === activity.controller.activeSession &&
                browser.isAttachedToWindow && browser.isShown && !activity.controller.overviewVisible &&
                (phase.startsWith("http-") || phase.startsWith("https-")) && fixtureProfile != null &&
                activity.home.profileKey == fixtureProfile && !activity.home.privateMode && activity.hasWindowFocus() &&
                activity.accountReady && !activity.startupLocked && !activity.isFinishing && !activity.isDestroyed &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                activity.home.current?.url in fixtureUrls) JSONArray().apply {
                browser.surfaceRecoveryTrace.takeLast(16).forEach { row ->
                    put(JSONObject().put("eventCode", row.eventCode)
                        .put("width", row.width).put("height", row.height)
                        .put("rootWidth", row.rootWidth).put("rootHeight", row.rootHeight)
                        .put("imeVisible", row.imeVisible).put("imeBottom", row.imeBottom)
                        .put("eligible", row.eligible).put("armed", row.armed))
                }
            } else null
            val surfaces = JSONArray()
            val queue = ArrayDeque<View>()
            if (browser != null) queue.add(browser)
            var visited = 0
            while (queue.isNotEmpty() && visited++ < 128) {
                val view = queue.removeFirst()
                if (view is SurfaceView || view is TextureView) {
                    val at = IntArray(2); view.getLocationInWindow(at)
                    surfaces.put(JSONObject().put("type", view.javaClass.name).put("width", view.width).put("height", view.height)
                        .put("left", at[0]).put("top", at[1]).put("attached", view.isAttachedToWindow).put("shown", view.isShown)
                        .put("available", if (view is SurfaceView) view.holder.surface.isValid else (view as TextureView).isAvailable))
                }
                if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
            }
            JSONObject().put("phase", phase).put("frames", GlassDiagnostics.frames)
                .put("sourceRoughness", GlassDiagnostics.sourceRoughness).put("blurredRoughness", GlassDiagnostics.blurredRoughness)
                .put("samplePixels", GlassDiagnostics.lastBlurredPixels).put("maxSamplePixels", GlassDiagnostics.maxSamplePixels)
                .put("privateMode", activity.home.privateMode).put("windowFlags", activity.window.attributes.flags)
                .put("windowSecure", activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
                .put("activityFocused", activity.hasWindowFocus()).put("accountReady", activity.accountReady)
                .put("startupLocked", activity.startupLocked).put("overviewVisible", activity.controller.overviewVisible)
                .put("fixtureProfileActive", fixtureProfile != null && activity.home.profileKey == fixtureProfile)
                .put("hasBrowserView", browser != null).put("surfaces", surfaces)
                .put("browserBounds", activity.controller.browserBounds()?.let(::bounds))
                .put("focusedViewClass", activity.window.decorView.findFocus()?.javaClass?.name)
                .put("imeVisible", ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true)
                .put("barContrastSamples", GlassDiagnostics.barContrastSamples).put("barSamplePixels", GlassDiagnostics.lastBarSamplePixels)
                .put("topLuminance", GlassDiagnostics.topLuminance).put("bottomLuminance", GlassDiagnostics.bottomLuminance)
                .put("statusDarkIcons", WindowCompat.getInsetsController(activity.window, activity.window.decorView).isAppearanceLightStatusBars)
                .put("navigationDarkIcons", WindowCompat.getInsetsController(activity.window, activity.window.decorView).isAppearanceLightNavigationBars)
                .put("fixtureViewport", viewport ?: JSONObject.NULL)
                .put("compositorGeometry", runCatching { nativeCompositorGeometry() }.getOrElse {
                    JSONObject().put("collectionErrorType", it.javaClass.simpleName)
                })
                .also { if (recoveryTrace != null) it.put("surfaceRecoveryTrace", recoveryTrace) }
        } }.getOrElse { JSONObject().put("phase", phase).put("collectionErrorType", it.javaClass.simpleName) }
        runCatching { device.findObject(By.res("home_address"))?.let {
            diagnostic.put("addressFocused", it.isFocused).put("addressBounds", bounds(it.visibleBounds))
        } }
        diagnostic.put("contrastSettleAttempts", contrastSettleAttempts)
        passwordObservation?.let { diagnostic.put("passwordObservation", it) }
        facts.put("failureDiagnostics", diagnostic)
        val mayCapture = runCatching { onMain {
            (phase.startsWith("http-") || phase.startsWith("https-")) && fixtureProfile != null &&
                activity.home.profileKey == fixtureProfile && !activity.home.privateMode && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                activity.home.current?.url in fixtureUrls
        } }.getOrDefault(false)
        if (mayCapture) runCatching {
            if (device.takeScreenshot(File(evidence, "home61-glass-failure.png"))) diagnostic.put("screenshot", "home61-glass-failure.png")
            val diagnosticUrl = onMain { activity.home.current?.url.orEmpty() }
            if (fixtureProfile != null && diagnosticUrl in fixtureUrls)
                diagnostic.put("debugWindowDumps", recordFixtureWindows("failure", fixtureProfile, diagnosticUrl))
        }
    }

    private class GlassPage {
        private val socket = ServerSocket(0)
        private val workers = Executors.newCachedThreadPool()
        private val lastViewport = AtomicReference<String?>()
        fun viewport(): JSONObject? = lastViewport.get()?.let(::JSONObject)
        val url get() = "http://127.0.0.1:${socket.localPort}/glass"
        fun contrastUrl(tone: String): String {
            require(tone in setOf("light", "dark"))
            return "http://127.0.0.1:${socket.localPort}/contrast/$tone"
        }
        fun knownUrls() = setOf(url, contrastUrl("light"), contrastUrl("dark"), "https://www.google.com/robots.txt")
        init {
            workers.execute { while (!socket.isClosed) try {
                val client = socket.accept(); workers.execute { try { client.use { connection ->
                    connection.soTimeout = 5000
                    val input = connection.getInputStream().bufferedReader(Charsets.US_ASCII)
                    val request = input.readLine() ?: return@use
                    var count = 0; while (count++ < 100 && !input.readLine().isNullOrEmpty()) { }
                    val path = request.split(' ').getOrNull(1).orEmpty()
                    if (path.startsWith("/viewport?data=") && path.length < 4096) {
                        val report = URLDecoder.decode(path.substringAfter("/viewport?data="), "UTF-8")
                        // These numeric values come from the fixture's real DOM,
                        // not an injected Android viewport or a predicted size.
                        val value = JSONObject(report)
                        lastViewport.updateAndGet { previous ->
                            if (previous == null || JSONObject(previous).getLong("sequence") < value.getLong("sequence")) value.toString() else previous
                        }
                        connection.getOutputStream().apply {
                            write("HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); flush()
                        }
                        return@use
                    }
                    val contrastTone = when (path) { "/contrast/light" -> "light"; "/contrast/dark" -> "dark"; else -> null }
                    val page = if (contrastTone != null) {
                        val background = if (contrastTone == "light") "#fff" else "#000"
                        val ink = if (contrastTone == "light") "#000" else "#fff"
                        "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><meta name='color-scheme' content='only light'>" +
                            "<title>Mouse contrast fixture $contrastTone</title><style>html,body{margin:0;min-height:100%;color-scheme:only light;background:$background;color:$ink}" +
                            "h1{margin:70px 12px;font:20px sans-serif}</style><h1>Mouse contrast fixture $contrastTone</h1>"
                    } else "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><title>Mouse glass fixture</title><link rel='icon' type='image/png' href='/favicon.ico'>" +
                        "<style>html,body{margin:0;min-height:100%;background:linear-gradient(90deg,transparent 0 25%,#f11 25% 45%,transparent 45% 55%,#11f 55% 75%,transparent 75% 100%),repeating-linear-gradient(90deg,#f11 0 8px,#11f 8px 16px)}h1{margin:70px 12px;background:white;color:black;font:20px sans-serif}</style><h1>Mouse glass fixture</h1>" +
                        """<script>
                        let sequence=0;
                        function reportViewport(){
                          const root=document.documentElement;
                          const value={sequence:++sequence,innerWidth:innerWidth,innerHeight:innerHeight,
                            clientWidth:root.clientWidth,clientHeight:root.clientHeight,bodyHeight:document.body.getBoundingClientRect().height,
                            scrollHeight:root.scrollHeight,visualHeight:visualViewport?visualViewport.height:innerHeight,
                            devicePixelRatio:devicePixelRatio,scrollY:scrollY};
                          fetch('/viewport?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});
                        }
                        function afterLayout(){requestAnimationFrame(()=>requestAnimationFrame(reportViewport));setTimeout(reportViewport,400);}
                        addEventListener('load',afterLayout);addEventListener('resize',afterLayout);
                        if(visualViewport)visualViewport.addEventListener('resize',afterLayout);
                        afterLayout();
                        </script>""".trimIndent()
                    val image = path == "/favicon.ico"
                    val data = if (image) {
                        val bitmap = android.graphics.Bitmap.createBitmap(16, 16, android.graphics.Bitmap.Config.ARGB_8888)
                        bitmap.eraseColor(0xFF1BB068.toInt())
                        java.io.ByteArrayOutputStream().use { output -> bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, output); bitmap.recycle(); output.toByteArray() }
                    } else page.toByteArray(Charsets.UTF_8)
                    val mime = if (image) "image/png" else "text/html; charset=utf-8"
                    connection.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nContent-Length: ${data.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(data); flush() }
                } } catch (_: java.io.IOException) {
                    // Gecko can open a speculative socket without sending a request,
                    // or close one while navigating. Dispose only that connection;
                    // the real document, favicon and pixel assertions still must pass.
                } }
            } catch (_: java.io.IOException) { break } }
        }
        fun close() { socket.close(); workers.shutdownNow() }
    }
}
