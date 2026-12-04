package black.mouse.home

import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.WindowManager
import android.view.inspector.WindowInspector
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.model.HomeRoom
import black.mouse.home.model.SearchEngines
import black.mouse.home.ui.GlassDiagnostics
import black.mouse.home.ui.stateRoomName
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/** Installed native UI and real Gecko SurfaceView pixels. No physical-device claim. */
@RunWith(AndroidJUnit4::class)
class HomeGlassNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private lateinit var activity: MainActivity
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
    private fun searchChoice(label: String) {
        repeat(14) {
            device.findObject(By.text(label))?.takeIf { it.isClickable || it.parent?.isClickable == true }?.let { it.click(); return }
            val scroll = device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                ?: error("Search choice not present: $label")
            scroll.scroll(Direction.DOWN, .6f); device.waitForIdle(200)
        }
        error("Search choice not reachable: $label")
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
        val facts = JSONObject().put("schema", "mouse-home60-glass/v1").put("fixture", true).put("physicalPhoneVerified", false)
        try {
            onMain { activity.controller.switchProfile(activity.home.newGuest()); activity.home.chooseLanguage("en") }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            val room = onMain { activity.home.activeRoomId }
            // An unrelated room verifies the visible counter cannot count the whole account.
            onMain { activity.home.addRoom("Separate room"); activity.home.newWindow(); activity.controller.selectRoom(room) }
            address(fixture.url)
            assertTrue(device.wait(Until.hasObject(By.text("Mouse glass fixture")), 30000))
            eventually("The address bar must receive the fixture site's actual favicon") { onMain { activity.controller.iconForUrl(fixture.url) != null } }
            val expected = onMain { activity.home.visibleWindows.size }
            assertTrue(onMain { activity.home.windows.size > expected })
            val themes = JSONArray()
            for (theme in listOf("light", "dark")) {
                val framesBeforeTheme = onMain { GlassDiagnostics.frames }
                onMain { activity.home.chooseTheme(theme) }
                eventually("The real bottom page pixels must be blurred") {
                    onMain { GlassDiagnostics.frames > framesBeforeTheme && GlassDiagnostics.sourceRoughness > 2 &&
                        GlassDiagnostics.blurredRoughness < GlassDiagnostics.sourceRoughness * .35 }
                }
                assertFalse("A page has no permanent Home header", device.hasObject(By.res("home_toolbar")))
                assertFalse(device.hasObject(By.res("home_watch_tv"))); assertFalse(device.hasObject(By.res("home_tv_remote")))
                val bar = node("home_address_bar").visibleBounds
                assertNotNull(node("home_address_favicon")); assertNotNull(node("home_site"))
                val countButton = node("home_windows")
                assertTrue("Window count belongs to the active room", countButton.text == expected.toString() || countButton.findObject(By.text(expected.toString())) != null)
                val pageBounds = onMain { requireNotNull(activity.controller.browserBounds()) }
                val contentSize = onMain { activity.window.decorView.width to activity.window.decorView.height }
                assertTrue("Page continues under the entire floating address bar", pageBounds.contains(bar))
                assertEquals("Page starts at the top of the window", 0, pageBounds.top)
                assertEquals("No toolbar crops the document height", contentSize.second, pageBounds.height())
                onMain {
                    assertEquals(android.graphics.Color.TRANSPARENT, activity.window.statusBarColor)
                    assertEquals(android.graphics.Color.TRANSPARENT, activity.window.navigationBarColor)
                    if (Build.VERSION.SDK_INT >= 29) assertFalse(activity.window.isNavigationBarContrastEnforced)
                    assertTrue(GlassDiagnostics.maxSamplePixels <= 384 * 192)
                }
                assertTrue(device.takeScreenshot(File(evidence, "home60-page-$theme.png")))
                val observation = onMain { JSONObject().put("sourceRoughness", GlassDiagnostics.sourceRoughness)
                    .put("blurredRoughness", GlassDiagnostics.blurredRoughness).put("samplePixels", GlassDiagnostics.lastBlurredPixels)
                    .put("maxSamplePixels", GlassDiagnostics.maxSamplePixels).put("frames", GlassDiagnostics.frames)
                    .put("framesBeforeTheme", framesBeforeTheme) }
                click("home_windows")
                val sheet = node("home_sheet").visibleBounds
                assertNotNull(node("home_toolbar")); assertTrue(sheet.top < bar.top && sheet.bottom > bar.top)
                assertTrue(device.takeScreenshot(File(evidence, "home60-drawer-$theme.png")))
                click("panel_close")
                assertTrue(device.wait(Until.gone(By.res("home_toolbar")), 15000))
                themes.put(observation.put("theme", theme).put("pageBounds", bounds(pageBounds)).put("addressBounds", bounds(bar))
                    .put("drawerBounds", bounds(sheet)).put("roomWindows", expected).put("accountWindows", onMain { activity.home.windows.size })
                    .put("pageEdgeToEdge", true).put("systemBarsTransparent", true).put("homeMenuHidden", true)
                    .put("tvPageControlsAbsent", true).put("addressFaviconVisible", true).put("roomCountMatches", true)
                    .put("drawerOpensUpward", true).put("blurPixelsVerified", true))
            }
            facts.put("themes", themes)
            // New default captions are a presentation alias, never a data migration.
            onMain {
                assertEquals("Room 3", stateRoomName(activity.home, HomeRoom("desk-3", "Стол 3")))
                assertEquals("My named desk", stateRoomName(activity.home, HomeRoom("desk-3", "My named desk")))
                assertEquals("Стол 3", stateRoomName(activity.home, HomeRoom("custom-id", "Стол 3")))
            }
            click("home_menu"); click("home_settings")
            for ((id, label) in SearchEngines.choices(false)) {
                click("search_engine"); searchChoice(label)
                eventually("Visible search selection must use $id") { onMain { activity.home.searchEngine == id } }
            }
            assertEquals(12, SearchEngines.choices(false).size)
            facts.put("searchCatalogVerified", true).put("searchProviderCount", 12)
            click("panel_close"); click("home_menu"); click("home_account")
            val password = node("account_password")
            val input = if (password.className == "android.widget.EditText") password else requireNotNull(password.findObject(By.clazz("android.widget.EditText")))
            val dummy = "Mouse-glass-test-123"
            input.text = dummy
            assertNotNull(device.findObject(By.desc("Show password")))
            click("account_password_toggle")
            assertTrue(device.wait(Until.hasObject(By.text(dummy)), 5000))
            assertNotNull(device.findObject(By.desc("Hide password")))
            device.pressHome(); device.waitForIdle(500)
            context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
            assertTrue("A backgrounded password must be masked again", device.wait(Until.hasObject(By.desc("Show password")), 15000))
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
            // No screenshot of the account field, even with a synthetic password.
            device.pressBack(); device.pressBack()
            @Suppress("DEPRECATION")
            val manifest = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_ACTIVITIES or PackageManager.GET_SERVICES)
            assertTrue(manifest.activities.orEmpty().none { it.name.contains(".port.") })
            assertTrue(manifest.services.orEmpty().none { it.name.contains(".port.") })
            facts.put("portComponentsAbsent", true).put("passed", true)
            File(evidence, "home60-glass.json").writeText(facts.toString(2))
        } catch (error: Throwable) {
            File(evidence, "home60-glass-failed.json").writeText(facts.put("passed", false).put("errorType", error.javaClass.simpleName).toString(2))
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

    private class GlassPage {
        private val socket = ServerSocket(0)
        private val workers = Executors.newCachedThreadPool()
        val url get() = "http://127.0.0.1:${socket.localPort}/glass"
        init {
            workers.execute { while (!socket.isClosed) try {
                val client = socket.accept(); workers.execute { try { client.use { connection ->
                    connection.soTimeout = 5000
                    val input = connection.getInputStream().bufferedReader(Charsets.US_ASCII)
                    val request = input.readLine() ?: return@use
                    var count = 0; while (count++ < 100 && !input.readLine().isNullOrEmpty()) { }
                    val page = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><title>Mouse glass fixture</title><link rel='icon' type='image/png' href='/icon.png'>" +
                        "<style>html,body{margin:0;min-height:100%;background:repeating-linear-gradient(90deg,#f11 0 8px,#11f 8px 16px)}h1{margin:70px 12px;background:white;color:black;font:20px sans-serif}</style><h1>Mouse glass fixture</h1>"
                    val image = request.split(' ').getOrNull(1) == "/icon.png"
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
