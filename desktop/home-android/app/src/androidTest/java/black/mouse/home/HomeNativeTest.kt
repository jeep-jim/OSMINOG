package black.mouse.home

import android.content.Intent
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.SurfaceView
import android.view.Window
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityManager
import android.view.inspector.WindowInspector
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import androidx.test.uiautomator.StaleObjectException
import black.mouse.home.vault.LocalPasswordVault
import black.mouse.home.vault.SiteLogin
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.Rule
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.math.roundToInt

/** Actual Gecko navigation/network requests and actual Android Keystore, no production auth bypass. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class HomeNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    @get:Rule val failureEvidence = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            val name = "failed-${description.methodName}"
            if (description.methodName == "test01DailyNavigationAndNorka") runCatching {
                HomeKeyboardDiagnostics.capture(instrumentation, evidence, "home-address")
            }
            runCatching { screenshot(name) }
            val record = JSONObject().put("failure", error.javaClass.simpleName)
            val currentActivity = resumedActivity()
            instrumentation.runOnMainSync {
                currentActivity?.let { activity ->
                    val browser = activity.controller.visibleBrowserView()
                    record.put("url", activity.home.current?.url).put("privateMode", activity.home.privateMode)
                        .put("accountReady", activity.accountReady).put("startupLocked", activity.startupLocked)
                        .put("engineReady", activity.controller.ready).put("startupError", activity.controller.startupError)
                        .put("pageError", activity.controller.currentStatus.error)
                        .put("activeSessionOpen", activity.controller.activeSession?.isOpen == true)
                        .put("visibleBrowserView", browser != null)
                        .put("accessibilityProviderPresent", browser?.accessibilityNodeProvider != null)
                        .put("windowFocused", activity.window.decorView.hasWindowFocus())
                        .put("browserAccessibility", browserAccessibilitySnapshot(activity))
                }
            }
            File(evidence, "$name.json").writeText(record.toString())
        }
    }

    @Before fun openApplication() {
        // Preserve the real local profile, but do not inherit a prior failed
        // case's open bottom sheet, focus, or transient private session.
        val previous = resumedActivity()
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("A fresh real Home Activity must finish restoring its preserved profile") {
            val current = resumedActivity()
            current != null && current !== previous && current.accountReady && !current.startupLocked
        }
        assertTrue("Native address control must be visible", device.wait(Until.hasObject(By.res("home_address")), 30000))
    }
    private fun node(tag: String, timeout: Long = 15000): UiObject2 = HomeNativeNavigation.action(device, tag, timeout)
    private fun press(tag: String) {
        for (attempt in 0..2) {
            try { node(tag).click(); device.waitForIdle(1000); return }
            catch (error: StaleObjectException) { if (attempt == 2) throw error; SystemClock.sleep(100) }
        }
    }
    private fun screenshot(name: String) {
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }
    /** Read the actual provider/holder directly, without clearing Android's cache
     * or changing focus. This distinguishes provider readiness from a stale
     * service-side tree if a visible-page assertion fails.
     */
    @Suppress("DEPRECATION")
    private fun browserAccessibilitySnapshot(activity: MainActivity): JSONObject {
        fun bounds(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
        fun nodeValues(info: AccessibilityNodeInfo?): Any {
            if (info == null) return JSONObject.NULL
            return try {
                val rect = Rect().also(info::getBoundsInScreen)
                JSONObject().put("class", info.className?.toString() ?: JSONObject.NULL)
                    .put("visible", info.isVisibleToUser).put("children", info.childCount)
                    .put("bounds", bounds(rect)).put("windowId", info.windowId)
                    .put("important", info.isImportantForAccessibility)
            } finally { info.recycle() }
        }
        fun viewValues(view: View) = JSONObject().put("identity", System.identityHashCode(view))
            .put("class", view.javaClass.name).put("attached", view.isAttachedToWindow)
            .put("shown", view.isShown).put("focused", view.hasFocus())
            .put("important", view.importantForAccessibility)
            .put("bounds", bounds(Rect().also { view.getGlobalVisibleRect(it) }))
            .put("children", if (view is ViewGroup) view.childCount else 0)
        val browser = activity.controller.visibleBrowserView()
        val active = activity.controller.activeSession
        val result = JSONObject().put("uptimeMs", SystemClock.elapsedRealtime())
            .put("present", browser != null).put("loading", activity.controller.currentStatus.loading)
            .put("progress", activity.controller.currentStatus.progress)
            .put("activeSessionOpen", active?.isOpen == true)
            .put("overviewVisible", activity.controller.overviewVisible)
            .put("activeSessionIdentity", active?.let(System::identityHashCode) ?: JSONObject.NULL)
        val manager = activity.getSystemService(AccessibilityManager::class.java)
        result.put("accessibilityEnabled", manager?.isEnabled ?: JSONObject.NULL)
            .put("touchExplorationEnabled", manager?.isTouchExplorationEnabled ?: JSONObject.NULL)
            .put("automationService", runCatching {
                instrumentation.uiAutomation.serviceInfo?.let { info ->
                    JSONObject().put("flags", info.flags).put("eventTypes", info.eventTypes)
                        .put("feedbackType", info.feedbackType).put("capabilities", info.capabilities)
                } ?: JSONObject.NULL
            }.getOrElse { JSONObject().put("readError", it.javaClass.simpleName) })
        if (browser != null) {
            result.put("view", viewValues(browser))
                .put("sessionMatchesActive", browser.session === active)
                .put("accessibilityViewMatchesHost", browser.session?.accessibility?.view === browser)
            result.put("providerRoot", runCatching {
                nodeValues(browser.accessibilityNodeProvider?.createAccessibilityNodeInfo(View.NO_ID))
            }.getOrElse { JSONObject().put("readError", it.javaClass.simpleName) })
            (browser.parent as? View)?.let { holder ->
                result.put("holder", viewValues(holder))
                    .put("holderNode", runCatching { nodeValues(holder.createAccessibilityNodeInfo()) }
                        .getOrElse { JSONObject().put("readError", it.javaClass.simpleName) })
            }
        }
        return result
    }
    private fun captureBrowserAccessibility(name: String) {
        val activity = requireNotNull(resumedActivity())
        var record: JSONObject? = null
        instrumentation.runOnMainSync { record = browserAccessibilitySnapshot(activity) }
        File(evidence, "$name.json").writeText(requireNotNull(record).toString())
    }
    /** A bounded observer only: no focus, provider replacement, cache clearing or input. */
    private inner class PopupDiagnostics {
        private val handler = Handler(Looper.getMainLooper())
        private val token = Any()
        private val samples = JSONArray()
        private val accessibilityChanges = JSONArray()
        private var accessibilityManager: AccessibilityManager? = null
        private var observingAccessibility = false
        private var accessibilityListenerInstalled = false
        private var accessibilityListenerRemoved: Boolean? = null
        private var initialAccessibilityEnabled: Boolean? = null
        private var finalAccessibilityEnabled: Boolean? = null
        private var accessibilityChangesTruncated = false
        private var started = 0L
        // Observe framework delivery between the sparse snapshots. This adds a
        // separate listener; it never replaces UiAutomation's listener or asks
        // Gecko to change accessibility state.
        private val accessibilityListener = AccessibilityManager.AccessibilityStateChangeListener { enabled ->
            if (observingAccessibility) {
                if (accessibilityChanges.length() < 16) accessibilityChanges.put(JSONObject()
                    .put("elapsedMs", SystemClock.elapsedRealtime() - started).put("enabled", enabled))
                else accessibilityChangesTruncated = true
            }
        }
        private fun sample(event: String) {
            if (samples.length() >= 10) return
            val activity = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
            val value = JSONObject().put("event", event).put("elapsedMs", SystemClock.elapsedRealtime() - started)
                .put("activityResumed", activity != null)
            activity?.let {
                value.put("activityIdentity", System.identityHashCode(it)).put("windowFocused", it.hasWindowFocus())
                    .put("browser", browserAccessibilitySnapshot(it))
            }
            samples.put(value)
        }
        fun start() = instrumentation.runOnMainSync {
            started = SystemClock.elapsedRealtime()
            accessibilityManager = runCatching { context.getSystemService(AccessibilityManager::class.java) }.getOrNull()
            initialAccessibilityEnabled = runCatching { accessibilityManager?.isEnabled }.getOrNull()
            observingAccessibility = true
            accessibilityListenerInstalled = runCatching {
                accessibilityManager?.let { it.addAccessibilityStateChangeListener(accessibilityListener, handler); true } ?: false
            }.getOrDefault(false)
            if (!accessibilityListenerInstalled) observingAccessibility = false
            sample("before-click")
            val uptime = SystemClock.uptimeMillis()
            for (delay in listOf(100L, 500L, 1500L, 5000L, 10000L, 20000L)) {
                handler.postAtTime({ sample("scheduled-$delay") }, token, uptime + delay)
            }
        }
        fun clicked() = instrumentation.runOnMainSync { sample("click-returned") }
        fun finish() {
            instrumentation.runOnMainSync {
                // Ignore a framework callback already queued when removal runs.
                // The caller also reaches this cleanup if start or input fails.
                observingAccessibility = false
                try {
                    finalAccessibilityEnabled = runCatching { accessibilityManager?.isEnabled }.getOrNull()
                    accessibilityListenerRemoved = accessibilityManager?.let { manager ->
                        runCatching { manager.removeAccessibilityStateChangeListener(accessibilityListener) }.getOrNull()
                    }
                } finally {
                    accessibilityManager = null
                    handler.removeCallbacksAndMessages(token)
                    sample("finished")
                }
            }
            File(evidence, "02a-popup-diagnostics.json").writeText(JSONObject()
                .put("schema", 1).put("fixtureOnly", true).put("passive", true)
                .put("native", samples).put("page", fixture.popupDiagnostics())
                .put("accessibilityStateObserver", JSONObject().put("installed", accessibilityListenerInstalled)
                    .put("removed", accessibilityListenerRemoved ?: JSONObject.NULL)
                    .put("initialEnabled", initialAccessibilityEnabled ?: JSONObject.NULL)
                    .put("finalEnabled", finalAccessibilityEnabled ?: JSONObject.NULL)
                    .put("truncated", accessibilityChangesTruncated).put("changes", accessibilityChanges)).toString())
        }
    }
    @Suppress("DEPRECATION")
    private fun captureSystemBarAppearance(theme: String) {
        val activity = requireNotNull(resumedActivity())
        val record = JSONObject().put("requestedTheme", theme).put("sdk", Build.VERSION.SDK_INT)
        fun windowValues(window: Window) = JSONObject()
            .put("legacySystemUiVisibility", window.decorView.systemUiVisibility)
            .put("windowFlags", window.attributes.flags)
            .put("shown", window.decorView.isShown)
            .put("focused", window.decorView.hasWindowFocus())
            .put("statusBarColor", window.statusBarColor).put("navigationBarColor", window.navigationBarColor)
            .put("navigationBarContrastEnforced", if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced else JSONObject.NULL)
            .put("systemBarsAppearance", if (Build.VERSION.SDK_INT >= 30)
                window.insetsController?.systemBarsAppearance ?: JSONObject.NULL else JSONObject.NULL)
        fun descendants(view: View): Sequence<View> = sequence {
            yield(view)
            if (view is ViewGroup) for (index in 0 until view.childCount) yieldAll(descendants(view.getChildAt(index)))
        }
        instrumentation.runOnMainSync {
            record.put("appTheme", activity.home.theme).put("systemUiMode", activity.resources.configuration.uiMode)
                .put("main", windowValues(activity.window))
            val sheets = JSONArray()
            if (Build.VERSION.SDK_INT >= 30) {
                val roots = WindowInspector.getGlobalWindowViews().filter { it.isShown }
                record.put("visibleProcessWindowRoots", roots.size)
                roots.asSequence().flatMap { descendants(it) }.filterIsInstance<DialogWindowProvider>()
                    .map { it.window }.distinct().filter { it !== activity.window && it.decorView.isShown }
                    .forEach { sheets.put(windowValues(it)) }
            }
            record.put("visibleSheets", sheets)
        }
        File(evidence, "09-theme-$theme-bars.json").writeText(record.toString())
    }
    private fun address(url: String, captureKeyboard: Boolean = false) {
        val deadline = SystemClock.elapsedRealtime() + 15000
        val owner = requireNotNull(resumedActivity())
        val profile = owner.home.profileKey
        node("home_address", (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0)).click()
        device.waitForIdle(1000)
        var focusedWithKeyboard = false
        while (SystemClock.elapsedRealtime() < deadline) {
            if (Build.VERSION.SDK_INT >= 34)
                assertTrue("The address observation must use the current native tree", instrumentation.uiAutomation.clearCache())
            val focused = device.wait(Until.hasObject(By.pkg(context.packageName).res("home_address")
                .clazz("android.widget.EditText").focused(true)), 0L)
            var ownedKeyboard = false
            instrumentation.runOnMainSync {
                val insets = ViewCompat.getRootWindowInsets(owner.window.decorView)
                ownedKeyboard = !owner.isFinishing && !owner.isDestroyed && owner.home.profileKey == profile &&
                    owner.accountReady && !owner.startupLocked && owner.window.decorView.hasWindowFocus() &&
                    insets?.isVisible(WindowInsetsCompat.Type.ime()) == true &&
                    ((insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0) > 0)
            }
            if (focused && ownedKeyboard && SystemClock.elapsedRealtime() < deadline) {
                focusedWithKeyboard = true; break
            }
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        assertTrue("The real address tap must focus its owned editor and Android keyboard before input", focusedWithKeyboard)
        // The IME/viewport transition can replace the node acquired before the tap.
        val field = node("home_address", (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0))
        val editable = if (field.className == "android.widget.EditText") field
                       else field.findObject(By.pkg(context.packageName).clazz("android.widget.EditText"))
        requireNotNull(editable) { "Address must expose an editable text field" }.text = url
        assertTrue("The focused address must contain the owner's exact input before submission",
            HomeNativeNavigation.await(device, Until.hasObject(By.pkg(context.packageName).res("home_address")
                .clazz("android.widget.EditText").focused(true).text(url)),
                (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0)))
        if (captureKeyboard) {
            val activity = requireNotNull(resumedActivity())
            var keyboardInset = 0
            eventually("The real Android keyboard must be visible for address-entry evidence") {
                var visible = false
                instrumentation.runOnMainSync {
                    val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
                    keyboardInset = insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
                    visible = insets?.isVisible(WindowInsetsCompat.Type.ime()) == true && keyboardInset > 0
                }
                visible
            }
            val toolbar = node("home_address_bar").visibleBounds
            assertTrue("The top header must hide during focused keyboard entry", device.wait(Until.gone(By.res("home_toolbar")), 5000))
            assertTrue("The Home control must not float over the keyboard entry surface", device.wait(Until.gone(By.res("home_burrow")), 5000))
            val density = context.resources.displayMetrics.density
            val keyboardTop = device.displayHeight - keyboardInset
            assertTrue("Address entry must retain a compact bottom row", toolbar.height() <= 76f * density + 2)
            assertTrue("The address row must remain fully above the Android keyboard", toolbar.bottom <= keyboardTop)
            screenshot("01b-address-keyboard")
            File(evidence, "01b-address-keyboard.json").writeText(JSONObject()
                .put("nativeImeVisible", true).put("focusedEditableAddress", true).put("headerHiddenForKeyboard", true).put("burrowHidden", true)
                .put("toolbarPx", toolbar.height()).put("toolbarDp", toolbar.height() / density)
                .put("keyboardInsetPx", keyboardInset).put("keyboardTopPx", keyboardTop).toString())
        }
        val open = device.wait(Until.findObject(By.res("home_reload")
            .hasDescendant(By.desc(Regex("^(Open|Открыть)$").toPattern()))), 15000)
            ?: error("Focused address must expose the native Open action")
        open.click()
    }
    private fun waitText(value: String) {
        assertTrue("Rendered page text not visible: $value", device.wait(Until.hasObject(By.textContains(value)), 25000))
    }
    private fun newWindow() {
        press("home_windows")
        press("new_window")
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (condition() && SystemClock.elapsedRealtime() < deadline) return
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        throw AssertionError(message)
    }
    private fun resumedActivity(): MainActivity? {
        var activity: MainActivity? = null
        instrumentation.runOnMainSync {
            activity = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
        }
        return activity
    }

    private fun pageCoordinatesMatch(url: String): Boolean {
        val activity = resumedActivity() ?: return false
        if (Build.VERSION.SDK_INT >= 34)
            assertTrue("Page coordinates must use the current native tree", instrumentation.uiAutomation.clearCache())
        fun actualBounds(selector: androidx.test.uiautomator.BySelector): Rect? {
            val nodes = device.findObjects(selector)
            return try { nodes.singleOrNull()?.visibleBounds?.let(::Rect) }
            finally { nodes.forEach { it.recycle() } }
        }
        val content = actualBounds(By.pkg(context.packageName).res("home_content")) ?: return false
        val page = actualBounds(By.pkg(context.packageName).clazz("android.webkit.WebView")) ?: return false
        val address = actualBounds(By.pkg(context.packageName).res("home_address_bar")) ?: return false
        fun bounds(view: View): Rect {
            val at = IntArray(2); view.getLocationOnScreen(at)
            return Rect(at[0], at[1], at[0] + view.width, at[1] + view.height)
        }
        fun surfaces(view: View): Sequence<SurfaceView> = sequence {
            if (view is SurfaceView) yield(view)
            if (view is ViewGroup) for (index in 0 until view.childCount) yieldAll(surfaces(view.getChildAt(index)))
        }
        var matches = false
        instrumentation.runOnMainSync {
            val browser = activity.controller.visibleBrowserView() ?: return@runOnMainSync
            val session = activity.controller.activeSession ?: return@runOnMainSync
            val root = activity.window.decorView
            if (activity.isFinishing || activity.isDestroyed || !activity.accountReady || activity.startupLocked ||
                activity.home.privateMode || activity.home.current?.url != url || activity.controller.overviewVisible ||
                !root.hasWindowFocus() || !browser.isAttachedToWindow || !browser.isShown || browser.session !== session) return@runOnMainSync
            val surface = surfaces(browser).singleOrNull() ?: return@runOnMainSync
            val insets = ViewCompat.getRootWindowInsets(root) ?: return@runOnMainSync
            if (insets.isVisible(WindowInsetsCompat.Type.ime()) || insets.getInsets(WindowInsetsCompat.Type.ime()).bottom != 0) return@runOnMainSync
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val rootBounds = bounds(root); val host = bounds(browser); val frame = bounds(surface)
            // The physical surface now includes both floating chrome and fades.
            // Accessibility must cover the entire clear interaction region while
            // staying within that surface. Exact HTML-control coordinates/taps
            // are independently checked by HomePageBoundaryNativeTest.
            val document = Rect(frame).apply {
                top = rootBounds.top + safe.top
                bottom = address.top - (32 * context.resources.displayMetrics.density).roundToInt()
            }
            matches = surface.holder.surface.isValid && surface.isShown &&
                surface.holder.surfaceFrame.width() == frame.width() && surface.holder.surfaceFrame.height() == frame.height() &&
                content == host && rootBounds.contains(host) && host.contains(frame) && host.contains(page) && rootBounds.contains(address) &&
                frame.top == rootBounds.top && frame.bottom == rootBounds.bottom && frame.left == rootBounds.left + safe.left &&
                frame.right == rootBounds.right - safe.right && host == rootBounds &&
                document.width() > 0 && document.height() > 0 && frame.contains(page) && page.contains(document)
        }
        return matches
    }

    @Test fun test01DailyNavigationAndNorka() {
        screenshot("01-new-window")
        address(fixture.url("/one"), captureKeyboard = true)
        waitText("Mouse fixture first page")
        eventually("HTML accessibility coordinates must match the actual safe native page rectangle") {
            try { pageCoordinatesMatch(fixture.url("/one")) } catch (_: StaleObjectException) { false }
        }
        address(fixture.url("/two"))
        waitText("Mouse fixture second page")
        press("home_back")
        waitText("Mouse fixture first page")
        press("home_menu")
        press("home_forward")
        waitText("Mouse fixture second page")
        val before = fixture.count("/two")
        press("menu_reload")
        eventually("Reload must perform an actual document request") { fixture.count("/two") > before }
        screenshot("02-real-web-page")
        address(fixture.url("/popup"))
        waitText("Mouse popup opener")
        val windowsBefore = requireNotNull(resumedActivity()).home.windows.size
        val popupDiagnostics = PopupDiagnostics()
        try {
            popupDiagnostics.start()
            requireNotNull(device.wait(Until.findObject(By.text("Open test window")), 15000)).click()
            popupDiagnostics.clicked()
            waitText("Mouse popup document")
        } finally { popupDiagnostics.finish() }
        captureBrowserAccessibility("02a-empty-popup-accessibility")
        assertEquals("A real user-gesture popup must create its own native window", windowsBefore + 1, requireNotNull(resumedActivity()).home.windows.size)
        requireNotNull(device.wait(Until.findObject(By.text("Continue popup")), 15000)).click()
        waitText("Mouse fixture second page")
        eventually("The blank popup must continue into an ordinary web page") {
            resumedActivity()?.home?.current?.url == fixture.url("/two")
        }
        screenshot("02b-empty-popup-to-real-page")
        val keptWindow = requireNotNull(resumedActivity()).home.current
        press("home_burrow")
        assertTrue("The top Home action must open the room grid", device.wait(Until.hasObject(By.res("home_grid")), 15000))
        assertEquals("Opening Home must preserve the selected window", keptWindow?.id, requireNotNull(resumedActivity()).home.current?.id)
        assertEquals("Opening Home must preserve the current URL", keptWindow?.url, requireNotNull(resumedActivity()).home.current?.url)
        screenshot("03-top-home-grid")
        device.pressBack()
        newWindow()
        screenshot("04-second-window-start")
        press("home_windows")
        screenshot("05-window-overview")
        device.pressBack()
    }

    @Test fun test02RealFilterCancellation() {
        // Check the active policy: validated subscription updates can replace
        // the bundled list before this real network-cancellation scenario runs.
        fixture.clearCounts()
        address(fixture.url("/filter"))
        waitText("Allowed script ran")
        eventually("Allowed control resource must reach the actual server") { fixture.count("/allowed.js") > 0 }
        SystemClock.sleep(800)
        assertEquals("Active EasyList /ads/slideup.\$script must cancel the network request", 0, fixture.count("/ads/slideup.js"))
        assertEquals("Active media rule must cancel the media request", 0, fixture.count("/ads/advert.mp4"))
        screenshot("06-real-network-filter")
        val previous = requireNotNull(resumedActivity())
        val process = android.os.Process.myPid()
        instrumentation.runOnMainSync { previous.recreate() }
        eventually("A replacement Activity must reconnect to the running engine") {
            val next = resumedActivity()
            next != null && next !== previous && next.accountReady && next.controller.ready
        }
        assertEquals("Activity recreation must preserve the actual process", process, android.os.Process.myPid())
        assertSame("Filter lifetime must match its process-wide Gecko runtime", previous.controller.filter, requireNotNull(resumedActivity()).controller.filter)
        // Exercise the actual settings UI and extension ACK, not only an object identity.
        press("home_site"); press("site_filter"); device.pressBack()
        eventually("The acknowledged site exception must allow the real script request") { fixture.count("/ads/slideup.js") > 0 }
        eventually("The acknowledged site exception must allow the real media request") { fixture.count("/ads/advert.mp4") > 0 }
        fixture.clearCounts()
        press("home_site"); press("site_filter"); device.pressBack()
        eventually("Re-enabled policy must reload the allowed control resource") { fixture.count("/allowed.js") > 0 }
        SystemClock.sleep(800)
        assertEquals("Script blocking must survive Activity recreation and policy changes", 0, fixture.count("/ads/slideup.js"))
        assertEquals("Media blocking must survive Activity recreation and policy changes", 0, fixture.count("/ads/advert.mp4"))
        File(evidence, "filter-activity-recreation.json").writeText(JSONObject()
            .put("sameProcess", true).put("samePolicyOwner", true).put("actualNativePolicyToggle", true)
            .put("excludedScriptReachedServer", true).put("reenabledScriptBlocked", true).put("reenabledMediaBlocked", true).toString())
        screenshot("06b-filter-after-activity-recreation")
    }

    @Test fun test03PrivateSessionIsolation() {
        press("home_menu")
        press("new_private_window")
        val marker = "private-marker-" + UUID.randomUUID().toString()
        fixture.privateMarker = marker
        address(fixture.url("/private/$marker"))
        waitText("Mouse private fixture")
        eventually("Private storage probe must run") { fixture.probes["private"]?.contains(marker) == true }
        screenshot("07-private-session")
        press("home_windows")
        press("close_private")
        address(fixture.url("/check-normal"))
        waitText("Mouse normal fixture")
        eventually("Normal storage probe must run") { fixture.probes.containsKey("normal") }
        assertFalse("Private cookies/localStorage must not enter the normal context", fixture.probes.getValue("normal").contains(marker))
        val snapshots = File(context.filesDir, "home").listFiles().orEmpty().filter { it.extension == "json" }
        assertTrue("Normal workspace must be persisted", snapshots.isNotEmpty())
        for (file in snapshots) assertFalse("Private URL must not enter a saved workspace", file.readText().contains(marker))
        screenshot("08-after-private-close")
    }

    @Test fun test04ThemesAreUsableAndSaved() {
        for (theme in listOf("light", "dark", "system")) {
            press("home_menu")
            press("home_settings")
            press("theme_$theme")
            assertTrue("Chosen theme must be reflected by the actual visible control",
                device.wait(Until.hasObject(By.res("theme_$theme").checked(true)), 15000))
            SystemClock.sleep(500) // Settle the SystemUI bar-color transition before capturing evidence.
            screenshot("09-theme-$theme")
            ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys window windows")).use { input ->
                File(evidence, "09-theme-$theme-windows.txt").outputStream().use { output -> input.copyTo(output) }
            }
            ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys window displays")).use { input ->
                File(evidence, "09-theme-$theme-displays.txt").outputStream().use { output -> input.copyTo(output) }
            }
            if (theme == "dark") {
                ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys activity service com.android.systemui/.SystemUIService")).use { input ->
                    File(evidence, "09-theme-dark-systemui.txt").outputStream().use { output -> input.copyTo(output) }
                }
                // Launcher owns Taskbar on the API35 image; its final tint overrides
                // are not included in the SystemUI light-bar controller dump.
                ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("dumpsys activity service com.android.launcher3/com.android.quickstep.TouchInteractionService")).use { input ->
                    File(evidence, "09-theme-dark-launcher.txt").outputStream().use { output -> input.copyTo(output) }
                }
            }
            captureSystemBarAppearance(theme)
            assertEquals(theme, context.getSharedPreferences("mouse-home-preferences", 0).getString("theme", null))
            device.pressBack()
        }
    }

    @Test fun test05LocalVaultWrongPasswordOriginAndRewrap() = runBlocking {
        val suffix = (System.currentTimeMillis() % 1000000000000000L).toString()
        val vault = LocalPasswordVault(context, "account-$suffix")
        val second = LocalPasswordVault(context, "account-${suffix.toLong() + 1}")
        val password = "fixture-account-password-only-654".toCharArray()
        val replacement = "fixture-account-replacement-654".toCharArray()
        val wrong = "fixture-wrong-password-only-654".toCharArray()
        val login = SiteLogin(origin = "https://one.example", formActionOrigin = "https://one.example", username = "fixture", password = "fixture-site-secret-only")
        try {
            vault.initializeFromVerifiedAccountPassword(password)
            vault.save(login)
            val id = vault.list("https://one.example").single().id
            assertEquals("Metadata must not expose the site secret", "", vault.list().single().password)
            vault.lock()
            var rejected = false
            try { vault.unlock(wrong) } catch (_: Exception) { rejected = true }
            assertTrue("Wrong password must be denied", rejected)
            assertFalse(vault.state.value.unlocked)
            vault.unlock(password)
            assertEquals(login.password, vault.readForOrigin(id, "https://one.example").password)
            rejected = false
            try { vault.readForOrigin(id, "https://other.example") } catch (_: Exception) { rejected = true }
            assertTrue("A different origin must not get the login", rejected)
            second.initializeFromVerifiedAccountPassword(password)
            assertTrue("Mouse ID vaults must remain separate", second.list().isEmpty())
            vault.changeAccountPassword(password, replacement)
            vault.lock()
            rejected = false
            try { vault.unlock(password) } catch (_: Exception) { rejected = true }
            assertTrue("Old account password must no longer unwrap the vault", rejected)
            vault.unlock(replacement)
            assertEquals("Changing the account password must preserve the saved login", login.password,
                vault.readForOrigin(id, "https://one.example").password)
            val forbidden = listOf(String(password), String(replacement), login.password)
            context.filesDir.walkTopDown().filter { it.isFile && it.length() < 32 * 1024 * 1024 }.forEach { file ->
                val text = file.readBytes().toString(Charsets.ISO_8859_1)
                forbidden.forEach { assertFalse("Secret must not be stored in plaintext", text.contains(it)) }
            }
        } finally { vault.lock(); second.lock(); password.fill('\u0000'); replacement.fill('\u0000'); wrong.fill('\u0000') }
    }

    @Test fun test06NormalWorkspacePreparedForProcessRestart() {
        val marker = "restart-marker-" + UUID.randomUUID().toString()
        val url = fixture.url("/restart/$marker")
        address(url)
        waitText("Mouse process restart fixture")
        val prefs = context.getSharedPreferences("mouse-home-preferences", 0)
        val profile = requireNotNull(prefs.getString("profile", null))
        val file = File(context.filesDir, "home/$profile.json")
        eventually("Current normal URL must be persisted in the active window before process death") {
            runCatching {
                val saved = JSONObject(file.readText())
                val windows = saved.getJSONArray("windows")
                (0 until windows.length()).any { index ->
                    val window = windows.getJSONObject(index)
                    window.getString("id") == saved.getString("activeWindow") && window.getString("url") == url
                }
            }.getOrDefault(false)
        }
        val snapshot = JSONObject(file.readText())
        assertTrue(snapshot.getJSONArray("windows").length() >= 2)
        File(evidence, "restart-expectation.json").writeText(JSONObject()
            .put("profile", profile).put("url", url)
            .put("activeWindow", snapshot.getString("activeWindow"))
            .put("windows", snapshot.getJSONArray("windows"))
            .put("theme", prefs.getString("theme", null)).toString())
        screenshot("10-before-process-restart")
    }

    companion object { private val fixture = Fixture() }
    private class Fixture {
        private val server = ServerSocket(0)
        private val pool = Executors.newCachedThreadPool()
        private val counts = ConcurrentHashMap<String, Int>()
        private val popupEvents = JSONArray()
        val probes = ConcurrentHashMap<String, String>()
        @Volatile var privateMarker = ""
        init { pool.execute { while (!server.isClosed) try {
            val peer = server.accept()
            pool.execute {
                // Browsing can preconnect and then abandon an idle socket, or
                // cancel a response during navigation. Close those peers normally.
                try { reply(peer) } catch (_: java.io.IOException) { /* peer.use already closes it. */ }
            }
        } catch (_: java.io.IOException) { break } } }
        fun url(path: String) = "http://127.0.0.1:${server.localPort}$path"
        fun count(path: String) = counts[path] ?: 0
        fun clearCounts() { counts.clear() }
        fun popupDiagnostics(): JSONArray = synchronized(popupEvents) { JSONArray(popupEvents.toString()) }
        private fun reply(peer: Socket) = peer.use { socket ->
            socket.soTimeout = 5000
            val input = socket.getInputStream().bufferedReader(Charsets.US_ASCII)
            val request = input.readLine() ?: return@use
            val target = request.split(' ').getOrNull(1) ?: return@use
            val headers = StringBuilder()
            while (headers.length < 8192) { val line = input.readLine() ?: break; if (line.isEmpty()) break; headers.append(line).append('\n') }
            val path = target.substringBefore('?')
            counts.merge(path, 1, Int::plus)
            if (path == "/probe") {
                val query = target.substringAfter('?', "")
                val phase = if (query.contains("phase=private")) "private" else "normal"
                probes[phase] = query + " " + headers
            }
            if (path == "/popup-observe" && target.length <= 2048) runCatching {
                val data = Uri.parse(url(target)).getQueryParameter("data") ?: return@runCatching
                val value = JSONObject(data)
                require(value.keys().asSequence().toSet() == setOf("event", "focused", "visibility", "ready", "elapsedMs"))
                require(value.getString("event") in setOf("document-close", "animation-frame", "focus", "blur", "visibilitychange", "settled", "late"))
                require(value.get("focused") is Boolean && value.getString("visibility") in setOf("visible", "hidden"))
                require(value.getString("ready") in setOf("loading", "interactive", "complete") && value.getLong("elapsedMs") in 0L..60000L)
                synchronized(popupEvents) {
                    if (popupEvents.length() < 16) popupEvents.put(value.put("observedUptimeMs", SystemClock.elapsedRealtime()))
                }
            }
            val script = when {
                path == "/allowed.js" -> "document.getElementById('allowed').textContent='Allowed script ran';"
                path == "/ads/slideup.js" -> "document.body.dataset.ad='unexpected';"
                else -> null
            }
            val content = script ?: when {
                path == "/one" -> page("Mouse fixture first page", "<a href='/two'>Second page</a>")
                path == "/two" -> page("Mouse fixture second page", "<a href='/one'>First page</a>")
                path == "/popup" -> popupPage()
                path == "/filter" -> page("Mouse filter fixture", "<p id='allowed'>Waiting for control script</p><script src='/allowed.js'></script><script src='/ads/slideup.js'></script><video muted autoplay src='/ads/advert.mp4'></video>")
                path.startsWith("/private/") -> page("Mouse private fixture", "<script>document.cookie='mouse_private=$privateMarker; Path=/';localStorage.setItem('mouse_private','$privateMarker');fetch('/probe?phase=private&value='+localStorage.getItem('mouse_private'));</script>")
                path == "/check-normal" -> page("Mouse normal fixture", "<script>fetch('/probe?phase=normal&value='+localStorage.getItem('mouse_private'));</script>")
                path.startsWith("/restart/") -> page("Mouse process restart fixture", "<p>Normal windows must survive a full process restart.</p>")
                else -> "ok"
            }
            val data = content.toByteArray(Charsets.UTF_8)
            val type = if (script != null) "application/javascript" else "text/html; charset=utf-8"
            val out = socket.getOutputStream()
            out.write("HTTP/1.1 200 OK\r\nContent-Type: $type\r\nContent-Length: ${data.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII)); out.write(data); out.flush()
        }
        private fun popupPage(): String {
            val document = "<!doctype html><meta name=viewport content=width=device-width><title>Mouse popup document</title><h1>Mouse popup document</h1><a href=${url("/two")}>Continue popup</a>"
            val script = """
                const child=window.open('about:blank','_blank');if(child){
                  child.document.write(${JSONObject.quote(document)});child.document.close();
                  const observed=child.document,started=Date.now();let samples=0;
                  const report=event=>{try{if(samples>=16||child.closed||child.document!==observed)return;samples++;
                    const data={event,focused:observed.hasFocus(),visibility:observed.visibilityState,ready:observed.readyState,elapsedMs:Date.now()-started};
                    fetch('${url("/popup-observe")}?data='+encodeURIComponent(JSON.stringify(data))).catch(()=>{});
                  }catch{}};
                  child.addEventListener('focus',()=>report('focus'));child.addEventListener('blur',()=>report('blur'));
                  observed.addEventListener('visibilitychange',()=>report('visibilitychange'));
                  report('document-close');child.requestAnimationFrame(()=>report('animation-frame'));
                  child.setTimeout(()=>report('settled'),1000);child.setTimeout(()=>report('late'),10000);
                }
            """.trimIndent()
            return page("Mouse popup opener", "<button onclick=\"${script.replace("&", "&amp;").replace("\"", "&quot;")}\">Open test window</button>")
        }
        private fun page(title: String, body: String) = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'><title>$title</title></head><body style='font:22px sans-serif;padding:18px'><h1>$title</h1>$body</body></html>"
    }
}
