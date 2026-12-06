package black.mouse.home

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.util.Xml
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.graphics.ColorUtils
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.SearchCondition
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.graphics.toArgb
import black.mouse.home.model.HomeUrls
import black.mouse.home.ui.HomeGlassMaterialReady
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.ByteArrayOutputStream
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/** The owner's center layout, exercised through real Compose/Gecko/Android controls. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class HomeLayoutNativeTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private var originalProfile: String? = null
    private var originalTheme = "system"
    private var originalLanguage = "en"
    private var originalWindows = emptyList<String>()
    private var setupMethod = "unknown"
    private var setupFailed = false
    private val headerFigmaExportSha256 = "a7af805b8359851624eed941281a9d68e4b1ec8dfbc45aea552d1768d7c0a5ad"
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    @get:Rule val failures = object : TestWatcher() {
        override fun starting(description: Description) {
            setupMethod = description.methodName
            setupFailed = false
        }
        override fun failed(error: Throwable, description: Description) {
            // Setup already captured its guarded pre-cleanup state. A later
            // screenshot would expose the restored original profile instead.
            if (setupFailed) return
            runCatching { capture("home57-failed-${description.methodName}") }
        }
    }
    private fun <T> onMain(action: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(action) }
        return requireNotNull(result).getOrThrow()
    }
    private fun resumed(): MainActivity? = onMain {
        ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()?.takeUnless { it.isFinishing || it.isDestroyed }
    }
    private fun current(): MainActivity = requireNotNull(resumed()) { "A real resumed Home Activity is required" }
        .also { activity = it }
    private fun launchHome() {
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        ready()
    }
    private fun finishHomeForConfiguration() {
        val live = onMain {
            listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)
                .flatMap { ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(it).toList() }
                .filterIsInstance<MainActivity>().distinct().filterNot { it.isDestroyed }
                .also { homes -> homes.forEach { it.home.persist(); it.finish() } }
        }
        instrumentation.waitForIdleSync()
        eventually("The previous Home Activity must finish before changing display configuration") {
            onMain { live.all { it.isDestroyed } } && resumed() == null
        }
    }
    private fun settleCompose() {
        // Configuration cleanup intentionally has no resumed Home/root.
        if (resumed() != null) compose.waitForIdle()
    }
    private fun eventually(message: String, timeout: Long = 30000, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + timeout
        var passed = false
        while (SystemClock.elapsedRealtime() < deadline) {
            settleCompose()
            if (SystemClock.elapsedRealtime() >= deadline) break
            passed = condition() && SystemClock.elapsedRealtime() < deadline
            if (passed) break
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        assertTrue(message, passed)
    }
    private fun await(condition: SearchCondition<Boolean>, timeout: Long) =
        HomeNativeNavigation.await(device, condition, timeout, settle = ::settleCompose)
    private fun node(tag: String, timeout: Long = 15000) = HomeNativeNavigation.action(device, tag, timeout, settle = ::settleCompose)
    private fun click(tag: String) { node(tag).click(); settleCompose(); device.waitForIdle(1000) }
    private fun capture(name: String) {
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }

    private data class OwnerFrameState(val width: Int, val height: Int, val uiMode: Int, val densityDpi: Int,
        val title: Rect, val grid: Rect, val status: Rect, val navigation: Rect, val ink: Int,
        val statusDarkIcons: Boolean, val navigationDarkIcons: Boolean, val readyGlassMaterials: Int)

    /** Source7's two named themes were the same light PNG. State/recomposition
     * alone cannot prove a new displayed frame or SystemUI's asynchronous tint.
     */
    private fun captureOwnerTheme(name: String, theme: String, pages: List<String>): JSONObject {
        val owner = current()
        val profile = onMain { owner.home.profileKey }
        val room = onMain { owner.home.activeRoomId }
        val retained = windows()
        val dark = theme == "dark"
        check(theme == "light" || dark)
        // Exact selected HeaderAction ink and dusk backdrop constants in
        // HomeOverview.kt/MouseHomeTheme, not fitted from a failed screenshot.
        val expectedInk = if (dark) 0xFFF0F0F4.toInt() else 0xFF525151.toInt()
        val expectedTop = if (dark) 0xFF25272C.toInt() else android.graphics.Color.WHITE
        val expectedBottom = if (dark) 0xFF282632.toInt() else 0xFFBFC9D9.toInt()
        val deadline = SystemClock.elapsedRealtime() + 15000
        val attempts = JSONArray()
        val proof = JSONObject().put("theme", theme).put("screenshot", "$name.png").put("hierarchy", "$name.xml")
            .put("headerFigmaRevision", "Mouse3(1).fig").put("headerFigmaExportSha256", headerFigmaExportSha256)
            .put("expectedTextArgb", expectedInk).put("expectedTopArgb", expectedTop).put("expectedBottomArgb", expectedBottom)
            .put("backgroundTolerance", 16).put("titleInkTolerance", 18).put("expectedReadyGlassMaterials", 6).put("attempts", attempts)
        var previous: OwnerFrameState? = null
        var consecutive = 0
        fun owns() = !owner.isFinishing && !owner.isDestroyed &&
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull() === owner &&
            owner.home.profileKey == profile && owner.home.activeRoomId == room && !owner.home.privateMode &&
            owner.home.background == "dusk" && owner.home.theme == theme &&
            owner.home.visibleWindows.filter { it.url != HomeUrls.START }.map { it.id }.toSet() == pages.toSet() &&
            owner.home.windows.filterNot { it.privateMode }.map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() == retained &&
            owner.accountReady && !owner.startupLocked && owner.controller.ready && owner.controller.overviewVisible &&
            owner.hasWindowFocus() && owner.window.decorView.isAttachedToWindow && owner.window.decorView.isShown &&
            owner.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        fun observe(): OwnerFrameState? {
            if (!onMain { owns() }) return null
            // The capsule and five room materials must use this background and
            // geometry before the existing committed-frame/pixel checks run.
            val readyGlassMaterials = compose.onAllNodes(
                SemanticsMatcher.expectValue(HomeGlassMaterialReady, true), useUnmergedTree = true)
                .fetchSemanticsNodes().size
            proof.put("lastObservedReadyGlassMaterials", readyGlassMaterials)
            if (readyGlassMaterials != 6) return null
            val text = compose.onNodeWithTag("home_burrow_label", useUnmergedTree = true).assertTextEquals("Дом")
            val layouts = mutableListOf<TextLayoutResult>()
            text.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { action -> assertTrue(action(layouts)) }
            if (layouts.size != 1) return null
            val color = layouts.single().layoutInput.style.color
            if (color == androidx.compose.ui.graphics.Color.Unspecified || color.alpha != 1f || color.toArgb() != expectedInk) return null
            fun rect(value: androidx.compose.ui.geometry.Rect) = Rect(floor(value.left).toInt(), floor(value.top).toInt(),
                ceil(value.right).toInt(), ceil(value.bottom).toInt())
            val title = rect(text.fetchSemanticsNode().boundsInRoot)
            val grid = rect(compose.onNodeWithTag("home_grid", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot)
            return onMain {
                if (!owns()) return@onMain null
                val view = owner.window.decorView
                val content = owner.findViewById<android.view.View>(android.R.id.content)
                val offset = IntArray(2).also(content::getLocationOnScreen)
                val insets = ViewCompat.getRootWindowInsets(view) ?: return@onMain null
                val top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
                val bottom = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
                val bars = WindowCompat.getInsetsController(owner.window, view)
                if (view.isLayoutRequested || content.isLayoutRequested || offset[0] != 0 || offset[1] != 0 ||
                    content.width != view.width || content.height != view.height || top <= 0 || bottom <= 0 ||
                    insets.isVisible(WindowInsetsCompat.Type.ime()) || insets.getInsets(WindowInsetsCompat.Type.ime()).bottom != 0 ||
                    bars.isAppearanceLightStatusBars != !dark || bars.isAppearanceLightNavigationBars != !dark) return@onMain null
                val screen = Rect(0, 0, view.width, view.height)
                if (title.isEmpty || grid.isEmpty || !screen.contains(title) || !screen.contains(grid)) return@onMain null
                OwnerFrameState(view.width, view.height, owner.resources.configuration.uiMode, owner.resources.configuration.densityDpi,
                    title, grid, Rect(0, 0, view.width, top), Rect(0, view.height - bottom, view.width, view.height),
                    color.toArgb(), bars.isAppearanceLightStatusBars, bars.isAppearanceLightNavigationBars, readyGlassMaterials)
            }
        }
        fun committed(): Boolean {
            val latch = CountDownLatch(1)
            val callback = Runnable { latch.countDown() }
            val observer = onMain {
                if (!owns()) return@onMain null
                val view = owner.window.decorView
                check(Build.VERSION.SDK_INT >= 29 && view.isHardwareAccelerated)
                view.viewTreeObserver.also { it.registerFrameCommitCallback(callback); view.postInvalidateOnAnimation() }
            } ?: return false
            try {
                return latch.await((deadline - SystemClock.elapsedRealtime()).coerceIn(0, 5000), TimeUnit.MILLISECONDS)
            } finally { onMain { if (observer.isAlive) observer.unregisterFrameCommitCallback(callback) } }
        }
        fun distance(first: Int, second: Int) = maxOf(
            abs(android.graphics.Color.red(first) - android.graphics.Color.red(second)),
            abs(android.graphics.Color.green(first) - android.graphics.Color.green(second)),
            abs(android.graphics.Color.blue(first) - android.graphics.Color.blue(second)))
        fun pixels(bitmap: Bitmap, hierarchy: File, state: OwnerFrameState): JSONObject {
            check(bitmap.width == state.width && bitmap.height == state.height)
            var matches = true
            fun backdrop(area: Rect, expected: Int): JSONArray {
                val samples = JSONArray()
                for (index in 0 until 8) {
                    val x = bitmap.width - 4
                    val y = area.top + area.height() * (index * 2 + 1) / 16
                    val argb = bitmap.getPixel(x, y)
                    matches = matches && (argb ushr 24) == 255 && distance(argb, expected) <= 16
                    samples.put(JSONObject().put("x", x).put("y", y).put("argb", argb))
                }
                return samples
            }
            val top = backdrop(state.status, expectedTop)
            val bottom = backdrop(state.navigation, expectedBottom)
            var titleInk = 0
            for (y in state.title.top until state.title.bottom) for (x in state.title.left until state.title.right)
                if (distance(bitmap.getPixel(x, y), state.ink) <= 18) titleInk++
            matches = matches && titleInk >= 8
            val resources = linkedMapOf("clock" to "com.android.systemui:id/clock", "status-icons" to "com.android.systemui:id/system_icons",
                "back" to "com.android.launcher3:id/back", "home" to "com.android.launcher3:id/home", "recents" to "com.android.launcher3:id/recent_apps")
            val observed = mutableMapOf<String, MutableList<Rect>>()
            val parser = Xml.newPullParser()
            hierarchy.reader().use { input ->
                parser.setInput(input)
                while (parser.eventType != XmlPullParser.END_DOCUMENT) {
                    if (parser.eventType == XmlPullParser.START_TAG && parser.name == "node") {
                        val id = parser.getAttributeValue(null, "resource-id")
                        if (id in resources.values && parser.getAttributeValue(null, "visible-to-user") == "true") {
                            val match = requireNotNull(Regex("\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]")
                                .matchEntire(parser.getAttributeValue(null, "bounds")))
                            val values = match.groupValues.drop(1).map(String::toInt)
                            observed.getOrPut(id) { mutableListOf() }.add(Rect(values[0], values[1], values[2], values[3]))
                        }
                    }
                    parser.next()
                }
            }
            val glyphs = JSONArray()
            for ((role, resource) in resources) {
                val rect = observed[resource]?.singleOrNull()
                val bar = if (role in setOf("clock", "status-icons")) state.status else state.navigation
                var ink = 0
                val bounded = rect != null && !rect.isEmpty && bar.contains(rect)
                if (bounded && rect != null) for (y in rect.top until rect.bottom) for (x in rect.left until rect.right) {
                    val color = bitmap.getPixel(x, y)
                    if ((color ushr 24) == 255 && (if (dark) ColorUtils.calculateLuminance(color) > .6
                        else ColorUtils.calculateLuminance(color) < .16)) ink++
                }
                matches = matches && bounded && ink >= 8
                glyphs.put(JSONObject().put("role", role).put("resourceId", resource)
                    .put("bounds", rect?.let(::bounds) ?: JSONObject.NULL).put("inkPixels", ink))
            }
            return JSONObject().put("matches", matches).put("titleBounds", bounds(state.title)).put("titleArgb", state.ink)
                .put("titleInkPixels", titleInk).put("gridBounds", bounds(state.grid)).put("width", state.width).put("height", state.height)
                .put("uiMode", state.uiMode).put("densityDpi", state.densityDpi)
                .put("readyGlassMaterials", state.readyGlassMaterials)
                .put("statusBounds", bounds(state.status)).put("navigationBounds", bounds(state.navigation))
                .put("statusDarkIcons", state.statusDarkIcons).put("navigationDarkIcons", state.navigationDarkIcons)
                .put("topSamples", top).put("bottomSamples", bottom).put("glyphs", glyphs)
        }
        while (SystemClock.elapsedRealtime() < deadline && attempts.length() < 16) {
            compose.waitForIdle()
            if (SystemClock.elapsedRealtime() >= deadline) break
            val before = observe()
            if (before == null || SystemClock.elapsedRealtime() >= deadline || !committed()) {
                previous = null; consecutive = 0
                val remaining = deadline - SystemClock.elapsedRealtime()
                if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
                continue
            }
            if (SystemClock.elapsedRealtime() >= deadline || !onMain { owns() }) break
            check(Build.VERSION.SDK_INT >= 34)
            instrumentation.uiAutomation.clearCache()
            val hierarchy = File.createTempFile("owner-theme-", ".xml", context.cacheDir)
            var bitmap: Bitmap? = null
            try {
                device.dumpWindowHierarchy(hierarchy)
                if (SystemClock.elapsedRealtime() >= deadline || !onMain { owns() }) break
                val frame = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
                bitmap = frame
                val after = observe()
                assertTrue("Only the same current public owner fixture may retain a screenshot", onMain { owns() })
                val measured = pixels(frame, hierarchy, before)
                val aligned = after == before && measured.getBoolean("matches")
                consecutive = if (aligned) { if (previous == before) consecutive + 1 else 1 } else 0
                previous = if (aligned) before else null
                measured.put("stateStable", after == before).put("consecutiveMatchingFrames", consecutive)
                    .put("finishedElapsedMs", SystemClock.elapsedRealtime())
                attempts.put(measured)
                if (consecutive >= 2 && SystemClock.elapsedRealtime() < deadline) {
                    assertTrue(onMain { owns() })
                    File(evidence, "$name.png").outputStream().use { output ->
                        assertTrue(frame.compress(Bitmap.CompressFormat.PNG, 100, output))
                    }
                    hierarchy.copyTo(File(evidence, "$name.xml"), overwrite = true)
                    assertTrue("The exact matched frame must remain owned and finish within the same deadline",
                        onMain { owns() } && SystemClock.elapsedRealtime() < deadline)
                    return proof.put("passed", true).put("frameCommitted", true).put("matchingFrames", consecutive)
                        .put("readyGlassMaterials", before.readyGlassMaterials).put("currentGlassMaterialsReady", true)
                }
            } finally { bitmap?.recycle(); hierarchy.delete() }
        }
        File(evidence, "$name-theme-failed.json").writeText(proof.put("passed", false).toString(2))
        error("Two committed owner-theme frames and both real system-bar glyph palettes must agree within15seconds")
    }
    private fun awaitCommittedFrame() {
        val committed = CountDownLatch(1)
        val callback = Runnable { committed.countDown() }
        val observer = onMain {
            val decor = activity.window.decorView
            check(android.os.Build.VERSION.SDK_INT >= 29 && decor.isAttachedToWindow && decor.isHardwareAccelerated)
            decor.viewTreeObserver.also {
                it.registerFrameCommitCallback(callback)
                decor.postInvalidateOnAnimation()
            }
        }
        val rendered = committed.await(5, TimeUnit.SECONDS)
        if (!rendered) onMain { if (observer.isAlive) observer.unregisterFrameCommitCallback(callback) }
        assertTrue("The actual foreground frame must commit before its device screenshot", rendered)
    }
    private fun assertFreshPrivateOverview(ordinaryWindowId: String) {
        instrumentation.waitForIdleSync()
        awaitCommittedFrame()
        val rows = mutableListOf<JSONObject>()
        val errors = JSONArray()
        val started = SystemClock.elapsedRealtime()
        val observation = JSONObject().put("schema", "mouse-home58-private-boundary/v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("frameCommitted", true)
            .put("cacheCleared", false).put("ordinaryWindowId", ordinaryWindowId).put("startedElapsedMs", started)
        var visited = 0
        fun inspect(node: AccessibilityNodeInfo, depth: Int) {
            try {
                // Read this one committed boundary. An incomplete tree is a
                // failure, never an excuse to retry until a normal tile goes away.
                check(++visited <= 512 && depth <= 64 && SystemClock.elapsedRealtime() - started <= 10000) {
                    "native-tree-limit"
                }
                if (!node.refresh()) { errors.put("native-node-refresh-failed"); return }
                val nativeBounds = Rect().also(node::getBoundsInScreen)
                val row = JSONObject().put("package", node.packageName?.toString() ?: "")
                    .put("tag", node.viewIdResourceName ?: "").put("class", node.className?.toString() ?: "")
                    .put("text", node.text?.toString() ?: "").put("description", node.contentDescription?.toString() ?: "")
                    .put("visible", node.isVisibleToUser).put("enabled", node.isEnabled)
                    .put("bounds", bounds(nativeBounds))
                rows.add(row)
                if (depth == 0) {
                    val window = node.window
                    try {
                        observation.put("root", row).put("windowType", window?.type ?: JSONObject.NULL)
                            .put("windowActive", window?.isActive == true)
                    } finally { window?.recycle() }
                }
                repeat(node.childCount) { index ->
                    val child = node.getChild(index)
                    if (child == null) errors.put("native-child-missing") else inspect(child, depth + 1)
                }
            } finally { node.recycle() }
        }
        try {
            val root = instrumentation.uiAutomation.rootInActiveWindow
            if (root == null) errors.put("active-root-missing") else inspect(root, 0)
        } catch (error: Exception) {
            errors.put(error.javaClass.simpleName + ":" + error.message)
        }
        observation.put("nodes", JSONArray(rows)).put("errors", errors)
            .put("finishedElapsedMs", SystemClock.elapsedRealtime())
        File(evidence, "home58-private-boundary.json").writeText(observation.toString(2))
        assertEquals("The committed private boundary requires a complete refreshed native tree: $errors", 0, errors.length())
        val root = observation.getJSONObject("root")
        assertEquals(context.packageName, root.getString("package"))
        assertTrue("The private overview must own the visible active application window",
            root.getBoolean("visible") && observation.getBoolean("windowActive") &&
                observation.getInt("windowType") == AccessibilityWindowInfo.TYPE_APPLICATION)
        val appRows = rows.filter { it.getString("package") == context.packageName }
        val caption = onMain { activity.home.text("Окна инкогнито", "Incognito windows") }
        assertTrue("The committed native UI must show the private workspace caption",
            appRows.any { it.getBoolean("visible") && it.getString("text") == caption })
        assertTrue("The committed private overview must expose its actual grid",
            appRows.any { it.getBoolean("visible") && it.getString("tag") == "home_grid" })
        assertFalse("A normal page tile must not exist in the refreshed private subtree",
            appRows.any { it.getString("tag") == "home_grid_window_$ordinaryWindowId" })
    }
    private fun assertNoOrdinaryTileLookup(ordinaryWindowId: String) {
        val tag = "home_grid_window_$ordinaryWindowId"
        // Preserve the original hasObject result. UiObject2.create can turn a
        // wrapper construction failure into null, so findObject is diagnostic only.
        val found = device.hasObject(By.res(tag))
        val observation = JSONObject().put("schema", "mouse-home58-private-lookup/v1")
            .put("fixture", true).put("assertionQueryCount", 1).put("diagnosticQueryCount", 0).put("cacheCleared", false)
            .put("initialHasObject", found).put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
            .put("nodeLimit", 3).put("diagnosticAffectsAssertion", false).put("refreshAffectsAssertion", false)
        val matched = if (found) {
            observation.put("diagnosticQueryCount", 1)
            runCatching { device.findObject(By.res(tag)) }
                .onFailure { observation.put("diagnosticQueryError", it.javaClass.simpleName) }.getOrNull()
        } else null
        fun describe(node: AccessibilityNodeInfo): JSONObject {
            val nativeBounds = Rect().also(node::getBoundsInScreen)
            val row = JSONObject().put("nodeHash", node.hashCode()).put("windowId", node.windowId)
                .put("packageMatchesApp", node.packageName?.toString() == context.packageName)
                .put("ordinaryTagMatches", node.viewIdResourceName == tag)
                .put("gridTagMatches", node.viewIdResourceName == "home_grid")
                .put("className", node.className?.toString()?.takeIf { it.matches(Regex("[A-Za-z_][A-Za-z0-9_.$]{0,159}")) } ?: JSONObject.NULL)
                .put("visible", node.isVisibleToUser).put("enabled", node.isEnabled)
                .put("bounds", bounds(nativeBounds))
            val window = node.window
            try {
                row.put("windowPresent", window != null).put("windowActive", window?.isActive ?: JSONObject.NULL)
                    .put("windowFocused", window?.isFocused ?: JSONObject.NULL).put("windowType", window?.type ?: JSONObject.NULL)
            } finally { window?.recycle() }
            return row
        }
        if (found) {
            observation.put("diagnosticWrapperPresent", matched != null)
            // Read only the pinned test library's cached node. Public UiObject2
            // accessors refresh it first. This second query can differ from the
            // assertion's original sample and must never replace its result.
            if (matched != null) runCatching {
                val field = UiObject2::class.java.getDeclaredField("mCachedNode").apply { isAccessible = true }
                val cached = requireNotNull(field.get(matched) as? AccessibilityNodeInfo)
                val copy = AccessibilityNodeInfo.obtain(cached)
                try {
                    observation.put("matchedCached", describe(copy))
                    val refreshed = copy.refresh()
                    observation.put("matchedRefreshSucceeded", refreshed)
                    if (refreshed) observation.put("matchedAfterRefresh", describe(copy))
                } finally { copy.recycle() }
            }.onFailure { observation.put("matchedReadError", it.javaClass.simpleName) }
            runCatching {
                val root = instrumentation.uiAutomation.rootInActiveWindow
                observation.put("activeRootPresent", root != null)
                if (root != null) try {
                    observation.put("activeRootRefreshSucceeded", root.refresh()).put("activeRoot", describe(root))
                } finally { root.recycle() }
            }.onFailure { observation.put("rootReadError", it.javaClass.simpleName) }
        }
        runCatching { File(evidence, "home58-private-lookup.json").writeText(observation.toString(2)) }
        try { assertFalse("A normal page tile must not leak into the private grid", found) }
        finally { matched?.recycle() }
    }
    private fun assertGridTargetsInsideViewport() {
        val grid = node("home_grid")
        val scroll = grid.findObject(By.scrollable(true)) ?: grid.takeIf { it.isScrollable }
            ?: error("The actual grid scroll viewport must be available")
        val viewport = scroll.visibleBounds
        val seen = mutableSetOf<String>()
        fun inspect(native: AccessibilityNodeInfo) {
            try {
                val tag = native.viewIdResourceName?.substringAfterLast('/').orEmpty()
                if (native.packageName?.toString() == context.packageName && native.isVisibleToUser &&
                    tag.startsWith("home_grid_empty_")) {
                    val bounds = Rect().also(native::getBoundsInScreen)
                    assertTrue("$tag must remain an enabled native action", native.isEnabled && native.isClickable)
                    // UiObject2.visibleBounds clips to scroll ancestors itself. Read the
                    // platform node directly so an overflowing touch target cannot hide.
                    assertTrue("$tag raw touch bounds must stay inside the scroll viewport",
                        bounds.width() > 0 && bounds.height() > 0 && viewport.contains(bounds))
                    seen.add(tag)
                }
                repeat(native.childCount) { index -> native.getChild(index)?.let(::inspect) }
            } finally { native.recycle() }
        }
        inspect(requireNotNull(instrumentation.uiAutomation.rootInActiveWindow))
        assertTrue("The viewport check must include the actual last visible action", "home_grid_empty_11" in seen)
    }
    private fun accessibilityDiagnostics(record: JSONObject): JSONObject {
        val manager = context.getSystemService(AccessibilityManager::class.java)
        return record.put("accessibilityEnabled", manager?.isEnabled ?: JSONObject.NULL)
            .put("enabledAccessibilityServiceCount", manager?.getEnabledAccessibilityServiceList(
                AccessibilityServiceInfo.FEEDBACK_ALL_MASK)?.size ?: JSONObject.NULL)
            .put("touchExplorationEnabled", manager?.isTouchExplorationEnabled ?: JSONObject.NULL)
    }
    private fun captureFailure(name: String, failure: Throwable) {
        // Capture before fixture cleanup changes the selected profile or Android configuration.
        if (name == "home57-narrow-primary-failure") runCatching {
            HomeKeyboardDiagnostics.capture(instrumentation, evidence, "narrow-keyboard")
        }
        runCatching {
            val record = onMain {
                val live = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()
                accessibilityDiagnostics(JSONObject()).put("fixture", true).put("beforeCleanup", true)
                    .put("failure", failure.javaClass.name).put("message", failure.message)
                    .put("resumedHome", live != null)
                    .put("trackedActivityDestroyed", if (::activity.isInitialized) activity.isDestroyed else JSONObject.NULL)
                    .put("preferenceProfile", context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
                    .also { result -> live?.let { a ->
                        val c = a.resources.configuration
                        fun window(w: black.mouse.home.model.HomeWindow) = JSONObject().put("id", w.id).put("room", w.roomId)
                            .put("private", w.privateMode).put("url", w.url)
                        result.put("profile", a.home.profileKey).put("activeRoom", a.home.activeRoomId)
                            .put("activeWindow", a.home.activeWindowId).put("privateMode", a.home.privateMode)
                            .put("overviewVisible", a.controller.overviewVisible).put("accountReady", a.accountReady)
                            .put("startupLocked", a.startupLocked).put("accountPhase", a.account.state.value.phase)
                            .put("windows", JSONArray(a.home.windows.map(::window)))
                            .put("visibleWindows", JSONArray(a.home.visibleWindows.map(::window)))
                            .put("rooms", JSONArray(a.home.rooms.map { JSONObject().put("id", it.id).put("name", it.name) }))
                            .put("screenWidthDp", c.screenWidthDp).put("screenHeightDp", c.screenHeightDp)
                            .put("densityDpi", c.densityDpi).put("fontScale", c.fontScale)
                    } }
            }
            record.put("wmSize", device.executeShellCommand("wm size"))
                .put("wmDensity", device.executeShellCommand("wm density"))
                .put("fontScaleSetting", device.executeShellCommand("settings get system font_scale").trim())
            File(evidence, "$name.json").writeText(record.toString())
        }
        runCatching { capture(name) }
    }
    private fun bounds(value: Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun windows() = onMain { activity.home.windows.filterNot { it.privateMode }
        .map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() }
    private fun ready() {
        HomeNativeNavigation.completeWelcomeIfShown(device, settle = ::settleCompose)
        eventually("The actual unlocked Home must be ready") {
            runCatching { val a = current(); onMain { a.accountReady && !a.startupLocked && a.controller.ready } }.getOrDefault(false)
        }
    }

    /** Scalar-only setup observations: never record an earlier profile's identity,
     * window URLs, titles, account details or accessibility text.
     */
    private fun guestSetupObservation(profile: String?, phase: String, started: Long): JSONObject {
        val row = onMain {
            val live = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
            val valid = live != null && !live.isFinishing && !live.isDestroyed
            val profileMatches = profile != null && valid && live?.home?.profileKey == profile
            val preferenceMatches = profile != null &&
                context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null) == profile
            val publicStartOnly = valid && live?.home?.let { home ->
                !home.privateMode && home.windows.all { !it.privateMode && it.url == HomeUrls.START }
            } == true
            JSONObject().put("phase", phase).put("elapsedMs", SystemClock.elapsedRealtime() - started)
                .put("resumedHome", valid).put("profileMatches", profileMatches).put("preferenceMatches", preferenceMatches)
                .put("controllerReady", valid && live?.controller?.ready == true)
                .put("overviewVisible", valid && live?.controller?.overviewVisible == true)
                .put("accountReady", valid && live?.accountReady == true).put("startupLocked", live?.startupLocked ?: true)
                .put("publicStartOnly", publicStartOnly).put("windowCount", live?.home?.windows?.size ?: 0)
                .put("activeWindowPresent", valid && live?.home?.let { home -> home.windows.any { it.id == home.activeWindowId } } == true)
                .put("trackedActivityMatches", ::activity.isInitialized && activity === live)
                .put("decorShown", valid && live?.window?.decorView?.isShown == true)
                .put("decorAttached", valid && live?.window?.decorView?.isAttachedToWindow == true)
                .put("mainWindowFocused", valid && live?.window?.decorView?.hasWindowFocus() == true)
                .put("secureWindow", live == null || live.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
        }
        val cacheCleared = Build.VERSION.SDK_INT < 34 || instrumentation.uiAutomation.clearCache()
        row.put("cacheClearRequired", Build.VERSION.SDK_INT >= 34).put("cacheCleared", cacheCleared)
        val root = instrumentation.uiAutomation.rootInActiveWindow
        try {
            val refreshed = root?.refresh() == true
            row.put("nativeRootRefreshed", refreshed).put("nativeRootOwned", refreshed && root?.packageName?.toString() == context.packageName)
                .put("nativeRootVisible", refreshed && root?.isVisibleToUser == true)
            val window = if (refreshed) root?.window else null
            try {
                row.put("nativeWindowActive", window?.isActive == true).put("nativeWindowFocused", window?.isFocused == true)
                    .put("nativeApplicationWindow", window?.type == AccessibilityWindowInfo.TYPE_APPLICATION)
            } finally { window?.recycle() }
        } finally { root?.recycle() }
        val grid = device.findObject(By.pkg(context.packageName).res("home_grid"))
        try {
            val rect = grid?.visibleBounds
            row.put("gridPresent", grid != null).put("gridVisible", rect != null && rect.width() > 0 && rect.height() > 0)
                .put("gridBounds", rect?.let(::bounds) ?: JSONObject.NULL)
        } finally { grid?.recycle() }
        row.put("avatarPickerPresent", device.hasObject(By.pkg(context.packageName).res("avatar_picker")))
        val owned = listOf("profileMatches", "preferenceMatches", "publicStartOnly", "accountReady", "decorShown", "decorAttached",
            "cacheCleared", "nativeRootRefreshed", "nativeRootOwned", "nativeRootVisible", "nativeWindowActive", "nativeApplicationWindow")
            .all { row.optBoolean(it) } && !row.getBoolean("secureWindow") && !row.getBoolean("startupLocked")
        return row.put("captureAllowed", owned).put("ready", owned && !row.getBoolean("startupLocked") &&
            listOf("controllerReady", "overviewVisible", "accountReady", "activeWindowPresent", "mainWindowFocused",
                "nativeWindowFocused", "gridVisible").all { row.optBoolean(it) } && !row.getBoolean("avatarPickerPresent"))
    }

    private fun captureGuestSetupFailure(profile: String?, failure: Throwable, phase: String, started: Long,
                                         readinessStarted: Long?, trace: List<JSONObject>, attempts: Int) {
        val name = "home62-layout-setup-failed-${setupMethod.replace(Regex("[^A-Za-z0-9_-]"), "_")}-${UUID.randomUUID()}"
        val record = JSONObject().put("schema", "mouse-home62-layout-setup-failure/v1").put("fixture", true)
            .put("beforeCleanup", true).put("physicalPhoneVerified", false).put("test", setupMethod)
            .put("phase", phase).put("failure", failure.javaClass.name)
            .put("stack", JSONArray(failure.stackTrace.take(12).map { it.toString() }))
            .put("setupElapsedMs", SystemClock.elapsedRealtime() - started).put("readinessBudgetMs", 15000)
            .put("readinessElapsedMs", readinessStarted?.let { SystemClock.elapsedRealtime() - it } ?: JSONObject.NULL)
            .put("attemptCount", attempts).put("retainedAttemptLimit", 80).put("attemptsDropped", attempts - trace.size)
            .put("attempts", JSONArray(trace))
            .put("capturePrefix", name).put("rawCaptureSaved", false)
        try {
            val before = guestSetupObservation(profile, "failure-before-capture", started)
            record.put("beforeCapture", before)
            if (before.getBoolean("captureAllowed")) {
                record.put("message", failure.message?.take(2000)).put("captureStartedElapsedMs", SystemClock.elapsedRealtime())
                val bitmap = instrumentation.uiAutomation.takeScreenshot()
                try {
                    val xml = ByteArrayOutputStream()
                    device.dumpWindowHierarchy(xml)
                    val after = guestSetupObservation(profile, "failure-after-capture", started)
                    record.put("afterCapture", after).put("captureFinishedElapsedMs", SystemClock.elapsedRealtime())
                    // Keep the single failure pair only while the newly-created
                    // empty public guest still owns the visible application window.
                    if (bitmap != null && xml.size() <= 2 * 1024 * 1024 && after.getBoolean("captureAllowed")) {
                        File(evidence, "$name.png").outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
                        File(evidence, "$name.xml").writeBytes(xml.toByteArray())
                        record.put("rawCaptureSaved", true)
                    } else record.put("captureSuppressed", "missing-bitmap-size-limit-or-ownership-changed")
                } finally { bitmap?.recycle() }
            } else record.put("captureSuppressed", "new-empty-public-guest-does-not-own-visible-application-window")
        } catch (captureError: Throwable) {
            record.put("captureError", captureError.javaClass.name)
        } finally {
            // A distinct filename preserves every earlier setup/body failure.
            File(evidence, "$name.json").writeText(record.toString(2))
        }
    }

    @Before fun isolatedGuestWorkspace() {
        val started = SystemClock.elapsedRealtime()
        val configurator = Configurator.getInstance()
        val previousIdleTimeout = configurator.waitForIdleTimeout
        var profile: String? = null
        var phase = "launch"
        var readinessStarted: Long? = null
        val trace = mutableListOf<JSONObject>()
        var attempts = 0
        try {
            launchHome()
            originalProfile = onMain { activity.home.profileKey }
            originalTheme = onMain { activity.home.theme }
            originalLanguage = onMain { activity.home.language }
            originalWindows = windows()
            // Create once, and restore the original profile with every window checked below.
            phase = "new-guest"
            profile = onMain { activity.home.newGuest() }
            onMain {
                activity.controller.switchProfile(requireNotNull(profile))
                activity.home.chooseTheme("dark")
                activity.home.chooseLanguage("en")
            }
            phase = "optional-avatar-skip"
            HomeNativeNavigation.skipAvatarChoiceIfShown(device, settle = ::settleCompose)
            phase = "guest-grid-readiness"
            val readinessStart = SystemClock.elapsedRealtime()
            readinessStarted = readinessStart
            val deadline = readinessStart + 15000
            // UiAutomator has an implicit idle wait before native actions. Use the
            // existing explicit 15s budget here; this is not a claimed source22 cause.
            configurator.setWaitForIdleTimeout(0)
            var ready = false
            while (SystemClock.elapsedRealtime() < deadline) {
                val iterationStarted = SystemClock.elapsedRealtime()
                settleCompose()
                val composeSettled = SystemClock.elapsedRealtime()
                val observed = if (composeSettled < deadline) guestSetupObservation(profile, phase, started)
                    else JSONObject().put("phase", "compose-settle-reached-deadline").put("ready", false)
                observed.put("iterationStartedElapsedMs", iterationStarted - started)
                    .put("composeSettledElapsedMs", composeSettled - started)
                attempts++
                if (trace.size == 80) trace.removeAt(1) // retain the first and latest samples
                trace.add(observed)
                ready = observed.getBoolean("ready") && SystemClock.elapsedRealtime() < deadline
                if (ready) { current(); break }
                val remaining = deadline - SystemClock.elapsedRealtime()
                if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
            }
            assertTrue("The new guest must own a ready, focused Home overview and visible grid within 15 seconds", ready)
        } catch (failure: Throwable) {
            setupFailed = true
            // TestWatcher.failed runs after @After. Preserve this state first,
            // without another profile switch, a new readiness budget or UI actions.
            configurator.setWaitForIdleTimeout(0)
            runCatching { captureGuestSetupFailure(profile, failure, phase, started, readinessStarted, trace, attempts) }
            throw failure
        } finally {
            configurator.setWaitForIdleTimeout(previousIdleTimeout)
        }
    }

    @After fun restoreExistingWorkspace() {
        val saved = originalProfile ?: return
        if (resumed() == null) launchHome() else ready()
        val live = current()
        onMain {
            check(!live.isFinishing && !live.isDestroyed)
            if (live.home.privateMode) live.controller.closePrivate()
            live.controller.switchProfile(saved)
            live.home.chooseTheme(originalTheme)
            live.home.chooseLanguage(originalLanguage)
            live.home.persist()
        }
        assertEquals("Fixture cleanup must restore the original profile in the live Activity", saved, onMain { live.home.profileKey })
        assertEquals("Fixture cleanup must restore the persisted profile selection", saved,
            context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
        assertEquals("Layout fixtures must preserve every pre-existing normal window", originalWindows, windows())
    }

    private fun headerV3Geometry(): JSONObject {
        val density = onMain { activity.resources.displayMetrics.density }
        val home = compose.onNodeWithTag("home_burrow_asset", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val strip = compose.onNodeWithTag("home_rooms_strip", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val captions = listOf("home_menu_label", "home_quick_flash_label", "home_quick_tv_label", "home_quick_theme_label")
            .map { tag -> tag to compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot }
        // Mouse3 lowers only the central Home and rooms by20 source units.
        // Its burrow base is270; the other four captions still end at246.
        // Allow2dp for the readable11sp adaptation and physical-pixel rounding.
        val expectedGap = strip.width * (24f / 1080f)
        val tolerance = 2f * density
        captions.forEach { (tag, rect) ->
            assertTrue("$tag must retain the common non-Home caption baseline",
                abs(rect.bottom - captions.first().second.bottom) <= density)
            assertTrue("Mouse3 Home must sit below $tag by the authored relative drop",
                abs((home.bottom - rect.bottom) - expectedGap) <= tolerance)
        }
        return JSONObject().put("headerFigmaRevision", "Mouse3(1).fig")
            .put("headerFigmaExportSha256", headerFigmaExportSha256).put("homeWidthPx", strip.width)
            .put("burrowBottomPx", home.bottom).put("expectedCaptionToBurrowBasePx", expectedGap)
            .put("tolerancePx", tolerance).put("nonHomeCaptions", JSONArray(captions.map { (tag, rect) ->
                JSONObject().put("tag", tag).put("bounds", JSONArray(listOf(rect.left,rect.top,rect.right,rect.bottom)))
            })).put("relativeHomeDropVerified", true)
    }

    private fun referenceControls(): JSONObject {
        val header = node("home_toolbar").visibleBounds
        val rooms = node("home_rooms_strip").visibleBounds
        val grid = node("home_grid").visibleBounds
        val address = node("home_address_bar").visibleBounds
        val density = onMain { activity.resources.displayMetrics.density }
        val controls = listOf("home_menu", "home_quick_flash", "home_burrow", "home_quick_tv", "home_quick_theme")
        val actions = controls.map { tag -> tag to node(tag).visibleBounds }
        actions.forEach { (tag, rect) ->
            assertTrue("$tag must lie inside the five-icon header", header.contains(rect))
            assertTrue("$tag must preserve a 48dp touch target", rect.width() >= 48f * density - 2 && rect.height() >= 48f * density - 2)
        }
        actions.zipWithNext().forEach { (left, right) -> assertTrue("Header controls must follow Mouse, Flash, Home, TV, Theme order", left.second.right <= right.second.left + 1) }
        assertTrue("Home must be centered in the header", abs(actions[2].second.centerX() - header.centerX()) <= density * 2)
        val roomSlots = (0..4).map { node("home_room_$it").visibleBounds }
        roomSlots.forEach { assertTrue("Every room slot must remain visible", rooms.contains(it) && it.width() > 0 && it.height() >= 48f * density - 2) }
        roomSlots.zipWithNext().forEach { (left, right) -> assertTrue("Room controls must not overlap", left.right <= right.left + 1) }
        val selectedRoom = onMain { activity.home.rooms.indexOfFirst { it.id == activity.home.activeRoomId } }
        assertTrue("The selected room must belong to the fixture", selectedRoom >= 0)
        val expectedCaption = onMain { activity.home.text("Комната ${selectedRoom + 1}", "Room ${selectedRoom + 1}") }
        val captionLayouts = mutableListOf<TextLayoutResult>()
        compose.onNodeWithTag("home_room_label_$selectedRoom", useUnmergedTree = true)
            .assertTextEquals(expectedCaption)
            .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { get -> assertTrue(get(captionLayouts)) }
        assertEquals("The actual selected room caption must expose its rendered layout", 1, captionLayouts.size)
        val captionLayout = captionLayouts.single()
        assertEquals("The complete room caption and number must be rendered", expectedCaption, captionLayout.layoutInput.text.text)
        assertEquals("The selected room caption must fit one line", 1, captionLayout.lineCount)
        assertFalse("The selected room caption must not clip or ellipsize, including at large text scale", captionLayout.hasVisualOverflow)
        assertTrue("The order must be header, rooms, grid, bottom search", header.bottom <= rooms.top && rooms.bottom <= grid.top && grid.bottom <= address.top)
        val glasses = node("home_private_toggle").visibleBounds
        assertTrue("Purple glasses must be in the bottom search row", address.contains(glasses))
        assertTrue("Incognito must preserve a 48dp touch target", glasses.width() >= 48f * density - 2 && glasses.height() >= 48f * density - 2)
        val search = node("home_address").visibleBounds
        assertTrue("The editable search must be to the right of the glasses", search.left >= glasses.right && address.contains(search))
        return onMain { accessibilityDiagnostics(JSONObject()) }
            .put("header", bounds(header)).put("rooms", bounds(rooms)).put("grid", bounds(grid))
            .put("address", bounds(address)).put("glasses", bounds(glasses)).put("density", density)
            .put("screenWidth", device.displayWidth).put("screenHeight", device.displayHeight)
            .put("headerControls", JSONArray(actions.map { (tag, rect) -> JSONObject().put("tag", tag).put("bounds", bounds(rect)) }))
            .put("roomSlots", JSONArray(roomSlots.map(::bounds)))
            .put("headerV3Geometry", headerV3Geometry())
            .put("selectedRoomCaption", expectedCaption).put("selectedRoomCaptionUnclipped", true)
            .put("topRoomGridBottomSearchOrder", true).put("minimumTouchTargetsVerified", true)
    }

    @Test fun test01ReferenceGridAndBothThemes() {
        val layout = referenceControls()
        val grid = node("home_grid").visibleBounds
        val slots = (0..11).map { node("home_grid_slot_$it").visibleBounds }
        slots.forEach { rect -> assertTrue("All twelve reference slots must fit the normal portrait viewport", grid.contains(rect) && rect.width() > 0 && rect.height() > rect.width()) }
        for (row in 0..3) for (column in 0..2) {
            val rect = slots[row * 3 + column]
            assertTrue("Each grid row must align its three tile tops", abs(rect.top - slots[row * 3].top) <= 2)
            assertTrue("Each grid column must align its tile left edges", abs(rect.left - slots[column].left) <= 2)
            if (column > 0) assertTrue("Grid columns must not overlap", slots[row * 3 + column - 1].right <= rect.left)
            if (row > 0) assertTrue("Grid rows must not overlap", slots[(row - 1) * 3 + column].bottom <= rect.top)
        }
        assertTrue("Add-window must occupy the first tile", slots.first().contains(node("home_grid_add").visibleBounds))
        assertEquals("Empty slots must not create stored windows", 1, onMain { activity.home.windows.size })
        capture("home57-reference-dark")
        click("home_quick_theme")
        eventually("The visible theme icon must select light mode") { onMain { activity.home.theme == "light" } }
        referenceControls()
        capture("home57-reference-light")
        click("home_menu")
        click("home_account")
        assertTrue("Mouse ID must remain accessible through its visible native menu", await(Until.hasObject(
            By.res(Regex("^(account_id|account_logout)$").toPattern())), 15000))
        device.pressBack()
        assertTrue(await(Until.hasObject(By.res("home_grid")), 15000))
        File(evidence, "home57-reference-layout.json").writeText(layout
            .put("schema", "mouse-home57-reference-layout/v1").put("fixture", true).put("actualNativeUi", true)
            .put("gridColumns", 3).put("gridRows", 4).put("visibleGridSlots", 12)
            .put("slots", JSONArray(slots.map(::bounds))).put("addWindowFirst", true)
            .put("emptySlotsDoNotCreateWindows", true).put("lightAndDarkVerified", true)
            .put("mouseIdVisibleMenuVerified", true).toString())
    }

    private fun address(url: String) {
        val deadline = SystemClock.elapsedRealtime() + 15000
        click("home_address")
        assertTrue("The real address tap must focus its editor before replacing text", await(
            Until.hasObject(By.pkg(context.packageName).res("home_address").focused(true)),
            (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0)))
        val field = node("home_address", (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0))
        val editable = if (field.className == "android.widget.EditText") field
            else requireNotNull(field.findObject(By.clazz("android.widget.EditText")))
        editable.text = url
        assertTrue(await(Until.hasObject(By.pkg(context.packageName).res("home_address").focused(true).text(url)),
            (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0)))
        click("home_reload")
    }

    @Test fun test02WindowsRoomsFormsAndPrivateBoundary() {
        val fixture = FormPage()
        try {
            val initialRoom = onMain { activity.home.activeRoomId }
            val initialWindows = windows()
            click("home_grid_add")
            eventually("The first tile must create one actual window") { onMain { activity.home.windows.size == initialWindows.size + 1 } }
            address(fixture.url)
            assertTrue("The actual Gecko document must render", await(Until.hasObject(By.text("Mouse retained form")), 25000))
            val marker = "kept-${UUID.randomUUID()}"
            val input = requireNotNull(device.wait(Until.findObject(By.clazz("android.widget.EditText").text("original")), 15000))
            input.click()
            input.text = marker
            eventually("Editing the live form must show the actual keyboard") {
                onMain { ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true }
            }
            device.pressBack()
            eventually("The form keyboard must dismiss before returning Home") {
                onMain { ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) != true }
            }
            val window = onMain { requireNotNull(activity.home.current) }
            val session = onMain { requireNotNull(activity.controller.activeSession) }
            val beforeHome = windows()
            click("home_burrow")
            assertTrue(await(Until.hasObject(By.res("home_grid")), 15000))
            assertEquals("Home overview must preserve all stored URLs and window identities", beforeHome, windows())
            assertSame("Home overview must preserve the real Gecko session", session, onMain { activity.controller.activeSession })
            eventually("Home overview must detach the ordinary browser view") {
                onMain { activity.controller.visibleBrowserView() == null }
            }
            click("home_grid_window_${window.id}")
            assertTrue("Reopening the tile must restore the live, unsent form", await(Until.hasObject(By.clazz("android.widget.EditText").text(marker)), 15000))
            assertSame("Opening a tile must reuse its existing Gecko session", session, onMain { activity.controller.activeSession })
            click("home_burrow")
            click("home_room_1")
            eventually("A missing room slot must create a room only after the visible tap") { onMain { activity.home.rooms.size == 2 && activity.home.activeRoomId != initialRoom } }
            val addedRoom = onMain { activity.home.activeRoomId }
            assertTrue("Switching rooms must preserve the previous room's windows", windows().containsAll(beforeHome))
            click("home_room_0")
            assertEquals(initialRoom, onMain { activity.home.activeRoomId })
            click("home_grid_window_${window.id}")
            assertTrue("Switching rooms must preserve the unsent form", await(Until.hasObject(By.clazz("android.widget.EditText").text(marker)), 15000))
            click("home_burrow")
            val ordinary = windows()
            click("home_private_toggle")
            eventually("Purple glasses must switch to a private workspace") { onMain { activity.home.privateMode } }
            assertEquals("Entering incognito must not mutate ordinary rooms or windows", ordinary, windows())
            assertFreshPrivateOverview(window.id)
            assertNoOrdinaryTileLookup(window.id)
            val privateId = onMain { requireNotNull(activity.home.current).id }
            click("home_private_toggle")
            eventually("Purple glasses must return to the ordinary workspace") { onMain { !activity.home.privateMode } }
            assertEquals(ordinary, windows())
            assertTrue("Switching mode retains the private session until the owner closes it", onMain { activity.home.windows.any { it.id == privateId && it.privateMode } })
            val persisted = File(context.filesDir, "home/${onMain { activity.home.profileKey }}.json").readText()
            assertFalse("The transient private window must never enter the persisted workspace", persisted.contains(privateId))
            click("home_grid_window_${window.id}")
            assertTrue("Returning from private mode must keep the ordinary form", await(Until.hasObject(By.clazz("android.widget.EditText").text(marker)), 15000))
            capture("home57-preserved-form")
            click("home_burrow")
            assertTrue(await(Until.hasObject(By.res("home_grid")), 15000))
            assertTrue(await(Until.hasObject(By.res("home_grid_window_${window.id}")), 15000))
            assertTrue("The live page must leave the foreground before capturing its overview",
                await(Until.gone(By.clazz("android.widget.EditText").text(marker)), 15000))
            awaitCommittedFrame()
            capture("home57-populated-grid")
            assertFalse("The overview screenshot must not reuse the preceding live-page frame",
                File(evidence, "home57-preserved-form.png").readBytes()
                    .contentEquals(File(evidence, "home57-populated-grid.png").readBytes()))
            File(evidence, "home57-window-preservation.json").writeText(JSONObject()
                .put("schema", "mouse-home57-window-preservation/v1").put("fixture", true).put("actualNativeUi", true)
                .put("addWindowCreatedOne", true).put("sameGeckoSession", true).put("unsentFormPreserved", true)
                .put("homePreservedAllWindows", true).put("homeDetachedBrowserView", true)
                .put("explicitSecondRoom", addedRoom).put("originalRoom", initialRoom)
                .put("roomSwitchPreservedWindows", true).put("privateGridExcludedNormalPage", true)
                .put("privateNotPersisted", true).put("ordinaryWindows", ordinary.size).toString())
        } catch (failure: Throwable) {
            captureFailure("home57-private-return-primary-failure", failure)
            throw failure
        } finally { fixture.close() }
    }

    @Test fun test03NarrowLargeTextAndKeyboard() {
        val savedSize = device.executeShellCommand("wm size")
        val savedDensity = device.executeShellCommand("wm density")
        val savedFont = device.executeShellCommand("settings get system font_scale").trim()
        val originalWidthDp = onMain { activity.resources.configuration.screenWidthDp }
        val originalFontScale = onMain { activity.resources.configuration.fontScale }
        val originalDensityDpi = onMain { activity.resources.configuration.densityDpi }
        fun overrideValue(raw: String, label: String) = Regex("Override $label: ([0-9x]+)").find(raw)?.groupValues?.get(1)
        val fixtureProfile = onMain { activity.home.profileKey }
        val fixtureWindows = windows()
        var primaryFailure: Throwable? = null
        try {
            // This tests a real narrow device, not an Activity raced against three
            // independent configuration changes. Launch only after all settings agree.
            finishHomeForConfiguration()
            device.executeShellCommand("wm size 720x1280")
            device.executeShellCommand("wm density 320")
            device.executeShellCommand("settings put system font_scale 1.3")
            assertEquals("720x1280", overrideValue(device.executeShellCommand("wm size"), "size"))
            assertEquals("320", overrideValue(device.executeShellCommand("wm density"), "density"))
            assertEquals(1.3f, device.executeShellCommand("settings get system font_scale").trim().toFloat(), .001f)
            launchHome()
            eventually("The real Activity must adopt the narrow, large-text device configuration") {
                runCatching { val a = current(); onMain { a.resources.configuration.screenWidthDp <= 360 && a.resources.configuration.fontScale >= 1.29f } }.getOrDefault(false)
            }
            ready()
            assertEquals("The narrow launch must restore the same guest fixture", fixtureProfile, onMain { activity.home.profileKey })
            assertEquals("Changing device configuration must preserve the fixture windows", fixtureWindows, windows())
            if (!device.hasObject(By.res("home_grid"))) click("home_burrow")
            referenceControls()
            val completeSlotHeight = node("home_grid_slot_0").visibleBounds.height()
            fun lastFullyVisible(): Boolean {
                val visibleGrid = node("home_grid").visibleBounds
                val last = device.findObject(By.res("home_grid_slot_11"))?.visibleBounds ?: return false
                return last.width() > 0 && last.height() >= completeSlotHeight - 2 && visibleGrid.contains(last)
            }
            var lastVisible = lastFullyVisible()
            repeat(6) {
                if (!lastVisible) {
                    val grid = node("home_grid")
                    val scroll = grid.findObject(By.scrollable(true)) ?: grid.takeIf { it.isScrollable }
                        ?: error("The narrow grid must expose actual vertical scrolling")
                    scroll.scroll(Direction.DOWN, .75f)
                    device.waitForIdle(1000)
                    lastVisible = lastFullyVisible()
                }
            }
            assertTrue("The twelfth slot must remain fully reachable on a narrow large-text phone", lastVisible)
            val lastSlotBounds = node("home_grid_slot_11").visibleBounds
            val layout = referenceControls()
            assertGridTargetsInsideViewport()
            capture("home57-narrow-large-text")
            val field = node("home_address")
            field.click()
            var imeInset = 0
            eventually("The actual Android keyboard and focused editor must be ready before typing") {
                val focused = device.findObject(By.res("home_address"))?.isFocused == true
                val keyboardVisible = onMain {
                    val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
                    imeInset = insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
                    insets?.isVisible(WindowInsetsCompat.Type.ime()) == true && imeInset > 0
                }
                focused && keyboardVisible
            }
            val focusedField = node("home_address")
            val editable = if (focusedField.className == "android.widget.EditText") focusedField
                else requireNotNull(focusedField.findObject(By.clazz("android.widget.EditText")))
            editable.text = "mouse keyboard fixture"
            eventually("The current native editor must retain the exact entered value and focus", 15000) {
                editable.isFocused && editable.text == "mouse keyboard fixture"
            }
            awaitCommittedFrame()
            // Compose excludes UiAutomator-only services from text-change notifications.
            // Direct getters refresh this real node but do not update the client's tree
            // cache. Refresh only this keyboard read, after every untouched grid gate,
            // so the standard selector and XML both inspect the actual current editor.
            assertTrue("The native keyboard read requires the public cache API", android.os.Build.VERSION.SDK_INT >= 34)
            assertTrue("The keyboard client's accessibility cache must clear", instrumentation.uiAutomation.clearCache())
            val search = node("home_address_bar").visibleBounds
            val keyboardTop = device.displayHeight - imeInset
            assertTrue("The bottom address must move entirely above the actual keyboard", search.bottom <= keyboardTop + 1)
            assertTrue("The complete entered value must remain in the focused native editor", device.hasObject(By.res("home_address").focused(true).text("mouse keyboard fixture")))
            capture("home57-narrow-keyboard")
            File(evidence, "home57-responsive-layout.json").writeText(layout
                .put("schema", "mouse-home57-responsive-layout/v1").put("fixture", true).put("actualNativeUi", true)
                .put("screenWidthDp", onMain { activity.resources.configuration.screenWidthDp })
                .put("fontScale", onMain { activity.resources.configuration.fontScale })
                .put("lastGridSlotReachable", true).put("lastGridSlotBounds", bounds(lastSlotBounds))
                .put("completeSlotHeightPx", completeSlotHeight).put("nativeImeVisible", true)
                .put("keyboardNativeEditorRefreshed", true).put("keyboardClientCacheCleared", true)
                .put("searchAboveKeyboard", true).put("keyboardInsetPx", imeInset)
                .put("keyboardTopPx", keyboardTop).put("focusedAddressBounds", bounds(search)).toString())
        } catch (failure: Throwable) {
            primaryFailure = failure
            captureFailure("home57-narrow-primary-failure", failure)
            throw failure
        } finally {
            try {
                // Back on an empty Home exits the Activity. Finish it explicitly instead,
                // then inspect a new live Activity after restoring the physical settings.
                // Even a lifecycle failure must not prevent restoring the device. Keep
                // that failure and report it after the remaining cleanup has run.
                val finishingFailure = runCatching { finishHomeForConfiguration() }.exceptionOrNull()
                if (savedFont.toFloatOrNull() != null) device.executeShellCommand("settings put system font_scale $savedFont")
                else device.executeShellCommand("settings delete system font_scale")
                device.executeShellCommand("wm size " + (overrideValue(savedSize, "size") ?: "reset"))
                device.executeShellCommand("wm density " + (overrideValue(savedDensity, "density") ?: "reset"))
                assertEquals("The original size override must be restored", overrideValue(savedSize, "size"),
                    overrideValue(device.executeShellCommand("wm size"), "size"))
                assertEquals("The original density override must be restored", overrideValue(savedDensity, "density"),
                    overrideValue(device.executeShellCommand("wm density"), "density"))
                assertEquals("The original font setting must be restored", savedFont,
                    device.executeShellCommand("settings get system font_scale").trim())
                launchHome()
                eventually("The emulator's original size, density and font scale must be restored") {
                    runCatching { val a = current(); onMain {
                        val configuration = a.resources.configuration
                        configuration.screenWidthDp == originalWidthDp && configuration.densityDpi == originalDensityDpi &&
                            abs(configuration.fontScale - originalFontScale) < .01f
                    } }.getOrDefault(false)
                }
                assertEquals("Restoring the device must retain the same fixture profile", fixtureProfile, onMain { activity.home.profileKey })
                assertEquals("Restoring the device must retain all fixture windows", fixtureWindows, windows())
                finishingFailure?.let { throw it }
            } catch (cleanup: Throwable) {
                captureFailure("home57-narrow-cleanup-failure", cleanup)
                val primary = primaryFailure
                if (primary == null) throw cleanup else primary.addSuppressed(cleanup)
            }
        }
    }

    @Test fun test04OwnerFigmaLabelsArrowsAndTwelveWindowOverflow() {
        val fixture = FormPage()
        try {
            onMain { activity.home.chooseLanguage("ru"); activity.home.chooseTheme("light") }
            compose.waitForIdle()
            val label = compose.onNodeWithTag("home_burrow_label", useUnmergedTree = true)
                .assertTextEquals("Дом").fetchSemanticsNode().boundsInRoot
            val icon = compose.onNodeWithTag("home_burrow_icon", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            val asset = compose.onNodeWithTag("home_burrow_asset", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            assertTrue("The owner's Home title must be above the original burrow icon", label.bottom <= icon.top)
            assertEquals("The original 90:65 burrow must retain its aspect ratio", 90.0 / 65, asset.width.toDouble() / asset.height, .02)
            val rooms = compose.onNodeWithTag("home_rooms_strip", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            val rail = compose.onNodeWithTag("home_rooms_capsule", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            val line = compose.onNodeWithTag("home_rooms_gradient", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
            val headerV3 = headerV3Geometry()
            assertTrue("The original burrow must meet the gradient stroke", abs(asset.bottom - line.top) <= 1.1f)
            assertTrue("The gradient stroke must meet the shared room capsule", abs(line.bottom - rail.top) <= 1.1f)
            assertTrue("The authored stroke must span the capsule", abs(line.left - rail.left) <= 1f && abs(line.right - rail.right) <= 1f)
            assertEquals("The shared capsule must retain the authored 976/1080 width", 976.0 / 1080.0,
                rail.width.toDouble() / rooms.width, 2.0 / rooms.width)
            assertTrue("The authored one-unit stroke must scale with the Home width", abs(line.height - rooms.width / 1080f) <= 1f)
            compose.onNodeWithTag("home_quick_tv_label", useUnmergedTree = true).assertTextEquals("Пульт")
            compose.onNodeWithTag("home_quick_theme_label", useUnmergedTree = true).assertTextEquals("Свет")
            for (index in 1..4) compose.onNodeWithTag("home_room_label_$index", useUnmergedTree = true)
                .assertTextEquals((index + 1).toString())
            val initialRoom = onMain { activity.home.activeRoomId }
            click("home_room_next")
            eventually("Right arrow must select the next actual room") { onMain { activity.home.activeRoomId != initialRoom } }
            compose.onNodeWithTag("home_room_label_1", useUnmergedTree = true).assertTextEquals("Комната 2")
            compose.onNodeWithTag("home_room_label_0", useUnmergedTree = true).assertTextEquals("1")
            click("home_room_previous")
            eventually("Left arrow must return to the same room ID") { onMain { activity.home.activeRoomId == initialRoom } }
            val pages = onMain {
                (1..15).map { index -> activity.home.newWindow(url = fixture.url + "?window=$index").also { window ->
                    activity.home.updateWindow(window.id) { it.copy(title = "Окно $index") }
                }.id }.also { activity.controller.showOverview() }
            }
            compose.waitForIdle()
            for (id in pages.take(12)) assertTrue("Each of the twelve pages must have a visible grid tile",
                await(Until.hasObject(By.res("home_grid_window_$id")), 10000))
            for (id in pages.drop(12)) assertFalse("Extra pages must not grow the room grid",
                device.hasObject(By.res("home_grid_window_$id")))
            assertFalse("A full twelve-page grid must not displace a page with an Add placeholder", device.hasObject(By.res("home_grid_add")))
            val ownerFrames = JSONArray()
            ownerFrames.put(captureOwnerTheme("home61-owner-grid-light", "light", pages))
            val before = windows()
            click("home_overflow")
            assertTrue(await(Until.hasObject(By.res("home_overflow_list")), 10000))
            val rows = pages.drop(12).map { node("home_overflow_window_$it").visibleBounds }
            rows.zipWithNext().forEach { (first, next) -> assertTrue("Overflow rows must stack without overlap", first.bottom <= next.top) }
            assertTrue("Each compact row must be wider than it is tall", rows.all { it.width() > it.height() * 2 })
            for (id in pages.take(12)) assertFalse("The overflow list must contain only pages beyond twelve",
                device.hasObject(By.res("home_overflow_window_$id")))
            capture("home61-owner-overflow-light")
            click("home_overflow_window_${pages[12]}")
            eventually("Tapping a compact overflow row must select that exact stored window") {
                onMain { activity.home.activeWindowId == pages[12] && !activity.controller.overviewVisible }
            }
            assertEquals("Overflow selection must retain every original window and URL", before, windows())
            click("home_windows"); click("home_burrow")
            click("home_settings")
            assertTrue("The bottom settings icon must open the actual settings sheet", await(Until.hasObject(By.res("home_sheet")), 10000))
            device.pressBack()
            assertTrue(await(Until.hasObject(By.res("home_grid")), 10000))
            onMain { activity.home.chooseTheme("dark") }
            ownerFrames.put(captureOwnerTheme("home61-owner-grid-dark", "dark", pages))
            File(evidence, "home61-owner-theme-frames.json").writeText(JSONObject()
                .put("schema", "mouse-home61-owner-theme-frames/v1").put("fixture", true)
                .put("physicalPhoneVerified", false).put("physicalTvVerified", false)
                .put("observations", ownerFrames).put("passed", true).toString(2))
            File(evidence, "home61-owner-design.json").writeText(JSONObject()
                .put("schema", "mouse-home61-owner-design/v1").put("fixture", true).put("actualNativeUi", true)
                .put("originalFigmaNode", "833:1153").put("homeTitleAboveIcon", true)
                .put("homeTitleBounds", JSONArray(listOf(label.left,label.top,label.right,label.bottom)))
                .put("homeIconBounds", JSONArray(listOf(asset.left,asset.top,asset.right,asset.bottom)))
                .put("headerFigmaExportSha256", headerFigmaExportSha256).put("headerFigmaRevision", "Mouse3(1).fig")
                .put("headerV3Geometry", headerV3)
                .put("roomCapsuleBounds", JSONArray(listOf(rail.left,rail.top,rail.right,rail.bottom)))
                .put("gradientLineBounds", JSONArray(listOf(line.left,line.top,line.right,line.bottom)))
                .put("burrowMeetsGradient", true).put("sharedRoomCapsule", true)
                .put("remoteCaption", "Пульт").put("selectedRoomOnlyCaption", true)
                .put("roomArrowRoundTrip", true).put("gridWindowIds", JSONArray(pages.take(12)))
                .put("overflowWindowIds", JSONArray(pages.drop(12))).put("overflowRows", JSONArray(rows.map(::bounds)))
                .put("selectedOverflowWindowId", pages[12]).put("allWindowsPreserved", true)
                .put("bottomSettingsOpened", true).put("lightAndDarkCaptured", true).toString())
        } finally { fixture.close() }
    }

    private class FormPage {
        private val server = ServerSocket(0)
        private val workers = Executors.newCachedThreadPool()
        val url get() = "http://127.0.0.1:${server.localPort}/retained-form"
        init { workers.execute { while (!server.isClosed) try {
            val client = server.accept()
            workers.execute { try { reply(client) } catch (_: java.io.IOException) { } }
        } catch (_: java.io.IOException) { break } } }
        private fun reply(client: Socket) = client.use { socket ->
            socket.soTimeout = 5000
            val input = socket.getInputStream().bufferedReader(Charsets.US_ASCII)
            if (input.readLine() == null) return@use
            var headers = 0
            while (headers++ < 100) { if (input.readLine().isNullOrEmpty()) break }
            val page = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><title>Mouse retained form</title>" +
                "<body style='font:20px sans-serif;padding:16px'><h1>Mouse retained form</h1><label>Unsent form <input aria-label='Unsent form' value='original' style='font:20px sans-serif;width:90%'></label></body>"
            val data = page.toByteArray(Charsets.UTF_8)
            socket.getOutputStream().apply {
                write("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${data.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII))
                write(data); flush()
            }
        }
        fun close() { server.close(); workers.shutdownNow() }
    }
}
