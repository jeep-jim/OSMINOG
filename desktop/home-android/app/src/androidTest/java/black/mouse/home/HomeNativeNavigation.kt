package black.mouse.home

import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertTrue

/** Android-test-only navigation. Onboarding is completed using its visible owner controls. */
object HomeNativeNavigation {
    fun action(device: UiDevice, tag: String, timeout: Long = 15000): UiObject2 {
        val headerActions = setOf("home_menu", "home_burrow", "home_quick_flash", "home_quick_tv", "home_quick_theme", "home_toolbar")
        if (tag in headerActions && !device.hasObject(By.res(tag))) {
            val drawer = device.wait(Until.findObject(By.res("home_windows")), timeout)
                ?: error("The page window count is required to reveal Home management")
            drawer.click(); device.waitForIdle(1000)
        }
        if (tag == "home_back" || tag == "menu_reload") {
            if (!device.hasObject(By.res(if (tag == "home_back") "menu_back" else tag))) {
                action(device, "home_menu", timeout).click(); device.waitForIdle(1000)
            }
            return device.wait(Until.findObject(By.res(if (tag == "home_back") "menu_back" else tag)), timeout)
                ?: error("Visible navigation action is missing: $tag")
        }
        // The reference overview has five header actions. Its window manager is
        // reached through the visible Mouse menu; a live page also has a direct button.
        if (tag == "home_windows" && !device.hasObject(By.res(tag))) {
            val menu = device.wait(Until.findObject(By.res("home_menu")), timeout)
                ?: error("Visible Mouse menu is required to reach the window manager")
            menu.click()
            device.waitForIdle(1000)
        }
        val scrollingActions = setOf("home_downloads", "home_flash", "home_tv", "home_apps", "home_passwords",
            "home_bookmarks", "home_history", "home_sync", "home_customize", "home_rooms", "home_settings")
        if (tag in scrollingActions) {
            assertTrue("The native menu or settings sheet must open before finding $tag", device.wait(Until.hasObject(By.res("home_sheet")), timeout))
            device.waitForIdle(1000)
            repeat(8) {
                device.findObject(By.res(tag))?.takeIf { it.visibleBounds.width() > 0 && it.visibleBounds.height() > 0 }?.let { return it }
                val scroll = device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                    ?: error("The visible menu must scroll to $tag")
                scroll.scroll(Direction.DOWN, .6f)
                device.waitForIdle(1000)
            }
        }
        return device.wait(Until.findObject(By.res(tag)), timeout) ?: error("Visible native control missing: $tag")
    }

    fun completeWelcomeIfShown(device: UiDevice) {
        assertTrue("The app must show its welcome, browsing, or recovery surface", device.wait(Until.hasObject(
            By.res(Regex("^(welcome_screen|home_address|home_locked_restore|avatar_picker)$").toPattern())), 30000))
        if (device.hasObject(By.res("welcome_screen"))) {
            action(device, "welcome_language_en").click()
            assertTrue("A real language choice must be selected", device.wait(Until.hasObject(By.res("welcome_language_en").checked(true)), 15000))
            continueAction(device, "welcome_continue").click()
        }
        if (device.hasObject(By.res("home_locked_restore"))) return
        skipAvatarChoiceIfShown(device)
        assertTrue("The explicit welcome action must open the browser", device.wait(Until.hasObject(By.res("home_address")), 30000))
    }

    fun skipAvatarChoiceIfShown(device: UiDevice) {
        assertTrue("The app must show the optional avatar choice or browser", device.wait(Until.hasObject(
            By.res(Regex("^(home_address|avatar_picker)$").toPattern())), 30000))
        // The profile-specific offer loads packaged metadata off the UI thread.
        // Wait for that bounded UI decision before navigating the retained tests.
        device.waitForIdle(1000)
        if (device.wait(Until.hasObject(By.res("avatar_picker")), 2500)) {
            action(device, "avatar_skip").click()
            assertTrue("A real Skip action closes the optional choice", device.wait(Until.gone(By.res("avatar_picker")), 15000))
        }
    }

    fun continueAction(device: UiDevice, tag: String): UiObject2 {
        repeat(4) {
            device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
            val scroll = device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                ?: error("Welcome action is not visible or scrollable: $tag")
            scroll.scroll(Direction.DOWN, .7f)
            device.waitForIdle(1000)
        }
        return action(device, tag)
    }
}
