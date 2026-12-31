package black.mouse.home

import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.os.SystemClock
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.model.HomeLanguages
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import java.io.File
import java.util.UUID

/** Actual native welcome choices, preserved upgrade data and compact chrome geometry. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class HomeWelcomeNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val prefs get() = context.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    @get:Rule val failures = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            runCatching { capture("welcome-failed-${description.methodName}") }
        }
    }

    private fun launch(): MainActivity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
    private fun closeHome() {
        instrumentation.runOnMainSync {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().forEach { it.finish() }
        }
        instrumentation.waitForIdleSync()
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 30000
        while (!condition() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue(message, condition())
    }
    private fun click(tag: String) { HomeNativeNavigation.action(device, tag).click(); device.waitForIdle(1000) }
    private fun capture(name: String) {
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }
    private fun signature(state: HomeState) = state.windows.filterNot { it.privateMode }
        .map { "${it.id}\u0000${it.url}\u0000${it.title}" }.sorted()

    @Test fun test01LanguageChoicePreservesExistingHomeAndSurvivesRestart() {
        closeHome()
        // A pre-welcome installation has real saved workspace data. Only the onboarding
        // flag is reset; the test does not clear the account, cookies or profile files.
        val saved = HomeState(context)
        val marker = "Welcome upgrade fixture ${UUID.randomUUID()}"
        val window = saved.newWindow(false, HomeUrls.START)
        saved.updateWindow(window.id) { it.copy(title = marker) }
        saved.persist()
        val expected = signature(saved)
        val profile = saved.profileKey
        assertTrue(prefs.edit().remove("welcomeComplete").commit())
        val first = launch()
        assertTrue(device.wait(Until.hasObject(By.res("welcome_screen")), 30000))
        eventually("The preserved guest Home must finish account restoration") { first.accountReady && !first.startupLocked }
        assertFalse("No page may open before the owner's welcome choice", first.controller.ready)
        assertFalse(device.hasObject(By.res("home_address")))
        click("welcome_language_ru")
        assertTrue(device.wait(Until.hasObject(By.res("welcome_language_ru").checked(true)), 15000))
        capture("welcome-language-russian")
        HomeNativeNavigation.continueAction(device, "welcome_continue").click()
        HomeNativeNavigation.skipAvatarChoiceIfShown(device)
        assertTrue(device.wait(Until.hasObject(By.res("home_address")), 30000))
        assertEquals("ru", prefs.getString("language", null))
        assertTrue(prefs.getBoolean("welcomeComplete", false))
        assertEquals(profile, first.home.profileKey)
        assertEquals("The upgrade welcome must retain every existing normal window", expected, signature(first.home))
        assertEquals(72, HomeLanguages.catalog(context).size)
        assertEquals(HomeLanguages.translated, HomeLanguages.catalog(context).filter { it.available }.map { it.code }.toSet())
        closeHome()
        val restarted = launch()
        assertTrue(device.wait(Until.hasObject(By.res("home_address")), 30000))
        assertFalse("Completed welcome must not return on Activity recreation", device.hasObject(By.res("welcome_screen")))
        assertEquals("ru", restarted.home.language)
        assertEquals(expected, signature(restarted.home))
        capture("welcome-after-restart")
        File(evidence, "welcome-preservation.json").writeText(JSONObject().put("language", "ru")
            .put("explicitNativeChoice", true).put("welcomePersisted", true).put("normalWindowsPreserved", expected.size)
            .put("activityRestartVerified", true).put("languageCatalogCount", 72).toString())
    }

    @Test fun test02ReferenceHomeAndEdgeToEdgeRooms() {
        val activity = launch()
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Browser must restore before geometry is measured") { activity.accountReady && !activity.startupLocked }
        instrumentation.runOnMainSync { activity.controller.open(HomeUrls.START) }
        click("home_menu"); click("home_settings"); click("theme_light")
        assertTrue(device.wait(Until.hasObject(By.res("theme_light").checked(true)), 15000))
        device.pressBack()
        val toolbar = HomeNativeNavigation.action(device, "home_toolbar").visibleBounds
        val content = HomeNativeNavigation.action(device, "home_content").visibleBounds
        val burrow = HomeNativeNavigation.action(device, "home_burrow").visibleBounds
        val rooms = HomeNativeNavigation.action(device, "home_rooms_strip").visibleBounds
        val address = HomeNativeNavigation.action(device, "home_address_bar").visibleBounds
        val density = context.resources.displayMetrics.density
        var safeInsets = Insets.NONE
        var cutoutRects = emptyList<Rect>()
        instrumentation.runOnMainSync {
            val insets = requireNotNull(ViewCompat.getRootWindowInsets(activity.window.decorView))
            safeInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            cutoutRects = insets.displayCutout?.boundingRects?.map { Rect(it) }.orEmpty()
        }
        assertTrue("The five-icon header must preserve its compact labeled layout", toolbar.height() in (48f * density - 2).toInt()..(88f * density + 2).toInt())
        assertTrue("The header must start at the actual safe top inset without double padding",
            toolbar.top >= safeInsets.top && toolbar.top <= safeInsets.top + 1)
        assertTrue("The header must avoid side cutouts and system bars",
            toolbar.left >= safeInsets.left && toolbar.right <= device.displayWidth - safeInsets.right)
        assertTrue("No part of the header may overlap an actual display cutout",
            cutoutRects.none { Rect.intersects(toolbar, it) })
        assertTrue("Rooms must sit below the top icon row", rooms.top >= toolbar.bottom)
        assertTrue("The grid must start below the room selector", content.top >= rooms.bottom)
        assertTrue("The Home control must be centered in the top header", toolbar.contains(burrow))
        assertTrue("The Home control must preserve a 48dp touch target", burrow.height() >= 48f * density - 2)
        assertTrue("The address row must stay below the room content", address.top >= content.bottom)
        assertTrue("The address row must avoid system navigation", address.bottom <= device.displayHeight - safeInsets.bottom + 1)
        assertTrue("The address row must stay near the bottom safe edge", address.bottom >= device.displayHeight - safeInsets.bottom - 24f * density)
        capture("compact-home-light")
        HomeNativeNavigation.action(device, "home_burrow").longClick()
        // Material3's outer Surface semantics are measured before its slide translation
        // (native4: [0,0..650] although painted at y1750). The content node reports the
        // actual screen position, including the same full-width sides and bottom edge.
        val sheet = HomeNativeNavigation.action(device, "home_sheet").visibleBounds
        assertTrue("The Burrow sheet must reach the left screen edge", sheet.left <= 1)
        assertTrue("The Burrow sheet must reach the right screen edge", sheet.right >= device.displayWidth - 1)
        assertTrue("The Burrow sheet must reach the bottom content edge", sheet.bottom >= content.bottom)
        capture("compact-burrow-flush")
        device.pressBack()
        click("home_menu"); click("home_settings"); click("theme_dark")
        assertTrue(device.wait(Until.hasObject(By.res("theme_dark").checked(true)), 15000))
        SystemClock.sleep(500)
        capture("compact-settings-dark")
        device.pressBack()
        capture("compact-home-dark")
        File(evidence, "compact-geometry.json").writeText(JSONObject().put("density", density)
            .put("toolbarPx", toolbar.height()).put("toolbarDp", toolbar.height() / density)
            .put("toolbarTop", toolbar.top).put("toolbarLeft", toolbar.left).put("toolbarRight", toolbar.right)
            .put("safeInsets", JSONObject().put("top", safeInsets.top).put("left", safeInsets.left)
                .put("right", safeInsets.right).put("bottom", safeInsets.bottom))
            .put("displayCutoutRects", JSONArray(cutoutRects.map { JSONArray(listOf(it.left, it.top, it.right, it.bottom)) }))
            .put("contentTop", content.top).put("contentBottom", content.bottom)
            .put("schema", "mouse-home57-reference-geometry/v1")
            .put("burrowInsideHeader", true).put("roomsTop", rooms.top).put("roomsBottom", rooms.bottom)
            .put("addressTop", address.top).put("addressBottom", address.bottom)
            .put("sheetLeft", sheet.left).put("sheetRight", sheet.right)
            .put("screenWidth", device.displayWidth).put("screenHeight", device.displayHeight).put("sheetBottom", sheet.bottom).toString())
    }

    @Test fun test03WelcomeCanOpenMouseIdWithoutMakingItMandatory() {
        closeHome()
        assertTrue(prefs.edit().remove("welcomeComplete").commit())
        val activity = launch()
        assertTrue(device.wait(Until.hasObject(By.res("welcome_screen")), 30000))
        click("welcome_language_en")
        HomeNativeNavigation.continueAction(device, "welcome_sign_in").click()
        assertTrue("The welcome sign-in action must open the existing account form", device.wait(Until.hasObject(By.res("account_id")), 30000))
        assertTrue(prefs.getBoolean("welcomeComplete", false))
        assertEquals("en", activity.home.language)
        capture("welcome-optional-mouse-id")
        device.pressBack()
        HomeNativeNavigation.skipAvatarChoiceIfShown(device)
        assertTrue("The account form can be closed to browse without registering", device.wait(Until.hasObject(By.res("home_address")), 30000))
    }
}
