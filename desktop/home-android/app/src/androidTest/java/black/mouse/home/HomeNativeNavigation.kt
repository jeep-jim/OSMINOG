package black.mouse.home

import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertTrue

/** Android-test-only navigation. Onboarding is completed using its visible owner controls. */
object HomeNativeNavigation {
    fun action(device: UiDevice, tag: String, timeout: Long = 15000): UiObject2 =
        device.wait(Until.findObject(By.res(tag)), timeout) ?: error("Visible native control missing: $tag")

    fun completeWelcomeIfShown(device: UiDevice) {
        assertTrue("The app must show its welcome, browsing, or recovery surface", device.wait(Until.hasObject(
            By.res(Regex("^(welcome_screen|home_address|home_locked_restore)$").toPattern())), 30000))
        if (!device.hasObject(By.res("welcome_screen"))) return
        action(device, "welcome_language_en").click()
        assertTrue("A real language choice must be selected", device.wait(Until.hasObject(By.res("welcome_language_en").checked(true)), 15000))
        continueAction(device, "welcome_continue").click()
        assertTrue("The explicit welcome action must open the browser", device.wait(Until.hasObject(By.res("home_address")), 30000))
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
