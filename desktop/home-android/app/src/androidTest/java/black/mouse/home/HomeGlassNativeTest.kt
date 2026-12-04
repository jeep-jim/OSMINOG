package black.mouse.home

import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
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
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import black.mouse.home.model.HomeRoom
import black.mouse.home.model.SearchEngines
import black.mouse.home.engine.HomeIconDecoder
import black.mouse.home.ui.GlassDiagnostics
import black.mouse.home.ui.stateRoomName
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.io.ByteArrayOutputStream
import java.net.ServerSocket
import java.net.URL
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
            for (theme in listOf("light", "dark")) {
                phase = "http-$theme-blur"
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
                assertNull("The HTTP fixture must not acquire a cached network icon", onMain { activity.controller.iconForUrl(fixture.url) })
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
                phase = "http-$theme-drawer"
                click("home_windows")
                val sheet = node("home_sheet").visibleBounds
                assertNotNull(node("home_toolbar")); assertTrue(sheet.top < bar.top && sheet.bottom > bar.top)
                assertTrue(device.takeScreenshot(File(evidence, "home60-drawer-$theme.png")))
                click("panel_close")
                assertTrue(device.wait(Until.gone(By.res("home_toolbar")), 15000))
                themes.put(observation.put("theme", theme).put("pageBounds", bounds(pageBounds)).put("addressBounds", bounds(bar))
                    .put("drawerBounds", bounds(sheet)).put("roomWindows", expected).put("accountWindows", onMain { activity.home.windows.size })
                    .put("pageEdgeToEdge", true).put("systemBarsTransparent", true).put("homeMenuHidden", true)
                    .put("tvPageControlsAbsent", true).put("addressIconVisible", true).put("iconKind", "fallback")
                    .put("httpIconUnavailable", true).put("pageUrl", fixture.url).put("roomCountMatches", true)
                    .put("drawerOpensUpward", true).put("blurPixelsVerified", true))
            }
            facts.put("themes", themes)
            facts.put("httpsFaviconProof", verifyHttpsFavicon())
            phase = "room-captions"
            // New default captions are a presentation alias, never a data migration.
            onMain {
                assertEquals("Room 3", stateRoomName(activity.home, HomeRoom("desk-3", "Стол 3")))
                assertEquals("My named desk", stateRoomName(activity.home, HomeRoom("desk-3", "My named desk")))
                assertEquals("Стол 3", stateRoomName(activity.home, HomeRoom("custom-id", "Стол 3")))
            }
            phase = "search-providers"
            click("home_menu"); click("home_settings")
            for ((id, label) in SearchEngines.choices(false)) {
                click("search_engine"); searchChoice(label)
                eventually("Visible search selection must use $id") { onMain { activity.home.searchEngine == id } }
            }
            assertEquals(12, SearchEngines.choices(false).size)
            facts.put("searchCatalogVerified", true).put("searchProviderCount", 12)
            phase = "account-password"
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
            phase = "removed-components"
            @Suppress("DEPRECATION")
            val manifest = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_ACTIVITIES or PackageManager.GET_SERVICES)
            assertTrue(manifest.activities.orEmpty().none { it.name.contains(".port.") })
            assertTrue(manifest.services.orEmpty().none { it.name.contains(".port.") })
            facts.put("portComponentsAbsent", true).put("passed", true)
            File(evidence, "home60-glass.json").writeText(facts.toString(2))
        } catch (error: Throwable) {
            recordFailureDiagnostics(facts, fixtureProfile, fixture.url)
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

    /** A real HTTPS document exercises the unmodified site's own /favicon.ico loader.
     * The high-contrast loopback document stays HTTP and therefore shows a fallback.
     * No bitmap is inserted into the controller, and no TLS verifier is replaced.
     */
    private fun verifyHttpsFavicon(): JSONObject {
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
            File(evidence, "home60-favicon-network.ico").writeBytes(bytes)
            File(evidence, "home60-favicon-bitmap.argb").writeBytes(argb)
            val observations = JSONArray()
            for (theme in listOf("light", "dark")) {
                phase = "https-$theme-icon-render"
                onMain { activity.home.chooseTheme(theme) }
                device.waitForIdle(1000)
                instrumentation.waitForIdleSync()
                awaitCommittedFrame()
                val currentUrl = onMain { activity.home.current?.url }
                assertEquals(pageUrl, currentUrl)
                assertTrue(onMain { activity.controller.currentStatus.secure })
                val favicon = node("home_address_favicon").visibleBounds
                val page = onMain { requireNotNull(activity.controller.browserBounds()) }
                assertTrue("The visible HTTPS favicon must lie on the page's floating controls", page.contains(favicon))
                val name = "home60-favicon-$theme.png"
                val file = File(evidence, name)
                assertTrue(device.takeScreenshot(file))
                observations.put(measureDrawnFavicon(file, favicon, expected)
                    .put("theme", theme).put("currentUrl", currentUrl).put("securePage", true)
                    .put("frameCommitted", true)
                    .put("pageBounds", bounds(page)).put("faviconBounds", bounds(favicon)).put("screenshot", name))
            }
            return JSONObject().put("pageUrl", pageUrl).put("currentUrl", onMain { activity.home.current?.url })
                .put("iconUrl", iconUrl).put("httpStatus", 200).put("mime", mime)
                .put("networkBytes", bytes.size).put("networkSha256", sha256(bytes))
                .put("bitmapWidth", actual.width).put("bitmapHeight", actual.height).put("bitmapPixelsSha256", sha256(argb))
                .put("bitmapMatchesNetworkIcon", true).put("securePage", true).put("redirectsFollowed", false)
                .put("observations", observations)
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
        assertTrue("The actual Compose foreground must commit before the favicon screenshot", rendered)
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

    /** Failure metadata never contains text, URLs, passwords or captured bitmap bytes.
     * A diagnostic screenshot is allowed only on the two known non-private fixture
     * pages, before account UI, with the ordinary focused window unprotected.
     */
    private fun recordFailureDiagnostics(facts: JSONObject, fixtureProfile: String?, fixtureUrl: String) {
        val diagnostic = runCatching { onMain {
            val browser = activity.controller.visibleBrowserView()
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
        } }.getOrElse { JSONObject().put("phase", phase).put("collectionErrorType", it.javaClass.simpleName) }
        runCatching { device.findObject(By.res("home_address"))?.let {
            diagnostic.put("addressFocused", it.isFocused).put("addressBounds", bounds(it.visibleBounds))
        } }
        facts.put("failureDiagnostics", diagnostic)
        val mayCapture = runCatching { onMain {
            (phase.startsWith("http-") || phase.startsWith("https-")) && fixtureProfile != null &&
                activity.home.profileKey == fixtureProfile && !activity.home.privateMode && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                activity.home.current?.url in setOf(fixtureUrl, "https://www.google.com/robots.txt")
        } }.getOrDefault(false)
        if (mayCapture) runCatching {
            if (device.takeScreenshot(File(evidence, "home60-glass-failure.png"))) diagnostic.put("screenshot", "home60-glass-failure.png")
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
                    val page = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><title>Mouse glass fixture</title><link rel='icon' type='image/png' href='/favicon.ico'>" +
                        "<style>html,body{margin:0;min-height:100%;background:repeating-linear-gradient(90deg,#f11 0 8px,#11f 8px 16px)}h1{margin:70px 12px;background:white;color:black;font:20px sans-serif}</style><h1>Mouse glass fixture</h1>"
                    val image = request.split(' ').getOrNull(1) == "/favicon.ico"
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
