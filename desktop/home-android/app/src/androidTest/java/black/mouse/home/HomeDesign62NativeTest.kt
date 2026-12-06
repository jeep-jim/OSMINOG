package black.mouse.home

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.util.Xml
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inspector.WindowInspector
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
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.window.DialogWindowProvider
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeRoom
import black.mouse.home.model.HomeWindow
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
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/** Dec6 owner corrections, exercised by actual pager gestures and native frames. */
@RunWith(AndroidJUnit4::class)
class HomeDesign62NativeTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private var fixtureProfile = ""
    private var fixtureUrl = ""
    private var lastCaptureGuard = JSONObject()
    private var lastCaptureUsesOverflowDialog = false
    private val headerFigmaExportSha256 = "a7af805b8359851624eed941281a9d68e4b1ec8dfbc45aea552d1768d7c0a5ad"
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun <T> onMain(action: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(action) }
        return requireNotNull(result).getOrThrow()
    }
    private fun current(): MainActivity = onMain {
        ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()?.takeUnless { it.isFinishing || it.isDestroyed }
    }.let { requireNotNull(it) { "A real resumed Home Activity is required" } }.also { activity = it }
    private fun settleCompose() { compose.waitForIdle() }
    private fun eventually(message: String, timeout: Long = 15000, condition: () -> Boolean) {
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
    private fun node(tag: String) = HomeNativeNavigation.action(device, tag, 15000, settle = ::settleCompose)
    private fun click(tag: String) { node(tag).click(); settleCompose(); device.waitForIdle(1000) }
    private fun bounds(value: Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun bounds(value: androidx.compose.ui.geometry.Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun windows() = onMain { activity.home.windows.filterNot { it.privateMode }
        .map { "${it.id}\u0000${it.roomId}\u0000${it.url}" }.sorted() }
    private fun rooms() = onMain { activity.home.rooms.map { it.id } }
    private fun descendants(view: View): Sequence<View> = sequence {
        yield(view)
        if (view is ViewGroup) for (index in 0 until view.childCount) yieldAll(descendants(view.getChildAt(index)))
    }
    private fun ownsFixture(overflowDialog: Boolean = false): Boolean {
        val overflowBounds = if (overflowDialog) runCatching {
            device.findObjects(By.res("home_overflow_list").pkg(context.packageName)).singleOrNull()
                ?.takeIf { it.isEnabled }?.visibleBounds?.takeUnless { it.isEmpty }
        }.getOrNull() else null
        val state = onMain {
            val live = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
            val decor = activity.window.decorView
            val checks = linkedMapOf(
                "activeActivityMatches" to (live === activity),
                "activityAlive" to (!activity.isDestroyed && !activity.isFinishing),
                "fixtureProfileMatches" to (activity.home.profileKey == fixtureProfile && fixtureProfile.isNotEmpty()),
                "normalMode" to !activity.home.privateMode,
                "ownedVisibleUrls" to activity.home.visibleWindows.all { it.url == HomeUrls.START || it.url.startsWith(fixtureUrl) },
                "accountReady" to activity.accountReady,
                "unlocked" to !activity.startupLocked,
                "controllerReady" to activity.controller.ready,
                "activityAttached" to decor.isAttachedToWindow,
                "activityShown" to decor.isShown,
                "activityNonSecure" to (activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0))
            if (overflowDialog) {
                // The overflow ModalBottomSheet owns a focused dialog window;
                // the underlying Activity cannot retain focus at the same time.
                val focused = if (Build.VERSION.SDK_INT >= 29) WindowInspector.getGlobalWindowViews()
                    .filter { it.isAttachedToWindow && it.isShown && it.hasWindowFocus() } else emptyList()
                val root = focused.singleOrNull()?.takeUnless { it === decor }
                val dialog = root?.let { descendants(it).filterIsInstance<DialogWindowProvider>()
                    .map { provider -> provider.window }.distinct().singleOrNull() }
                val location = IntArray(2)
                root?.getLocationOnScreen(location)
                val rootBounds = root?.let { Rect(location[0], location[1], location[0] + it.width, location[1] + it.height) }
                val rootFlags = (root?.layoutParams as? WindowManager.LayoutParams)?.flags
                checks["focusedDialogWindow"] = dialog != null && dialog.decorView === root
                checks["dialogActivityMatches"] = dialog?.let { window ->
                    generateSequence(window.context) { (it as? ContextWrapper)?.baseContext?.takeUnless { base -> base === it } }
                        .any { it === activity }
                } == true
                checks["dialogNonSecure"] = dialog != null &&
                    dialog.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                    rootFlags != null && rootFlags and WindowManager.LayoutParams.FLAG_SECURE == 0
                checks["ownedOverflowListInDialog"] = overflowBounds != null && rootBounds?.contains(overflowBounds) == true
            } else checks["focusedActivity"] = activity.hasWindowFocus()
            JSONObject(checks).put("overflowDialog", overflowDialog).put("activityFocused", activity.hasWindowFocus())
                .put("allowed", checks.values.all { it })
        }
        lastCaptureGuard = state
        return state.getBoolean("allowed")
    }
    private fun capture(name: String, overflowDialog: Boolean = false) {
        lastCaptureUsesOverflowDialog = overflowDialog
        check(ownsFixture(overflowDialog)) { "The capture must belong to the active nonsecure fixture window" }
        device.waitForIdle(1000)
        check(ownsFixture(overflowDialog))
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        check(ownsFixture(overflowDialog))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
        check(ownsFixture(overflowDialog))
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
        check(profile == fixtureProfile)
        val room = onMain { owner.home.activeRoomId }
        val retained = windows()
        val dark = theme == "dark"
        check(theme == "light" || dark)
        // Same committed-frame, current-theme and real SystemUI checks as61;
        // these expected pigments are the new62 Home palette, not fitted pixels.
        val expectedInk = if (dark) 0xFFF0F0F4.toInt() else 0xFF525151.toInt()
        val expectedTop = if (dark) 0xFF25262C.toInt() else android.graphics.Color.WHITE
        val expectedBottom = if (dark) 0xFF25262C.toInt() else 0xFFBFC9D9.toInt()
        val deadline = SystemClock.elapsedRealtime() + 15000
        val attempts = JSONArray()
        val proof = JSONObject().put("theme", theme).put("screenshot", "$name.png").put("hierarchy", "$name.xml")
            .put("headerFigmaRevision", "Mouse3(1).fig").put("headerFigmaExportSha256", headerFigmaExportSha256)
            .put("expectedTextArgb", expectedInk).put("expectedTopArgb", expectedTop).put("expectedBottomArgb", expectedBottom)
            .put("backgroundTolerance", 16).put("titleInkTolerance", 18).put("expectedReadyGlassMaterials", 21).put("attempts", attempts)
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
            val materialTags = listOf("home_rooms_capsule", "home_glass_backdrop", "home_private_toggle", "home_settings") +
                (0..4).map { "home_room_material_$it" } + pages.take(12).map { "home_grid_window_$it" }
            val readyGlassMaterials = materialTags.count { tag ->
                compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode()
                    .config.getOrNull(HomeGlassMaterialReady) == true
            }
            proof.put("lastObservedReadyGlassMaterials", readyGlassMaterials).put("materialTags", JSONArray(materialTags))
            if (readyGlassMaterials != 21) return null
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
    private fun selectedCaption(index: Int): JSONObject {
        val expected = onMain { activity.home.text("Комната ${index + 1}", "Room ${index + 1}") }
        val result = mutableListOf<TextLayoutResult>()
        val node = compose.onNodeWithTag("home_room_label_$index", useUnmergedTree = true).assertTextEquals(expected)
        node.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { get -> assertTrue(get(result)) }
        assertEquals(1, result.size)
        assertEquals(expected, result.single().layoutInput.text.text)
        assertEquals(1, result.single().lineCount)
        assertFalse("The selected localized room caption must be complete", result.single().hasVisualOverflow)
        val page = compose.onNodeWithTag("home_room_page_$index", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val pager = compose.onNodeWithTag("home_rooms_pager", useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        assertTrue("The selected room must occupy the actual settled pager viewport",
            abs(page.left - pager.left) <= 2f && abs(page.right - pager.right) <= 2f &&
                abs(page.top - pager.top) <= 2f && abs(page.bottom - pager.bottom) <= 2f)
        for (other in 0 until maxOf(5, rooms().size)) if (other != index)
            compose.onNodeWithTag("home_room_label_$other", useUnmergedTree = true).assertTextEquals((other + 1).toString())
        return JSONObject().put("index", index).put("text", expected).put("bounds", bounds(node.fetchSemanticsNode().boundsInRoot))
            .put("lineCount", result.single().lineCount).put("hasVisualOverflow", result.single().hasVisualOverflow)
            .put("pageBounds", bounds(page)).put("pagerBounds", bounds(pager))
    }

    private fun geometry(): JSONObject {
        fun rect(tag: String) = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        val capsule = rect("home_rooms_capsule")
        val strip = rect("home_rooms_strip")
        val grid = rect("home_grid")
        val viewport = rect("home_grid_viewport")
        val address = rect("home_address_bar")
        val left = rect("home_private_toggle")
        val right = rect("home_settings")
        val slots = (0..11).map { rect("home_grid_slot_$it") }
        val expectedTopGap = strip.width * (48f / 1080f)
        val topGap = slots.first().top - capsule.bottom
        val leftError = maxOf(abs(capsule.left - slots[0].left), abs(capsule.left - left.left))
        val rightError = maxOf(abs(capsule.right - slots[2].right), abs(capsule.right - right.right))
        assertTrue("The capsule, grid and bottom side controls must share the left edge", leftError <= 2f)
        assertTrue("The capsule, grid and bottom side controls must share the right edge", rightError <= 2f)
        assertTrue("The authored left edge is53/1080 of Home width", abs(capsule.left - strip.left - strip.width * 53f / 1080f) <= 2f)
        assertTrue("The authored right inset is51/1080 of Home width", abs(strip.right - capsule.right - strip.width * 51f / 1080f) <= 2f)
        assertTrue("The first tile must keep the authored48-unit gap below the capsule", abs(topGap - expectedTopGap) <= 2f)
        assertTrue("The full grid and all twelve slots must stay above the bottom search", grid.bottom <= address.top && slots.all {
            it.left >= viewport.left - 1 && it.right <= viewport.right + 1 && it.top >= viewport.top - 1 &&
                it.bottom <= viewport.bottom + 1 && it.height > it.width
        })
        for (row in 0..3) for (column in 0..2) {
            val tile = slots[row * 3 + column]
            assertTrue(abs(tile.top - slots[row * 3].top) <= 2f)
            assertTrue(abs(tile.left - slots[column].left) <= 2f)
            if (column > 0) assertTrue(slots[row * 3 + column - 1].right < tile.left)
            if (row > 0) assertTrue(slots[(row - 1) * 3 + column].bottom < tile.top)
        }
        val label = rect("home_burrow_label")
        val burrow = rect("home_burrow_asset")
        val gradient = rect("home_rooms_gradient")
        assertTrue("The Home title remains above the original burrow", label.bottom <= burrow.top)
        assertEquals(90.0 / 65, burrow.width.toDouble() / burrow.height, .02)
        assertTrue(abs(burrow.bottom - gradient.top) <= 1.1f && abs(gradient.bottom - capsule.top) <= 1.1f)
        val arrows = JSONArray()
        for (tag in listOf("home_room_previous", "home_room_next")) {
            val arrow = compose.onNodeWithTag(tag, useUnmergedTree = true).fetchSemanticsNode()
            val hasClick = arrow.config.contains(SemanticsActions.OnClick)
            val role = arrow.config.getOrNull(SemanticsProperties.Role)
            assertFalse("Room arrows are decorative and cannot consume a tap", hasClick)
            assertNull("Decorative room arrows must not announce a control role", role)
            arrows.put(JSONObject().put("tag", tag).put("bounds", bounds(arrow.boundsInRoot))
                .put("hasClickAction", hasClick).put("role", role?.toString() ?: JSONObject.NULL))
        }
        return JSONObject().put("homeWidthPx", strip.width).put("capsuleBounds", bounds(capsule))
            .put("gridBounds", bounds(grid)).put("viewportBounds", bounds(viewport)).put("slots", JSONArray(slots.map(::bounds)))
            .put("addressBounds", bounds(address)).put("leftControlBounds", bounds(left)).put("rightControlBounds", bounds(right))
            .put("topGapPx", topGap).put("expectedTopGapPx", expectedTopGap)
            .put("leftAlignmentErrorPx", leftError).put("rightAlignmentErrorPx", rightError).put("tolerancePx", 2)
            .put("horizontalGapPx", slots[1].left - slots[0].right).put("verticalGapPx", slots[3].top - slots[0].bottom)
            .put("homeTitleBounds", bounds(label)).put("homeIconBounds", bounds(burrow)).put("gradientLineBounds", bounds(gradient))
            .put("decorativeArrows", arrows).put("twelveSlotsAboveBar", true)
    }

    private fun swipeTo(index: Int): JSONObject {
        val beforeRooms = rooms()
        val beforeWindows = windows()
        val beforeId = onMain { activity.home.activeRoomId }
        val beforeIndex = beforeRooms.indexOf(beforeId)
        require(abs(index - beforeIndex) == 1)
        val viewport = node("home_grid").visibleBounds
        val forward = index > beforeIndex
        val x1 = viewport.left + viewport.width() * (if (forward) 4 else 1) / 5
        val x2 = viewport.left + viewport.width() * (if (forward) 1 else 4) / 5
        val y = viewport.centerY()
        val started = SystemClock.elapsedRealtime()
        assertTrue("A real horizontal touch gesture must be sent", device.swipe(x1, y, x2, y, 35))
        eventually("The real pager swipe must settle on room${index + 1}") {
            onMain { !activity.home.privateMode && activity.controller.overviewVisible &&
                activity.home.rooms.getOrNull(index)?.id == activity.home.activeRoomId }
        }
        val afterRooms = rooms()
        val afterWindows = windows()
        val created = if (index >= beforeRooms.size) 1 else 0
        assertEquals("Prefetch must not create rooms beyond the explicitly selected page", beforeRooms.size + created, afterRooms.size)
        assertEquals("A missing selected room gets exactly one normal empty window", beforeWindows.size + created, afterWindows.size)
        assertTrue("All original room IDs must survive a pager gesture", afterRooms.containsAll(beforeRooms))
        assertTrue("All original window IDs, room IDs and URLs must survive a pager gesture", afterWindows.containsAll(beforeWindows))
        return JSONObject().put("fromIndex", beforeIndex).put("toIndex", index)
            .put("gesture", JSONObject().put("start", JSONArray(listOf(x1, y))).put("end", JSONArray(listOf(x2, y)))
                .put("steps", 35).put("viewport", bounds(viewport)))
            .put("beforeRoomId", beforeId).put("afterRoomId", onMain { activity.home.activeRoomId })
            .put("beforeRooms", JSONArray(beforeRooms)).put("afterRooms", JSONArray(afterRooms))
            .put("beforeWindows", JSONArray(beforeWindows)).put("afterWindows", JSONArray(afterWindows))
            .put("createdRooms", created).put("caption", selectedCaption(index))
            .put("elapsedMs", SystemClock.elapsedRealtime() - started).put("dataPreserved", true)
    }

    @Test fun testHomeAlignmentMaterialAndRoomSwipes() {
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device, settle = ::settleCompose)
        eventually("The original unlocked Home must be ready") {
            runCatching { val live = current(); onMain { live.accountReady && !live.startupLocked && live.controller.ready } }.getOrDefault(false)
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = windows()
        val fixture = FormPage()
        fixtureUrl = fixture.url
        val proof = JSONObject().put("schema", "mouse-home62-owner-design/v1").put("fixture", true).put("actualNativeUi", true)
            .put("physicalPhoneVerified", false).put("headerFigmaExportSha256", headerFigmaExportSha256)
            .put("outerCapsuleRadiusFigmaUnits", 40).put("innerRoomRadiusFigmaUnits", 30).put("passed", false)
        try {
            onMain {
                fixtureProfile = activity.home.newGuest()
                activity.controller.switchProfile(fixtureProfile)
                activity.home.chooseTheme("light")
                activity.home.chooseLanguage("ru")
            }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device, settle = ::settleCompose)
            eventually("The isolated owner fixture and pager must be ready") {
                val live = current()
                onMain { live.home.profileKey == fixtureProfile && live.controller.ready && live.controller.overviewVisible } &&
                    device.hasObject(By.res("home_rooms_pager"))
            }
            compose.waitForIdle()
            assertEquals("Adjacent composition cannot pre-create rooms", 1, rooms().size)
            assertEquals("Adjacent composition cannot pre-create windows", 1, windows().size)
            proof.put("prefetchRoomCount", rooms().size).put("prefetchWindowCount", windows().size)
            val pages = onMain {
                (1..15).map { index -> activity.home.newWindow(url = fixture.url + "?window=$index").also { window ->
                    activity.home.updateWindow(window.id) { it.copy(title = "Окно $index") }
                }.id }.also { activity.controller.showOverview() }
            }
            compose.waitForIdle()
            pages.take(12).forEach { assertTrue(await(Until.hasObject(By.res("home_grid_window_$it")), 10000)) }
            pages.drop(12).forEach { assertFalse(device.hasObject(By.res("home_grid_window_$it"))) }
            assertFalse(device.hasObject(By.res("home_grid_add")))
            proof.put("geometry", geometry()).put("initialCaption", selectedCaption(0))
            val frames = JSONArray()
            frames.put(captureOwnerTheme("home62-owner-grid-light", "light", pages))
            click("home_quick_theme")
            eventually("The real theme action selects dark") { onMain { activity.home.theme == "dark" } }
            frames.put(captureOwnerTheme("home62-owner-grid-dark", "dark", pages))
            proof.put("darkGeometry", geometry())
            click("home_quick_theme")
            eventually("The real theme action returns to light") { onMain { activity.home.theme == "light" } }
            val swipes = JSONArray()
            for (index in 1..4) swipes.put(swipeTo(index))
            val beforeTaps = windows()
            val taps = JSONArray()
            for (index in listOf(0, 4, 0)) {
                val expectedId = rooms()[index]
                click("home_room_$index")
                eventually("A room strip tap must select the same room and pager page") {
                    onMain { activity.home.activeRoomId == expectedId && activity.controller.overviewVisible }
                }
                taps.put(JSONObject().put("index", index).put("roomId", expectedId).put("caption", selectedCaption(index)))
            }
            assertEquals("Tapping existing rooms must preserve every window", beforeTaps, windows())
            // Represent an already imported/synced sixth room. This is fixture
            // setup, never the product's capped Add-room action.
            val legacy = HomeRoom(name = "Existing sixth room")
            onMain {
                activity.home.rooms.add(legacy)
                activity.home.windows.add(HomeWindow(roomId = legacy.id, url = fixture.url + "?legacy=6", title = "Legacy6"))
                activity.home.changed()
            }
            compose.waitForIdle()
            val legacyBefore = windows()
            for (index in 1..5) swipes.put(swipeTo(index))
            assertEquals(legacy.id, onMain { activity.home.activeRoomId })
            for (index in 4 downTo 0) swipes.put(swipeTo(index))
            assertEquals("Paging an existing sixth room must preserve every window", legacyBefore, windows())
            assertEquals(6, rooms().size)
            proof.put("roomSwipes", swipes).put("roomTaps", taps).put("legacyRoomId", legacy.id)
                .put("legacyRoomCount", rooms().size).put("legacyWindowsPreserved", true)
            val beforePrivate = windows()
            val roomBeforePrivate = onMain { activity.home.activeRoomId }
            click("home_private_toggle")
            eventually("The actual glasses action opens private windows") { onMain { activity.home.privateMode } }
            assertFalse("Private windows cannot expose the normal room pager", device.hasObject(By.res("home_rooms_pager")))
            assertFalse(device.hasObject(By.res("home_room_next")))
            val privateGrid = node("home_grid").visibleBounds
            assertTrue(device.swipe(privateGrid.left + privateGrid.width() * 4 / 5, privateGrid.centerY(),
                privateGrid.left + privateGrid.width() / 5, privateGrid.centerY(), 35))
            compose.waitForIdle()
            assertTrue(onMain { activity.home.privateMode })
            assertEquals(roomBeforePrivate, onMain { activity.home.activeRoomId })
            assertEquals(beforePrivate, windows())
            click("home_private_toggle")
            eventually("The glasses action returns to the same normal room") {
                onMain { !activity.home.privateMode && activity.home.activeRoomId == roomBeforePrivate }
            }
            proof.put("privateBoundary", JSONObject().put("roomIdBefore", roomBeforePrivate)
                .put("roomIdAfter", onMain { activity.home.activeRoomId }).put("normalWindowsBefore", JSONArray(beforePrivate))
                .put("normalWindowsAfter", JSONArray(windows())).put("pagerAbsentInPrivate", true).put("privateSwipeStayedPrivate", true))
            val beforeOverflow = windows()
            click("home_overflow")
            assertTrue(await(Until.hasObject(By.res("home_overflow_list")), 10000))
            val rows = pages.drop(12).map { node("home_overflow_window_$it").visibleBounds }
            rows.zipWithNext().forEach { (first, next) -> assertTrue(first.bottom <= next.top) }
            assertTrue(rows.all { it.width() > it.height() * 2 })
            pages.take(12).forEach { assertFalse(device.hasObject(By.res("home_overflow_window_$it"))) }
            capture("home62-owner-overflow-light", overflowDialog = true)
            click("home_overflow_window_${pages[12]}")
            eventually("The compact overflow row selects that exact stored page") {
                onMain { activity.home.activeWindowId == pages[12] && !activity.controller.overviewVisible }
            }
            assertEquals(beforeOverflow, windows())
            proof.put("overflowWindowStateBefore", JSONArray(beforeOverflow)).put("overflowWindowStateAfter", JSONArray(windows()))
            click("home_windows"); click("home_burrow")
            click("home_settings")
            assertTrue(await(Until.hasObject(By.res("home_sheet")), 10000))
            device.pressBack()
            assertTrue(await(Until.hasObject(By.res("home_grid")), 10000))
            File(evidence, "home62-owner-theme-frames.json").writeText(JSONObject()
                .put("schema", "mouse-home62-owner-theme-frames/v1").put("fixture", true)
                .put("physicalPhoneVerified", false).put("observations", frames).put("passed", true).toString(2))
            proof.put("gridWindowIds", JSONArray(pages.take(12))).put("overflowWindowIds", JSONArray(pages.drop(12)))
                .put("overflowRows", JSONArray(rows.map(::bounds))).put("selectedOverflowWindowId", pages[12])
                .put("allWindowsPreserved", true).put("bottomSettingsOpened", true).put("lightAndDarkCaptured", true).put("passed", true)
            File(evidence, "home62-owner-design.json").writeText(proof.toString(2))
        } catch (error: Throwable) {
            proof.put("errorClass", error.javaClass.name).put("errorMessage", error.message ?: JSONObject.NULL)
                .put("captureGuard", lastCaptureGuard)
            File(evidence, "home62-owner-design-failed.json").writeText(proof.toString(2))
            if (runCatching { ownsFixture(lastCaptureUsesOverflowDialog) }.getOrDefault(false))
                runCatching { capture("home62-owner-failed", lastCaptureUsesOverflowDialog) }
            throw error
        } finally {
            fixture.close()
            val live = current()
            onMain {
                if (live.home.privateMode) live.controller.closePrivate()
                live.controller.switchProfile(originalProfile)
                live.home.chooseTheme(originalTheme)
                live.home.chooseLanguage(originalLanguage)
                live.home.persist()
            }
            assertEquals(originalProfile, onMain { live.home.profileKey })
            assertEquals(originalProfile, context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
            assertEquals("The owner fixture must preserve every pre-existing normal window", originalWindows, windows())
        }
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
