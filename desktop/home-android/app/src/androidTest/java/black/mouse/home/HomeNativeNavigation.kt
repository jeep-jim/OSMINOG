package black.mouse.home

import android.os.Build
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.SearchCondition
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertTrue

/** Android-test-only navigation. Onboarding is completed using its visible owner controls. */
object HomeNativeNavigation {
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val packageName get() = instrumentation.targetContext.packageName
    private fun tagged(tag: String) = By.pkg(packageName).res(tag)

    /** A Compose test rule owns a virtual frame clock. Its caller must pump it
     * on every poll, including while background restoration/metadata completes.
     * Clearing the public accessibility cache observes the resulting real tree.
     */
    private fun refresh(settle: () -> Unit) {
        settle()
        if (Build.VERSION.SDK_INT >= 34) {
            assertTrue("The current native navigation tree must be readable", instrumentation.uiAutomation.clearCache())
        }
    }
    /** Pinned UiAutomator 2.3.0 otherwise adds its default idle wait to each
     * lookup/property read. The caller's deadline owns these observations;
     * explicit Compose settling and explicit waitForIdle(timeout) remain intact.
     */
    private fun <T> withoutImplicitIdle(block: () -> T): T {
        val configurator = Configurator.getInstance()
        val original = configurator.getWaitForIdleTimeout()
        configurator.setWaitForIdleTimeout(0L)
        return try { block() } finally { configurator.setWaitForIdleTimeout(original) }
    }
    private fun until(deadline: Long, settle: () -> Unit, condition: () -> Boolean): Boolean {
        while (SystemClock.elapsedRealtime() < deadline) {
            refresh(settle)
            if (SystemClock.elapsedRealtime() >= deadline) break
            if (withoutImplicitIdle(condition) && SystemClock.elapsedRealtime() < deadline) return true
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        return false
    }
    fun await(device: UiDevice, condition: SearchCondition<Boolean>, timeout: Long,
              settle: () -> Unit = {}): Boolean = until(SystemClock.elapsedRealtime() + timeout, settle) {
        // The public zero-timeout API samples exactly once in pinned 2.3.0;
        // SearchCondition.apply exposes its package-private Searchable type.
        device.wait(condition, 0L) == true
    }
    private fun find(device: UiDevice, selector: BySelector, deadline: Long, settle: () -> Unit): UiObject2? {
        var found: UiObject2? = null
        if (until(deadline, settle) { found = device.findObject(selector); found != null }) return found
        found?.recycle()
        return null
    }
    private fun mainWindowFocused(): Boolean {
        var focused = false
        instrumentation.runOnMainSync {
            val activity = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
            focused = activity != null && !activity.isFinishing && !activity.isDestroyed &&
                activity.window.decorView.isShown && activity.window.decorView.hasWindowFocus()
        }
        return focused
    }

    fun action(device: UiDevice, tag: String, timeout: Long = 15000, settle: () -> Unit = {}): UiObject2 =
        withoutImplicitIdle { actionObserved(device, tag, timeout, settle) }

    private fun actionObserved(device: UiDevice, tag: String, timeout: Long, settle: () -> Unit): UiObject2 {
        val deadline = SystemClock.elapsedRealtime() + timeout
        refresh(settle)
        check(SystemClock.elapsedRealtime() < deadline) { "Visible navigation action missed its deadline: $tag" }
        val headerActions = setOf("home_menu", "home_burrow", "home_quick_flash", "home_quick_tv", "home_quick_theme", "home_toolbar")
        if (tag in headerActions) {
            // Closing a sheet may expose Home after the first observation. Keep
            // observing both real routes within the same deadline, preferring
            // the requested header; an overview has no page window-count button.
            var header: UiObject2? = null
            var drawer: UiObject2? = null
            val routeReady = until(deadline, settle) {
                header = device.findObject(tagged(tag))
                drawer = if (header == null) device.findObject(tagged("home_windows")) else null
                header != null || drawer != null
            }
            if (!routeReady) {
                header?.recycle(); drawer?.recycle()
                error("Neither the visible header $tag nor the page window count appeared before the navigation deadline")
            }
            header?.let { return it }
            requireNotNull(drawer).click(); device.waitForIdle(1000)
            refresh(settle)
        }
        if (tag == "home_back" || tag == "menu_reload") {
            if (!device.hasObject(tagged(if (tag == "home_back") "menu_back" else tag))) {
                action(device, "home_menu", (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0), settle).click()
                device.waitForIdle(1000)
            }
            return find(device, tagged(if (tag == "home_back") "menu_back" else tag), deadline, settle)
                ?: error("Visible navigation action is missing: $tag")
        }
        // The reference overview has five header actions. Its window manager is
        // reached through the visible Mouse menu; a live page also has a direct button.
        if (tag == "home_windows" && !device.hasObject(tagged(tag))) {
            val menu = find(device, tagged("home_menu"), deadline, settle)
                ?: error("Visible Mouse menu is required to reach the window manager")
            menu.click()
            device.waitForIdle(1000)
        }
        val scrollingActions = setOf("home_downloads", "home_flash", "home_tv", "home_apps", "home_passwords",
            "home_bookmarks", "home_history", "home_sync", "home_customize", "home_rooms", "home_settings")
        if (tag in scrollingActions) {
            refresh(settle)
            check(SystemClock.elapsedRealtime() < deadline) { "Visible navigation action missed its deadline: $tag" }
            // Android61 also exposes Settings directly in the Home bottom row.
            device.findObject(tagged(tag))?.takeIf { it.visibleBounds.width() > 0 && it.visibleBounds.height() > 0 }?.let { return it }
            assertTrue("The native menu or settings sheet must open before finding $tag",
                until(deadline, settle) { device.hasObject(tagged("home_sheet")) })
            device.waitForIdle(1000)
            repeat(8) {
                refresh(settle)
                check(SystemClock.elapsedRealtime() < deadline) { "Visible navigation action missed its deadline: $tag" }
                device.findObject(tagged(tag))?.takeIf { it.visibleBounds.width() > 0 && it.visibleBounds.height() > 0 }?.let { return it }
                val scroll = device.findObjects(By.pkg(packageName).scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                    ?: error("The visible menu must scroll to $tag")
                scroll.scroll(Direction.DOWN, .6f)
                device.waitForIdle(1000)
            }
        }
        return find(device, tagged(tag), deadline, settle) ?: error("Visible native control missing: $tag")
    }

    fun completeWelcomeIfShown(device: UiDevice, settle: () -> Unit = {}) {
        assertTrue("The app must show its welcome, browsing, or recovery surface", await(device, Until.hasObject(
            By.pkg(packageName).res(Regex("^(welcome_screen|home_address|home_locked_restore|avatar_picker)$").toPattern())), 30000, settle))
        if (device.hasObject(tagged("welcome_screen"))) {
            action(device, "welcome_language_en", settle = settle).click()
            assertTrue("A real language choice must be selected", await(device, Until.hasObject(tagged("welcome_language_en").checked(true)), 15000, settle))
            continueAction(device, "welcome_continue", settle).click()
        }
        refresh(settle)
        if (device.hasObject(tagged("home_locked_restore"))) return
        skipAvatarChoiceIfShown(device, settle)
        assertTrue("The explicit welcome action must open the browser in its focused main window",
            until(SystemClock.elapsedRealtime() + 30000, settle) { device.hasObject(tagged("home_address")) && mainWindowFocused() })
    }

    fun skipAvatarChoiceIfShown(device: UiDevice, settle: () -> Unit = {}) {
        assertTrue("The app must show the optional avatar choice or browser", await(device, Until.hasObject(
            By.pkg(packageName).res(Regex("^(home_address|avatar_picker)$").toPattern())), 30000, settle))
        // The profile-specific offer loads packaged metadata off the UI thread.
        // Wait for that bounded UI decision before navigating the retained tests.
        device.waitForIdle(1000)
        if (await(device, Until.hasObject(tagged("avatar_picker")), 2500, settle)) {
            action(device, "avatar_skip", settle = settle).click()
            assertTrue("A real Skip action closes the optional choice and returns focus to Home",
                until(SystemClock.elapsedRealtime() + 15000, settle) { !device.hasObject(tagged("avatar_picker")) && mainWindowFocused() })
        }
    }

    fun continueAction(device: UiDevice, tag: String, settle: () -> Unit = {}): UiObject2 {
        repeat(4) {
            refresh(settle)
            device.findObject(tagged(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
            val scroll = device.findObjects(By.pkg(packageName).scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                ?: error("Welcome action is not visible or scrollable: $tag")
            scroll.scroll(Direction.DOWN, .7f)
            device.waitForIdle(1000)
        }
        return action(device, tag, settle = settle)
    }
}
