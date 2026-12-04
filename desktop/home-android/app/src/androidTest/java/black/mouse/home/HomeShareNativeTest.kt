package black.mouse.home

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.flash.HomeShareProvider
import black.mouse.home.flash.HomeShareProfile
import black.mouse.home.flash.FlashImageResource
import black.mouse.home.engine.HomeGeckoView
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs

/** Real Gecko pixels and real Android visibility/privacy. This is a provider gate, not an RTC session. */
@RunWith(AndroidJUnit4::class)
class HomeShareNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private lateinit var fixture: Pages
    private val profile get() = onMain { activity.home.profileKey }
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }

    @Before fun openRealBrowser() {
        device.wakeUp()
        onMain { HomeShareProvider.stop(); HomeShareProvider.clearPeer() }
        fixture = Pages()
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("The actual Home must restore an unlocked ordinary profile") {
            val current = resumedActivity()
            if (current != null && onMain { current.accountReady && !current.startupLocked && current.home.welcomeComplete }) {
                activity = current; true
            } else false
        }
    }

    @After fun finishOnlyThisFixture() {
        onMain {
            HomeShareProvider.stop(); HomeShareProvider.clearPeer()
            if (::activity.isInitialized && !activity.isDestroyed) {
                activity.home.windows.filter { it.url.startsWith(fixture.origin) }.map { it.id }.forEach(activity.controller::close)
                activity.finish()
            }
        }
        if (::fixture.isInitialized) fixture.close()
        device.wakeUp()
    }

    @Test fun capturesOnlyVisibleGeckoWindowAndDoesNotRecapturePeerOverlay() {
        val redWindow = openPage("red", newWindow = true)
        val grant = start()
        val first = readyFrame(grant)
        assertSolidPage(first, RED)
        val blueWindow = openPage("blue", newWindow = true)
        assertNotEquals(redWindow, blueWindow)
        assertSolidPage(readyFrame(grant), BLUE)
        onMain { activity.controller.select(redWindow) }
        waitPage("red")
        val selected = readyFrame(grant)
        assertSolidPage(selected, RED)

        val peer = encodedFrame(GREEN, 64, 96)
        assertTrue(runBlocking { HomeShareProvider.preview(profile, peer) }.getBoolean("ok"))
        assertTrue("A real native peer preview must be visible above Gecko", device.wait(Until.hasObject(By.res("home_peer_preview")), 10000))
        assertSolidPage(readyFrame(grant), RED)
        onMain {
            val preview = requireNotNull(HomeShareProvider.previewFor(profile))
            assertNearColor(preview.getPixel(32, 48), GREEN)
        }
        assertTrue(device.takeScreenshot(File(evidence, "home-share-visible-page-and-peer.png")))
        File(evidence, "home-share-native-capture.json").writeText(JSONObject()
            .put("fixture", true).put("providerOnly", true).put("realGeckoPixels", true)
            .put("visibleWindowSequence", JSONArray(listOf("red", "blue", "red")))
            .put("hiddenWindowExcluded", true).put("peerOverlayExcluded", true)
            .put("width", selected.getInt("width")).put("height", selected.getInt("height"))
            .put("maxFrameBytes", 131072).toString())

        assertTrue("A legacy grant must never accept a negotiated-frame budget",
            runCatching { runBlocking { HomeShareProvider.frame(profile, grant, 32768) } }.isFailure)
        val fastGrant = onMain { HomeShareProvider.start(profile, HomeShareProfile.LATEST).getString("grantId") }
        assertTrue(frame(grant).getBoolean("stopped"))
        val started = SystemClock.elapsedRealtime()
        val fast = readyFrame(fastGrant, 32768)
        val elapsed = SystemClock.elapsedRealtime() - started
        assertSolidPage(fast, RED, HomeShareProfile.LATEST, 32768)
        val fastBytes = Base64.decode(fast.getJSONArray("images").getJSONObject(0).getString("data"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING).size
        device.sleep()
        assertFalse("Negotiated capture still pauses when the real phone display is off", frame(fastGrant).getBoolean("ready"))
        device.wakeUp(); device.pressMenu(); bringHomeForward(); waitPage("red")
        assertSolidPage(readyFrame(fastGrant, 32768), RED, HomeShareProfile.LATEST, 32768)
        File(evidence, "home-share-native-performance.json").writeText(JSONObject().put("fixture", true).put("providerOnly", true)
            .put("physicalPhone", false).put("profile", HomeShareProfile.LATEST.json()).put("budgetBytes", 32768)
            .put("width", fast.getInt("width")).put("height", fast.getInt("height")).put("bytes", fastBytes)
            .put("captureObservedMs", elapsed).put("realGeckoPixels", true).put("legacyBudgetRejected", true)
            .put("displayOffCapturePaused", true).toString())
    }

    @Test fun panelFocusPrivateAndRevocationBlockCapture() {
        openPage("red", newWindow = true)
        val grantedProfile = profile
        val grant = start()
        assertSolidPage(readyFrame(grant), RED)
        HomeNativeNavigation.action(device, "home_menu").click()
        eventually("An actual native menu must hide the capture surface") { onMain { activity.visibleSharedBrowser() == null } }
        assertFalse(frame(grant).getBoolean("ready"))
        device.pressBack()
        waitPage("red")
        assertSolidPage(readyFrame(grant), RED)

        device.pressHome()
        eventually("Leaving Home must remove its real Android window focus") { onMain { !activity.window.decorView.hasWindowFocus() } }
        assertFalse(frame(grant).getBoolean("ready"))
        bringHomeForward()
        waitPage("red")
        assertSolidPage(readyFrame(grant), RED)

        // Start capture, then revoke in the same main-loop turn, before any
        // asynchronous Gecko capture/encode callback can publish its pixels.
        val revokedCapture = runBlocking {
            withContext(Dispatchers.Main) {
                val pending = async(start = CoroutineStart.UNDISPATCHED) { HomeShareProvider.frame(grantedProfile, grant) }
                HomeShareProvider.stop(grantedProfile)
                pending.await()
            }
        }
        assertFalse("Late Gecko capture callbacks must not outlive owner revocation", revokedCapture.getBoolean("ready"))
        assertTrue(frame(grant).getBoolean("stopped"))

        val secondGrant = start()
        assertNotEquals("Each explicit owner start must issue a fresh local capability", grant, secondGrant)
        assertSolidPage(readyFrame(secondGrant), RED)
        val transition = JSONObject().put("fixture", true).put("providerOnly", true)
        fun recordTransition(step: String) {
            transition.put(step, browserHostRecord())
            File(evidence, "home-share-private-transition.json").writeText(transition.toString())
        }
        recordTransition("normalBefore")
        onMain { activity.controller.open(fixture.url("blue"), newWindow = true, isPrivate = true) }
        eventually("Entering a real private window must immediately revoke local capture") {
            onMain { activity.home.privateMode && !HomeShareProvider.sharing }
        }
        val privateResult = frame(secondGrant)
        assertFalse(privateResult.getBoolean("ready")); assertTrue(privateResult.getBoolean("stopped"))
        val denied = runCatching { onMain { HomeShareProvider.start(grantedProfile) } }
        assertTrue("A fresh capture grant must also be refused while private", denied.isFailure)
        recordTransition("privateRequested")
        // Keep the immediate refusal assertions above. Also prove that the private
        // document has actually reached its own native host before closing it;
        // model-only entry/exit can otherwise occur within one Compose frame.
        waitPrivatePage("blue")
        assertTrue("The visible private document must come from the actual HTTP fixture", fixture.count("blue") > 0)
        assertNull("A fully rendered private page must still expose no sharing surface", onMain { activity.visibleSharedBrowser() })
        val renderedPrivate = frame(secondGrant)
        assertFalse(renderedPrivate.getBoolean("ready")); assertTrue(renderedPrivate.getBoolean("stopped"))
        recordTransition("privateVisible")
        assertTrue(device.takeScreenshot(File(evidence, "home-share-private-visible.png")))
        device.dumpWindowHierarchy(File(evidence, "home-share-private-visible.xml"))
        onMain { activity.controller.closePrivate() }
        recordTransition("normalRequested")
        waitPage("red")
        assertTrue("Returning to ordinary browsing must not revive old owner consent", frame(secondGrant).getBoolean("stopped"))
        recordTransition("normalVisible")
        assertTrue(device.takeScreenshot(File(evidence, "home-share-private-return.png")))
        device.dumpWindowHierarchy(File(evidence, "home-share-private-return.xml"))

        File(evidence, "home-share-native-permission.json").writeText(JSONObject()
            .put("fixture", true).put("providerOnly", true).put("nativePanelPaused", true)
            .put("realWindowFocusPaused", true).put("privateRevoked", true)
            .put("lateCaptureRevoked", true).put("oldGrantNotRevived", true).toString())
    }

    @Test fun peerFramesHaveStrictBoundsAndLateDecodeCannotReviveClearedPreview() {
        openPage("red", newWindow = true)
        val grantedProfile = profile
        val valid = encodedFrame(GREEN, 64, 96)
        val jpeg = Base64.decode(valid.getJSONArray("images").getJSONObject(0).getString("data"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        val dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(jpeg, Base64.NO_WRAP)
        for (address in listOf(dataUrl, dataUrl.trimEnd('='))) {
            val response = FlashImageResource.response(address, "GET", false)
            assertEquals("The packaged WebView must receive real decoded Home JPEG subresources", 200, response.statusCode)
            assertEquals("image/jpeg", response.mimeType)
            assertArrayEquals(jpeg, response.data.use { it.readBytes() })
        }
        var subresourcesRejected = 0
        fun rejectedResource(address: String, method: String = "GET", mainFrame: Boolean = false) {
            val response = FlashImageResource.response(address, method, mainFrame)
            assertEquals("An image allowance must never grant navigation, another scheme or unbounded decoding", 403, response.statusCode)
            assertEquals(0, response.data.use { it.readBytes() }.size)
            subresourcesRejected++
        }
        rejectedResource(dataUrl, mainFrame = true)
        rejectedResource(dataUrl, method = "POST")
        rejectedResource(dataUrl.replace("image/jpeg", "text/html"))
        rejectedResource(dataUrl.replace("image/jpeg", "image/svg+xml"))
        rejectedResource("https://untrusted.invalid/image.jpg")
        rejectedResource("data:image/jpeg;base64," + "A".repeat(174765))
        rejectedResource("data:image/jpeg;base64,AAAA")
        rejectedResource(dataUrl + "\n")
        val oversized = jpeg.clone()
        val sof = (0 until oversized.size - 9).first { (oversized[it].toInt() and 255) == 255 && (oversized[it + 1].toInt() and 255) in setOf(192, 193, 194) }
        oversized[sof + 7] = 0x27; oversized[sof + 8] = 0x10
        rejectedResource("data:image/jpeg;base64," + Base64.encodeToString(oversized, Base64.NO_WRAP))
        assertTrue(runBlocking { HomeShareProvider.preview(grantedProfile, valid) }.getBoolean("ok"))
        onMain { assertNearColor(requireNotNull(HomeShareProvider.previewFor(grantedProfile)).getPixel(32, 48), GREEN) }
        var refused = 0
        fun reject(value: JSONObject) {
            assertTrue("Untrusted peer geometry or bytes must be refused before presentation",
                runCatching { runBlocking { HomeShareProvider.preview(grantedProfile, value) } }.isFailure)
            refused++
        }
        fun copy() = JSONObject(valid.toString())
        reject(copy().put("width", 641))
        reject(copy().put("height", 961))
        reject(copy().put("width", 64.5))
        reject(copy().put("extra", true))
        reject(copy().put("images", JSONArray((0 until 13).map { valid.getJSONArray("images").getJSONObject(0) })))
        reject(copy().apply { getJSONArray("images").getJSONObject(0).put("x", 64) })
        reject(copy().apply { getJSONArray("images").getJSONObject(0).put("width", 63) })
        reject(copy().apply { getJSONArray("images").getJSONObject(0).put("data", "not-a-jpeg") })
        reject(copy().apply { getJSONArray("images").getJSONObject(0).put("data", "A".repeat(174764)) })

        val large = encodedFrame(GREEN, 900, 1200)
        reject(large)
        assertTrue(runBlocking { HomeShareProvider.preview(grantedProfile, large, HomeShareProfile.LATEST) }.getBoolean("ok"))
        onMain { assertEquals(900, requireNotNull(HomeShareProvider.previewFor(grantedProfile)).width) }
        val largeJpeg = Base64.decode(large.getJSONArray("images").getJSONObject(0).getString("data"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        val largeUrl = "data:image/jpeg;base64," + Base64.encodeToString(largeJpeg, Base64.NO_WRAP)
        assertEquals(403, FlashImageResource.response(largeUrl, "GET", false).statusCode)
        val allowedLarge = FlashImageResource.response(largeUrl, "GET", false, HomeShareProfile.LATEST)
        assertEquals(200, allowedLarge.statusCode); assertArrayEquals(largeJpeg, allowedLarge.data.use { it.readBytes() })
        val tooManyPixels = JSONObject(large.toString()).put("images", JSONArray((0 until 3).map { large.getJSONArray("images").getJSONObject(0) }))
        assertTrue("Negotiated overlays cannot exceed the exact bounded total decoded pixel area",
            runCatching { runBlocking { HomeShareProvider.preview(grantedProfile, tooManyPixels, HomeShareProfile.LATEST) } }.isFailure)

        // Hold this fixture's real decoder after the provider has captured its
        // permission ticket. A small JPEG can otherwise finish before async
        // suspends, which would correctly publish before clear rather than test
        // a late completion. No production dispatcher or decoder is replaced.
        val decodeEntered = CountDownLatch(1)
        val releaseDecode = CountDownLatch(1)
        val queuedFrame = object : JSONObject(valid.toString()) {
            override fun getJSONArray(name: String): JSONArray {
                val value = super.getJSONArray(name)
                if (name == "images") {
                    check(Looper.myLooper() != Looper.getMainLooper()) { "Fixture decoding must stay off the main thread" }
                    decodeEntered.countDown()
                    check(releaseDecode.await(10, TimeUnit.SECONDS)) { "Fixture decoder was not released" }
                }
                return value
            }
        }
        val cleared = runBlocking {
            val pending = async(Dispatchers.Main) { HomeShareProvider.preview(grantedProfile, queuedFrame) }
            try {
                assertTrue("The real decoder must enter before permission is revoked", decodeEntered.await(10, TimeUnit.SECONDS))
                assertFalse("The fixture holds an actual pending decode", pending.isCompleted)
                onMain {
                    HomeShareProvider.clearPeer(grantedProfile)
                    assertNull("Clear removes the previous preview before decoding resumes", HomeShareProvider.previewFor(grantedProfile))
                }
            } finally { releaseDecode.countDown() }
            withTimeout(10000) { pending.await() }
        }
        assertFalse("A decoded frame queued before clear must not reappear afterwards", cleared.getBoolean("ok"))
        onMain { assertNull(HomeShareProvider.previewFor(grantedProfile)) }
        assertTrue(runBlocking { HomeShareProvider.preview(grantedProfile, valid) }.getBoolean("ok"))
        assertTrue(runBlocking { HomeShareProvider.preview(grantedProfile, null) }.getBoolean("ok"))
        onMain { assertNull(HomeShareProvider.previewFor(grantedProfile)) }
        onMain { activity.controller.open(fixture.url("blue"), newWindow = true, isPrivate = true) }
        eventually("Private entry must clear remote as well as local frames") { onMain { activity.home.privateMode } }
        assertFalse(runBlocking { HomeShareProvider.preview(grantedProfile, valid) }.getBoolean("ok"))
        onMain { assertNull(HomeShareProvider.previewFor(grantedProfile)); activity.controller.closePrivate() }
        File(evidence, "home-share-native-preview-bounds.json").writeText(JSONObject()
            .put("fixture", true).put("providerOnly", true).put("rejectedInputs", refused)
            .put("actualJpegDecoded", true).put("lateDecodeRevoked", true).put("decoderHeldUntilClear", true)
            .put("explicitPauseClearsPreview", true).put("privatePreviewRefused", true)
            .put("jpegSubresourceAllowed", true).put("jpegNavigationDenied", true).put("rejectedSubresources", subresourcesRejected)
            .put("negotiatedLargeJpegDecoded", true).put("legacyLargeJpegRefused", true).put("negotiatedPixelAreaBound", true).toString())
    }

    private fun start(): String {
        val token = onMain { HomeShareProvider.start(activity.home.profileKey).getString("grantId") }
        eventually("Explicit sharing must bring the ordinary browser to the foreground") { onMain { activity.visibleSharedBrowser() != null } }
        return token
    }
    private fun frame(grant: String) = runBlocking { HomeShareProvider.frame(profile, grant) }
    private fun readyFrame(grant: String, budget: Int? = null): JSONObject {
        val deadline = SystemClock.elapsedRealtime() + 20000
        do {
            val result = runBlocking { HomeShareProvider.frame(profile, grant, budget) }
            if (result.optBoolean("ready")) return result
            assertFalse("Consent must remain valid while waiting for visible pixels", result.optBoolean("stopped"))
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        error("Real Gecko never produced a visible Home frame")
    }
    private fun openPage(name: String, newWindow: Boolean): String {
        onMain { activity.controller.open(fixture.url(name), newWindow = newWindow, isPrivate = false) }
        waitPage(name)
        return onMain { activity.home.activeWindowId }
    }
    private fun waitPage(name: String) {
        try {
            eventually("The selected fixture page must finish a real Gecko load with a visible surface") {
                onMain { activity.home.current?.url == fixture.url(name) && !activity.controller.currentStatus.loading &&
                    activity.controller.currentStatus.error == null && activity.visibleSharedBrowser() != null }
            }
            assertTrue("The selected document must be rendered, not merely remembered in window metadata",
                device.wait(Until.hasObject(By.textContains("Mouse share $name")), 20000))
        } catch (failure: AssertionError) {
            // Preserve the actual failing surface before @After releases its session.
            runCatching { capturePageFailure(name) }
            throw failure
        }
        device.waitForIdle(500)
    }
    private fun waitPrivatePage(name: String) {
        try {
            eventually("The private document must finish loading into its actual visible Gecko host") {
                onMain {
                    val view = activity.controller.visibleBrowserView()
                    activity.home.privateMode && activity.home.current?.url == fixture.url(name) && fixture.count(name) > 0 &&
                        !activity.controller.currentStatus.loading && activity.controller.currentStatus.error == null &&
                        view != null && view.isAttachedToWindow && view.isShown && view.width > 0 && view.height > 0 &&
                        view.session === activity.controller.activeSession && view.session?.settings?.usePrivateMode == true &&
                        activity.window.decorView.hasWindowFocus()
                }
            }
            assertTrue("The actual private document must expose its rendered fixture text before exit",
                device.wait(Until.hasObject(By.textContains("Mouse share $name")), 20000))
        } catch (failure: AssertionError) {
            runCatching { capturePageFailure(name) }
            throw failure
        }
        device.waitForIdle(500)
    }
    private fun browser(view: View): HomeGeckoView? {
        if (view is HomeGeckoView) return view
        if (view is ViewGroup) for (i in 0 until view.childCount) browser(view.getChildAt(i))?.let { return it }
        return null
    }
    private fun browserHostRecord(): JSONObject = onMain {
        val view = browser(activity.window.decorView)
        val session = view?.session
        JSONObject().put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
            .put("viewIdentity", view?.let(System::identityHashCode) ?: JSONObject.NULL)
            .put("parentIdentity", view?.parent?.let(System::identityHashCode) ?: JSONObject.NULL)
            .put("sessionIdentity", session?.let(System::identityHashCode) ?: JSONObject.NULL)
            .put("activeSessionIdentity", activity.controller.activeSession?.let(System::identityHashCode) ?: JSONObject.NULL)
            .put("modelPrivate", activity.home.privateMode).put("sessionPrivate", session?.settings?.usePrivateMode ?: JSONObject.NULL)
            .put("viewAttached", view?.isAttachedToWindow == true).put("viewShown", view?.isShown == true)
            .put("viewMatchesActiveSession", session != null && session === activity.controller.activeSession)
            .put("accessibilityProviderPresent", view?.accessibilityNodeProvider != null)
            .put("accessibilityViewMatches", view != null && session?.accessibility?.view === view)
            .put("importantForAccessibility", view?.importantForAccessibility ?: -1)
            .put("windowFocused", activity.window.decorView.hasWindowFocus())
            .put("visibleShareSurface", activity.visibleSharedBrowser() != null)
            .put("redRequests", fixture.count("red")).put("blueRequests", fixture.count("blue"))
    }
    private fun capturePageFailure(name: String) {
        val record = onMain {
            val view = browser(activity.window.decorView)
            val status = activity.controller.currentStatus
            JSONObject().put("fixture", true).put("expectedPage", name).put("serverRequests", fixture.count(name))
                .put("url", activity.home.current?.url).put("loading", status.loading).put("progress", status.progress)
                .put("pageError", status.error ?: JSONObject.NULL).put("engineReady", activity.controller.ready)
                .put("accountReady", activity.accountReady).put("startupLocked", activity.startupLocked)
                .put("privateMode", activity.home.privateMode).put("resumedActivityMatches", resumedActivity() === activity)
                .put("windowFocused", activity.window.decorView.hasWindowFocus()).put("geckoViewPresent", view != null)
                .put("geckoViewAttached", view?.isAttachedToWindow == true).put("geckoViewShown", view?.isShown == true)
                .put("geckoSessionMatches", view?.session != null && view.session === activity.controller.activeSession)
                .put("geckoWidth", view?.width ?: 0).put("geckoHeight", view?.height ?: 0)
                .put("visibleShareSurface", activity.visibleSharedBrowser() != null)
                .put("host", browserHostRecord())
        }
        File(evidence, "home-share-page-failed-$name.json").writeText(record.toString())
        assertTrue(device.takeScreenshot(File(evidence, "home-share-page-failed-$name.png")))
        device.dumpWindowHierarchy(File(evidence, "home-share-page-failed-$name.xml"))
    }
    private fun bringHomeForward() {
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }
    private fun assertSolidPage(frame: JSONObject, expected: Int, profile: HomeShareProfile = HomeShareProfile.LEGACY, budget: Int = profile.maxBytes) {
        assertTrue(frame.getBoolean("ready"))
        assertTrue(frame.getInt("width") in 1..profile.maxWidth); assertTrue(frame.getInt("height") in 1..profile.maxHeight)
        val tiles = frame.getJSONArray("images"); assertEquals(1, tiles.length())
        val tile = tiles.getJSONObject(0)
        assertEquals(0, tile.getInt("x")); assertEquals(0, tile.getInt("y"))
        val bytes = Base64.decode(tile.getString("data"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        assertTrue(bytes.size in 12..budget)
        val bitmap = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
        try {
            assertEquals(frame.getInt("width"), bitmap.width); assertEquals(frame.getInt("height"), bitmap.height)
            for (x in intArrayOf(35, 65)) for (y in intArrayOf(45, 70))
                assertNearColor(bitmap.getPixel(bitmap.width * x / 100, bitmap.height * y / 100), expected)
        } finally { bitmap.recycle() }
    }
    private fun assertNearColor(actual: Int, expected: Int) {
        val actualChannels = intArrayOf(Color.red(actual), Color.green(actual), Color.blue(actual))
        val expectedChannels = intArrayOf(Color.red(expected), Color.green(expected), Color.blue(expected))
        for (index in actualChannels.indices)
            assertTrue("The JPEG pixel must belong to the selected page, not a hidden page or peer overlay",
                abs(actualChannels[index] - expectedChannels[index]) <= 12)
    }
    private fun encodedFrame(color: Int, width: Int, height: Int): JSONObject {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(color) }
        val bytes = ByteArrayOutputStream().use { output ->
            try { assertTrue(bitmap.compress(Bitmap.CompressFormat.JPEG, 80, output)); output.toByteArray() }
            finally { bitmap.recycle() }
        }
        return JSONObject().put("width", width).put("height", height).put("images", JSONArray().put(JSONObject()
            .put("x", 0).put("y", 0).put("width", width).put("height", height)
            .put("data", Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))))
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + 20000
        do {
            // A later Gecko event may change the predicate again. A successful
            // observation completes this wait; never assert a second sample.
            if (condition()) return
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < until)
        assertTrue(message, condition())
    }
    private fun resumedActivity(): MainActivity? = onMain {
        ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().singleOrNull()
    }
    private fun <T> onMain(action: () -> T): T = if (Looper.myLooper() == Looper.getMainLooper()) action()
        else runBlocking { withContext(Dispatchers.Main) { action() } }

    private class Pages : AutoCloseable {
        private val socket = ServerSocket(0)
        private val workers = Executors.newCachedThreadPool { task -> Thread(task, "home-share-fixture").apply { isDaemon = true } }
        private val requests = ConcurrentHashMap<String, Int>()
        val origin = "http://127.0.0.1:${socket.localPort}"
        fun url(name: String) = "$origin/$name"
        fun count(name: String) = requests[name] ?: 0
        init {
            workers.execute {
                while (!socket.isClosed) try {
                    val client = socket.accept()
                    workers.execute { runCatching { reply(client) } }
                } catch (_: java.io.IOException) { break }
            }
        }
        private fun reply(client: Socket) = client.use { peer ->
            peer.soTimeout = 4000
            val input = peer.getInputStream().bufferedReader(Charsets.US_ASCII)
            val name = input.readLine()?.split(' ')?.getOrNull(1)?.removePrefix("/") ?: return@use
            requests.compute(name) { _, count -> (count ?: 0) + 1 }
            var total = 0
            while (total < 8192) { val line = input.readLine() ?: break; if (line.isEmpty()) break; total += line.length }
            val color = if (name == "blue") "#1747a8" else "#b71c1c"
            val body = ("<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<title>Mouse share $name</title><style>html,body{margin:0;min-height:100vh;background:$color;color:white}" +
                "h1{font:18px sans-serif;margin:0;padding:12px}</style></head><body><h1>Mouse share $name</h1></body></html>").toByteArray()
            peer.getOutputStream().apply {
                write("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${body.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII))
                write(body); flush()
            }
        }
        override fun close() { socket.close(); workers.shutdownNow() }
    }
    companion object {
        private val RED = Color.rgb(183, 28, 28)
        private val BLUE = Color.rgb(23, 71, 168)
        private val GREEN = Color.rgb(24, 166, 66)
    }
}
