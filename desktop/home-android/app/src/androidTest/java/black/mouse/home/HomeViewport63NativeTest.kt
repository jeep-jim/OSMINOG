package black.mouse.home

import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Point
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.Choreographer
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoSession
import java.io.BufferedInputStream
import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/** Actual Gecko DOM, original Android PNGs and trusted touch events. The owned
 * page only reports observations; navigation, taps and scrolling stay native.
 */
@RunWith(AndroidJUnit4::class)
class HomeViewport63NativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }

    private fun <T> onMain(block: () -> T): T {
        val value = AtomicReference<T>()
        instrumentation.runOnMainSync { value.set(block()) }
        return value.get()
    }
    private fun await(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (condition()) return
            SystemClock.sleep(80)
        }
        fail(message)
    }
    private fun array(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun rect(value: JSONArray) = Rect(value.getInt(0), value.getInt(1), value.getInt(2), value.getInt(3))
    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(65536)
            while (true) { val size = input.read(buffer); if (size < 0) break; digest.update(buffer, 0, size) }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    @Test fun nativeFixedAndStickyEdgesFollowMeasuredChrome() {
        val configurator = Configurator.getInstance()
        val previousIdle = configurator.waitForIdleTimeout
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        await("Home must be ready for viewport63") {
            onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()?.let {
                        activity = it; it.accountReady && !it.startupLocked && it.controller.ready
                    } == true
            }
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val fixture = ViewportPages()
        val cases = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home63-viewport-v2").put("fixture", true)
            .put("physicalPhoneVerified", false).put("cases", cases)
        var profile: String? = null
        var url: String? = null
        var caseId: String? = null
        var phase = "setup"
        val scrollObservations = JSONArray()
        val tapObservations = JSONArray()
        val gestureObservations = JSONArray()
        val paintObservers = mutableListOf<PagePaintObserver>()
        try {
            configurator.setWaitForIdleTimeout(0L)
            onMain {
                activity.controller.switchProfile(activity.home.newGuest())
                activity.home.chooseLanguage("en"); activity.home.chooseTheme("light")
            }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            profile = onMain { activity.home.profileKey }
            for (orientation in listOf("portrait", "landscape")) {
                if (orientation == "portrait") device.setOrientationNatural() else device.setOrientationLeft()
                await("The actual Android host must rotate") {
                    onMain { (activity.window.decorView.width > activity.window.decorView.height) == (orientation == "landscape") }
                }
                for (kind in listOf("fixed", "sticky")) {
                    val id = "$orientation-$kind"
                    caseId = id
                    phase = "$id-open"
                    url = fixture.url(id)
                    val pageUrl = requireNotNull(url)
                    val pageProfile = requireNotNull(profile)
                    val paint = onMain {
                        activity.controller.open(pageUrl)
                        val session = requireNotNull(activity.controller.activeSession)
                        // Install before returning to the UI loop: navigation
                        // paint callbacks cannot race ahead of this observer.
                        PagePaintObserver(id, pageUrl, session) {
                            activity.home.profileKey == pageProfile && !activity.home.privateMode &&
                                activity.home.current?.url == pageUrl && activity.controller.activeSession === session
                        }.also { paintObservers.add(it) }
                    }
                    await("Site navigation must meet the bottom fade with all native controls ten dp above it") {
                        val dom = fixture.report(id)
                        val native = geometry()
                        dom != null && native != null && matches(native, dom) &&
                            abs(dom.getDouble("scrollY")) <= 1 &&
                            dom.getJSONObject("clicks").getInt("header") == 0 && dom.getJSONObject("clicks").getInt("footer") == 0
                    }
                    val row = JSONObject().put("id", id).put("orientation", orientation).put("kind", kind)
                    cases.put(row)
                    phase = "$id-initial"
                    row.put("initial", capture(id, "initial", pageProfile, pageUrl, fixture, paint))
                    val swipeGeometry = requireNotNull(geometry())
                    val document = rect(swipeGeometry.getJSONArray("documentBounds"))
                    val swipeDom = requireNotNull(fixture.report(id))
                    val clearScroll = Rect(document).apply {
                        top = maxOf(top, physicalBounds(swipeGeometry, swipeDom, "header").bottom)
                        bottom = minOf(bottom, rect(swipeGeometry.getJSONArray("addressControlBounds")).top)
                    }
                    assertTrue("Native swipe needs a clear page region above the actual chrome", clearScroll.height() > 120)
                    val sequenceBeforeSwipe = requireNotNull(fixture.report(id)).getInt("sequence")
                    phase = "$id-swipe"
                    val start = Point(clearScroll.centerX(), clearScroll.top + clearScroll.height() * 3 / 4)
                    val end = Point(clearScroll.centerX(), clearScroll.top + clearScroll.height() / 3)
                    val points = arrayOf(start, end, Point(end))
                    val stepsPerSegment = 101
                    // UiAutomator 2.3 emits 100 MOVE events with 5ms sleeps per
                    // segment, including a zero-length segment. Keep this one
                    // real scroll gesture stationary for >=500ms before its
                    // one UP; the later single control tap must not stop it.
                    val gestureStarted = SystemClock.elapsedRealtime()
                    val gesture = JSONObject().put("id", id).put("api", "UiDevice.swipe(Point[], int)")
                        .put("points", JSONArray(points.map { JSONArray(listOf(it.x, it.y)) }))
                        .put("documentBounds", array(document)).put("clearScrollBounds", array(clearScroll))
                        .put("sequenceBeforeSwipe", sequenceBeforeSwipe)
                        .put("stepsPerSegment", stepsPerSegment).put("movesPerSegment", stepsPerSegment-1)
                        .put("nominalStepSleepMs", 5).put("stationarySegmentSleepMs", (stepsPerSegment-1)*5)
                        .put("startedAtElapsedRealtime", gestureStarted)
                    gestureObservations.put(gesture)
                    try {
                        val injected = device.swipe(points, stepsPerSegment)
                        gesture.put("androidSwipeResult", injected)
                        assertTrue("The document must receive one real Android scroll-and-hold gesture", injected)
                    } finally {
                        val finished = SystemClock.elapsedRealtime()
                        gesture.put("finishedAtElapsedRealtime", finished).put("actualDurationMs", finished-gestureStarted)
                        File(evidence, "home63-viewport-gesture-diagnostics.json").writeText(JSONObject()
                            .put("schema", "mouse-home63-viewport-gesture-diagnostics-v1")
                            .put("fixture", true).put("physicalPhoneVerified", false)
                            .put("gestures", gestureObservations).toString(2))
                    }
                    row.put("swipes", 1)
                    phase = "$id-scroll-readiness"
                    awaitStableScroll(id, sequenceBeforeSwipe, fixture,
                        JSONObject().put("id", id).also { scrollObservations.put(it) })
                    phase = "$id-taps"
                    for (key in listOf("header", "footer")) {
                        val before = requireNotNull(fixture.report(id))
                        val native = requireNotNull(geometry())
                        assertTrue(matches(native, before))
                        val target = physicalBounds(native, before, key)
                        assertTrue("The whole actual DOM button must clear the native chrome",
                            rect(native.getJSONArray("documentBounds")).contains(target))
                        val tap = JSONObject().put("id", id).put("key", key).put("beforeDom", before)
                            .put("native", native).put("targetBounds", array(target))
                            .put("inputBefore", fixture.inputReport(id) ?: JSONObject.NULL)
                            .put("tapAttempted", true).put("tapStartedAtElapsedRealtime", SystemClock.elapsedRealtime())
                        tapObservations.put(tap)
                        val injected = device.click(target.centerX(), target.centerY())
                        tap.put("androidClickResult", injected).put("tapFinishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                        assertTrue("A single Android tap must be injected", injected)
                        await("The owned page must acknowledge one trusted $key tap") {
                            val after = fixture.report(id)
                            tap.put("lastDom", after ?: JSONObject.NULL)
                                .put("lastInput", fixture.inputReport(id) ?: JSONObject.NULL)
                            after != null && after.getInt("sequence") > before.getInt("sequence") &&
                                after.getJSONObject("clicks").getInt(key) == before.getJSONObject("clicks").getInt(key) + 1 &&
                                (0 until after.getJSONArray("events").length()).any { index ->
                                    val event = after.getJSONArray("events").getJSONObject(index)
                                    event.getString("target") == key && event.getBoolean("isTrusted")
                                }
                        }
                    }
                    phase = "$id-scrolled"
                    row.put("scrolled", capture(id, "scrolled", pageProfile, pageUrl, fixture, paint))
                    row.put("passed", true)
                    onMain { paint.close() }
                }
            }
            assertEquals(4, cases.length())
            proof.put("passed", true)
            File(evidence, "home63-viewport-proof.json").writeText(proof.toString(2))
            File(evidence, "home63-viewport-paint-diagnostics.json").writeText(onMain {
                JSONObject().put("schema", "mouse-home63-viewport-paint-diagnostics-v1")
                    .put("fixture", true).put("physicalPhoneVerified", false)
                    .put("cases", JSONArray(paintObservers.map { it.snapshot() })).toString(2)
            })
        } catch (failure: Throwable) {
            proof.put("passed", false).put("failurePhase", phase).put("failureType", failure.javaClass.name)
                .put("failure", failure.message ?: failure.javaClass.simpleName)
            runCatching {
                val failedProfile = profile; val failedUrl = url
                if (failedProfile != null && failedUrl != null && captureAllowed(failedProfile, failedUrl)) {
                    val image = File(evidence, "home63-viewport-failed.png")
                    if (device.takeScreenshot(image) && captureAllowed(failedProfile, failedUrl)) proof.put("failureScreenshot", image.name)
                    else image.delete()
                }
                proof.put("lastNative", geometry() ?: JSONObject.NULL)
                    .put("lastDom", caseId?.let { fixture.report(it) } ?: JSONObject.NULL)
                    .put("lastInput", caseId?.let { fixture.inputReport(it) } ?: JSONObject.NULL)
                    .put("scrollObservations", scrollObservations).put("tapObservations", tapObservations)
                    .put("gestureObservations", gestureObservations)
                    .put("paintObservations", onMain { JSONArray(paintObservers.map { it.snapshot() }) })
                File(evidence, "home63-viewport-failed.json").writeText(proof.toString(2))
            }.onFailure { failure.addSuppressed(it) }
            throw failure
        } finally {
            configurator.setWaitForIdleTimeout(previousIdle)
            onMain { paintObservers.forEach { it.close() } }
            fixture.close()
            device.setOrientationNatural(); device.unfreezeRotation()
            onMain {
                if (activity.home.privateMode) activity.controller.closePrivate()
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
            }
            assertEquals(originalWindows, onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } })
        }
    }

    private fun awaitStableScroll(id: String, afterSequence: Int, fixture: ViewportPages, observation: JSONObject) {
        val started = SystemClock.elapsedRealtime()
        val deadline = started + 20000
        val samples = JSONArray()
        observation.put("startedAtElapsedRealtime", started).put("deadlineElapsedRealtime", deadline)
            .put("sequenceBeforeSwipe", afterSequence).put("samples", samples)
        var lastSequence = afterSequence
        var stableSamples = 0
        var stableY = Double.NaN
        var stableObservedAt = 0.0
        var stableStartedAt = 0L
        while (SystemClock.elapsedRealtime() < deadline) {
            val dom = fixture.report(id)
            val native = geometry()
            val now = SystemClock.elapsedRealtime()
            val ready = dom != null && native != null && dom.getDouble("scrollY") > 0 && matches(native, dom)
            if (!ready) stableSamples = 0
            if (dom != null && dom.getInt("sequence") > lastSequence) {
                lastSequence = dom.getInt("sequence")
                val y = dom.getDouble("scrollY")
                val observedAt = dom.getDouble("observedAtMs")
                if (ready) {
                    if (stableSamples == 0 || abs(y - stableY) > .25 || observedAt < stableObservedAt) {
                        stableSamples = 1
                        stableY = y
                        stableObservedAt = observedAt
                        stableStartedAt = now
                    } else stableSamples++
                }
                if (samples.length() >= 16) samples.remove(0)
                samples.put(JSONObject().put("sequence", lastSequence).put("observedAtMs", observedAt)
                    .put("elapsedMs", now-started).put("scrollY", y).put("geometryMatches", ready)
                    .put("stableSamples", stableSamples))
                // Fixed/sticky bounds remain anchored during kinetic scrolling.
                // A new input must wait for measured document rest; the one tap
                // below must never be spent stopping a still-moving page.
                if (ready && stableSamples >= 3 && observedAt-stableObservedAt >= 500 &&
                    now-stableStartedAt >= 500 && now < deadline) {
                    observation.put("finishedAtElapsedRealtime", now).put("passed", true)
                    return
                }
            }
            val remaining = deadline-SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(80L, remaining))
        }
        observation.put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime()).put("passed", false)
        fail("A real scroll must settle across three fresh observations before the single trusted tap")
    }

    private fun captureAllowedOnMain(profile: String, url: String) =
        activity.home.profileKey == profile && !activity.home.privateMode && activity.home.current?.url == url &&
            !activity.controller.overviewVisible && !activity.controller.fullScreen && activity.accountReady &&
            !activity.startupLocked && activity.hasWindowFocus() &&
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).contains(activity) &&
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
    private fun captureAllowed(profile: String, url: String) = onMain { captureAllowedOnMain(profile, url) }
    private fun capture(id: String, phase: String, profile: String, url: String, fixture: ViewportPages,
                        paint: PagePaintObserver): JSONObject {
        awaitVisibleGeometry(id, phase, profile, url, fixture, paint)
        assertTrue("Only this owned public fixture is captured", captureAllowed(profile, url))
        assertTrue("The current owned document must still be painted", onMain { paint.ready() })
        val native = requireNotNull(geometry())
        val before = requireNotNull(fixture.report(id))
        val image = File(evidence, "home63-viewport-$id-$phase.png")
        onMain { paint.recordCapture(phase, "before", before.getInt("sequence")) }
        assertTrue(device.takeScreenshot(image))
        if (!captureAllowed(profile, url) || !onMain { paint.ready() }) {
            image.delete(); fail("The owned painted fixture changed during capture")
        }
        await("A fresh real DOM observation must follow the screenshot") {
            (fixture.report(id)?.getInt("sequence") ?: 0) > before.getInt("sequence")
        }
        if (!captureAllowed(profile, url) || !onMain { paint.ready() }) {
            image.delete(); fail("The owned painted fixture changed while awaiting its capture observation")
        }
        val after = requireNotNull(fixture.report(id))
        onMain { paint.recordCapture(phase, "after", after.getInt("sequence")) }
        // Keep both unmodified observations even if a geometry/freshness
        // assertion below fails; a failed native run is never acceptance.
        val imageHash = sha256(image)
        val raw = File(evidence, "home63-viewport-$id-$phase.json")
        raw.writeText(JSONObject().put("schema", "mouse-home63-viewport-capture-v2").put("id", id).put("phase", phase)
            .put("native", native).put("domBefore", before).put("domAfter", after)
            .put("screenshot", image.name).put("screenshotSha256", imageHash).toString(2))
        assertTrue(matches(native, before)); assertTrue(matches(native, after))
        assertTrue("Capture observations must stay fresh", after.getDouble("observedAtMs") - before.getDouble("observedAtMs") in 0.0..3000.0)
        for (key in listOf("header", "footer", "bottomNav")) {
            val a = physicalBounds(native, before, key); val b = physicalBounds(native, after, key)
            assertTrue("The actual anchored bounds must be stable across capture", listOf(abs(a.left-b.left), abs(a.top-b.top),
                abs(a.right-b.right), abs(a.bottom-b.bottom)).all { it <= 2 })
        }
        if (phase == "initial") assertEquals(0.0, after.getDouble("scrollY"), 1.0)
        else {
            assertTrue(after.getDouble("scrollY") > 0)
            assertEquals(1, after.getJSONObject("clicks").getInt("header"))
            assertEquals(1, after.getJSONObject("clicks").getInt("footer"))
        }
        return JSONObject().put("raw", raw.name).put("rawSha256", sha256(raw)).put("png", image.name).put("pngSha256", imageHash)
    }

    /** Layout/FCP callbacks can precede the Android presentation of late page
     * insets. Observe actual Android pixels before making the separate original
     * acceptance capture. Every owned observation, including a rejected frame,
     * is retained unchanged and bound to its DOM/native/owner snapshots.
     */
    private fun awaitVisibleGeometry(id: String, phase: String, profile: String, url: String,
                                     fixture: ViewportPages, paint: PagePaintObserver) {
        val started = SystemClock.elapsedRealtime()
        val deadline = started + 20000
        val observations = JSONArray()
        val trace = JSONObject().put("schema", "mouse-home63-viewport-visual-readiness-v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("readinessOnly", true)
            .put("id", id).put("phase", phase).put("ready", false)
            .put("startedAtElapsedRealtime", started).put("deadlineElapsedRealtime", deadline)
            .put("maximumObservations", 24).put("minimumCaptureIntervalMs", 500).put("rgbTolerance", 16)
            .put("observations", observations)
        val output = File(evidence, "home63-viewport-$id-$phase-readiness.json")
        fun persist() {
            val bytes = trace.toString().toByteArray(Charsets.UTF_8)
            check(bytes.size <= 512 * 1024) { "Viewport readiness diagnostics exceed their archive bound" }
            output.writeBytes(bytes)
        }
        fun owner() = onMain {
            JSONObject().put("expectedProfile", profile).put("expectedUrl", url)
                .put("profileMatches", activity.home.profileKey == profile)
                .put("urlMatches", activity.home.current?.url == url)
                .put("publicMode", !activity.home.privateMode)
                .put("overviewVisible", activity.controller.overviewVisible)
                .put("fullScreen", activity.controller.fullScreen).put("accountReady", activity.accountReady)
                .put("startupLocked", activity.startupLocked).put("hasWindowFocus", activity.hasWindowFocus())
                .put("resumed", ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).contains(activity))
                .put("secure", activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
                .put("captureAllowed", captureAllowedOnMain(profile, url)).put("paint", paint.readinessSnapshot())
        }
        fun current(value: JSONObject) = value.getBoolean("captureAllowed") && value.getJSONObject("paint").getBoolean("ready")
        fun sameNavigation(before: JSONObject, after: JSONObject) = current(after) &&
            before.getJSONObject("paint").getInt("navigation") == after.getJSONObject("paint").getInt("navigation") &&
            before.getJSONObject("paint").getLong("contentPaintAtElapsedRealtime") ==
                after.getJSONObject("paint").getLong("contentPaintAtElapsedRealtime")
        var previousCaptureAt = -1L
        try {
            persist()
            while (SystemClock.elapsedRealtime() < deadline && observations.length() < 24) {
                val now = SystemClock.elapsedRealtime()
                if (previousCaptureAt >= 0 && now - previousCaptureAt < 500) {
                    if (now < deadline) SystemClock.sleep(minOf(80L, 500-(now-previousCaptureAt), deadline-now))
                    continue
                }
                val native = geometry()
                val before = fixture.report(id)
                val ownerBefore = owner()
                trace.put("lastNative", native ?: JSONObject.NULL).put("lastDom", before ?: JSONObject.NULL)
                    .put("lastOwner", ownerBefore)
                if (!ownerBefore.getBoolean("captureAllowed")) fail("The owned public fixture changed before visual readiness")
                if (native == null || before == null || !matches(native, before) || !current(ownerBefore)) {
                    val remaining = deadline-SystemClock.elapsedRealtime()
                    if (remaining > 0) SystemClock.sleep(minOf(80L, remaining))
                    continue
                }
                if (SystemClock.elapsedRealtime() >= deadline) break
                val index = observations.length()+1
                val image = File(evidence, "home63-viewport-$id-$phase-readiness-${index.toString().padStart(2, '0')}.png")
                val row = JSONObject().put("index", index).put("screenshot", image.name)
                    .put("nativeBefore", native).put("domBefore", before).put("ownerBefore", ownerBefore)
                observations.put(row)
                previousCaptureAt = SystemClock.elapsedRealtime()
                row.put("captureStartedAtElapsedRealtime", previousCaptureAt)
                val captured = device.takeScreenshot(image)
                row.put("captureFinishedAtElapsedRealtime", SystemClock.elapsedRealtime()).put("androidCaptureResult", captured)
                val immediateOwner = owner()
                row.put("ownerImmediatelyAfter", immediateOwner)
                if (!sameNavigation(ownerBefore, immediateOwner)) {
                    image.delete(); row.put("screenshotDeleted", true)
                    fail("The owned navigation changed during a visual readiness capture")
                }
                if (image.isFile) row.put("screenshotSize", image.length()).put("screenshotSha256", sha256(image))
                persist()
                assertTrue("The native visual readiness screenshot must be saved", captured && image.isFile)
                var observedAfter = fixture.report(id)
                while (SystemClock.elapsedRealtime() < deadline &&
                    (observedAfter == null || observedAfter.getInt("sequence") <= before.getInt("sequence"))) {
                    val remaining = deadline-SystemClock.elapsedRealtime()
                    if (remaining > 0) SystemClock.sleep(minOf(80L, remaining))
                    observedAfter = fixture.report(id)
                }
                val after = observedAfter
                val nativeAfter = geometry()
                val ownerAfter = owner()
                row.put("nativeAfter", nativeAfter ?: JSONObject.NULL).put("domAfter", after ?: JSONObject.NULL)
                    .put("ownerAfter", ownerAfter)
                if (!sameNavigation(ownerBefore, ownerAfter)) {
                    image.delete(); row.put("screenshotDeleted", true)
                    fail("The owned navigation changed while observing a readiness capture")
                }
                val fresh = after != null && after.getInt("sequence") > before.getInt("sequence") &&
                    after.getDouble("observedAtMs")-before.getDouble("observedAtMs") in 0.0..3000.0
                val stable = after != null && before.getDouble("devicePixelRatio") == after.getDouble("devicePixelRatio") &&
                    listOf("header", "footer", "viewportLayer").all { key ->
                        val a = before.getJSONObject("elements").getJSONArray(key)
                        val b = after.getJSONObject("elements").getJSONArray(key)
                        (0..3).all { axis -> abs(a.getDouble(axis)-b.getDouble(axis))*after.getDouble("devicePixelRatio") <= 2 }
                    }
                val state = after != null && if (phase == "initial") abs(after.getDouble("scrollY")) <= 1 &&
                    after.getJSONObject("clicks").getInt("header") == 0 && after.getJSONObject("clicks").getInt("footer") == 0
                else after.getDouble("scrollY") > 0 && after.getJSONObject("clicks").getInt("header") == 1 &&
                    after.getJSONObject("clicks").getInt("footer") == 1
                val geometryMatches = nativeAfter != null && after != null && matches(native, after) && matches(nativeAfter, after) &&
                    native.toString() == nativeAfter.toString()
                val pixels = readinessPixels(image, native, after ?: before, id.substringAfter('-'))
                val ready = fresh && stable && state && geometryMatches && pixels.getBoolean("matches") &&
                    SystemClock.elapsedRealtime() < deadline
                row.put("fresh", fresh).put("anchoredGeometryStable", stable).put("phaseStateMatches", state)
                    .put("geometryMatches", geometryMatches).put("pixels", pixels).put("ready", ready)
                    .put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                persist()
                if (ready) { trace.put("ready", true); return }
            }
            fail("Current owned Android pixels must display the measured header and footer within 20s and 24 observations")
        } catch (failure: Throwable) {
            trace.put("failureType", failure.javaClass.name).put("failure", failure.message ?: failure.javaClass.simpleName)
            throw failure
        } finally {
            trace.put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime())
            persist()
        }
    }

    private fun readinessPixels(image: File, native: JSONObject, dom: JSONObject, kind: String): JSONObject {
        require(image.length() in 1..(16L * 1024 * 1024))
        val bitmap = requireNotNull(BitmapFactory.decodeFile(image.absolutePath)) { "Original readiness PNG must decode" }
        try {
            val root = rect(native.getJSONArray("rootBounds"))
            val dimensionsMatch = root.left == 0 && root.top == 0 && bitmap.width == root.width() && bitmap.height == root.height()
            val measurements = JSONArray()
            var allMatch = dimensionsMatch
            val surface = rect(native.getJSONArray("surfaceBounds"))
            val scale = dom.getDouble("devicePixelRatio")
            for (key in listOf("header", "footer")) {
                val expected = if (key == "footer") listOf(174, 57, 221)
                    else if (kind == "fixed") listOf(23, 198, 201) else listOf(255, 181, 27)
                val css = dom.getJSONObject("elements").getJSONArray(key)
                val box = listOf(surface.left+css.getDouble(0)*scale, surface.top+css.getDouble(1)*scale,
                    surface.left+css.getDouble(2)*scale, surface.top+css.getDouble(3)*scale)
                val points = JSONArray()
                for (fx in listOf(.25, .75)) for (fy in listOf(.30, .50, .70)) {
                    val x = floor(box[0]+(box[2]-box[0])*fx).toInt()
                    val y = floor(box[1]+(box[3]-box[1])*fy).toInt()
                    val inside = x in 0 until bitmap.width && y in 0 until bitmap.height
                    val point = JSONObject().put("x", x).put("y", y).put("inside", inside)
                    var matches = false
                    if (inside) {
                        val color = bitmap.getPixel(x, y)
                        val rgba = listOf(Color.red(color), Color.green(color), Color.blue(color), Color.alpha(color))
                        val delta = (0..2).maxOf { abs(rgba[it]-expected[it]) }
                        matches = rgba[3] == 255 && delta <= 16
                        point.put("rgba", JSONArray(rgba)).put("maximumRgbDelta", delta)
                    }
                    point.put("matches", matches); points.put(point)
                    allMatch = allMatch && matches
                }
                measurements.put(JSONObject().put("element", key).put("expectedRgb", JSONArray(expected))
                    .put("physicalBounds", JSONArray(box)).put("points", points))
            }
            return JSONObject().put("width", bitmap.width).put("height", bitmap.height)
                .put("dimensionsMatch", dimensionsMatch).put("measurements", measurements).put("matches", allMatch)
        } finally { bitmap.recycle() }
    }

    private fun geometry(): JSONObject? {
        if (Build.VERSION.SDK_INT >= 34) assertTrue(instrumentation.uiAutomation.clearCache())
        val address = device.findObject(By.pkg(context.packageName).res("home_address_bar"))?.visibleBounds ?: return null
        val control = device.findObject(By.pkg(context.packageName).res("home_address"))?.visibleBounds ?: return null
        val site = device.findObject(By.pkg(context.packageName).res("home_site"))?.visibleBounds ?: return null
        val windows = device.findObject(By.pkg(context.packageName).res("home_windows"))?.visibleBounds ?: return null
        if (listOf(address, control, site, windows).any { it.isEmpty }) return null
        return onMain {
            val view = activity.controller.visibleBrowserView() ?: return@onMain null
            fun surfaceIn(parent: View): SurfaceView? {
                if (parent is SurfaceView) return parent
                if (parent is ViewGroup) for (index in 0 until parent.childCount) surfaceIn(parent.getChildAt(index))?.let { return it }
                return null
            }
            fun bounds(child: View): Rect {
                val at = IntArray(2); child.getLocationOnScreen(at)
                return Rect(at[0], at[1], at[0]+child.width, at[1]+child.height)
            }
            val surface = surfaceIn(view) ?: return@onMain null
            val root = activity.window.decorView
            val insets = ViewCompat.getRootWindowInsets(root) ?: return@onMain null
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val protection = view.browserInsets
            val frame = bounds(surface)
            val fade = minOf(view.height / 3.0, maxOf(view.height * 70.0 / 1280.0, safe.top * 1.4))
            JSONObject().put("rootBounds", array(bounds(root))).put("hostBounds", array(bounds(view)))
                .put("surfaceBounds", array(frame)).put("holderFrame", array(surface.holder.surfaceFrame))
                .put("documentBounds", array(Rect(frame.left, frame.top+protection.top, frame.right, frame.bottom-protection.bottom)))
                .put("addressBounds", array(address)).put("addressControlBounds", array(control))
                .put("siteControlBounds", array(site)).put("windowsControlBounds", array(windows))
                .put("systemTop", safe.top).put("systemBottom", safe.bottom).put("safeLeft", safe.left).put("safeRight", safe.right)
                .put("topProtection", protection.top).put("bottomProtection", protection.bottom)
                .put("endScrollGapPx", protection.endScrollGap).put("fadeExtentPx", fade)
                .put("density", context.resources.displayMetrics.density.toDouble())
                .put("imeVisible", insets.isVisible(WindowInsetsCompat.Type.ime()))
                .put("imeBottom", insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
                .put("surfaceValid", surface.holder.surface.isValid)
                .put("sessionBound", view.session === activity.controller.activeSession)
        }
    }
    private fun physicalBounds(native: JSONObject, dom: JSONObject, key: String): Rect {
        val frame = rect(native.getJSONArray("surfaceBounds"))
        val css = dom.getJSONObject("elements").getJSONArray(key)
        val scale = dom.getDouble("devicePixelRatio")
        return Rect((frame.left+css.getDouble(0)*scale).roundToInt(), (frame.top+css.getDouble(1)*scale).roundToInt(),
            (frame.left+css.getDouble(2)*scale).roundToInt(), (frame.top+css.getDouble(3)*scale).roundToInt())
    }
    private fun matches(native: JSONObject, dom: JSONObject): Boolean {
        val host = rect(native.getJSONArray("hostBounds")); val surface = rect(native.getJSONArray("surfaceBounds"))
        val document = rect(native.getJSONArray("documentBounds")); val address = rect(native.getJSONArray("addressBounds"))
        val control = rect(native.getJSONArray("addressControlBounds")); val scale = dom.getDouble("devicePixelRatio")
        val header = physicalBounds(native, dom, "header"); val footer = physicalBounds(native, dom, "footer")
        val menu = physicalBounds(native, dom, "bottomNav")
        val controls = listOf(control, rect(native.getJSONArray("siteControlBounds")), rect(native.getJSONArray("windowsControlBounds")))
        val density = native.getDouble("density")
        val bottomFade = minOf(host.height() / 3.0, maxOf(host.height() * 70.0 / 1280.0, native.getInt("systemBottom") * 1.4))
        val layer = dom.getJSONObject("elements").getJSONArray("viewportLayer")
        val styles = dom.getJSONObject("styles")
        return native.getBoolean("surfaceValid") && native.getBoolean("sessionBound") &&
            !native.getBoolean("imeVisible") && native.getInt("imeBottom") == 0 &&
            surface == Rect(host.left+native.getInt("safeLeft"), host.top, host.right-native.getInt("safeRight"), host.bottom) &&
            rect(native.getJSONArray("holderFrame")) == Rect(0, 0, surface.width(), surface.height()) &&
            native.getInt("topProtection") == ceil(native.getDouble("fadeExtentPx")).toInt() &&
            document.top == surface.top+native.getInt("topProtection") &&
            native.getInt("bottomProtection") == ceil(bottomFade).toInt() &&
            document.bottom == surface.bottom-native.getInt("bottomProtection") &&
            controls.all { actual -> address.contains(actual) && header.bottom <= actual.top &&
                abs(actual.top-address.top-(8*density).roundToInt()) <= 1 &&
                abs(address.bottom-actual.bottom-(8*density).roundToInt()) <= 1 &&
                abs(footer.top-actual.bottom-(10*density).roundToInt()) <= 2 } &&
            native.getInt("endScrollGapPx") == (32*native.getDouble("density")).roundToInt() &&
            abs(header.top-document.top) <= 2 && abs(footer.bottom-document.bottom) <= 2 &&
            document.contains(header) && document.contains(footer) && document.contains(menu) &&
            listOf(abs(menu.left-footer.left), abs(menu.top-footer.top), abs(menu.right-footer.right), abs(menu.bottom-footer.bottom)).all { it <= 2 } &&
            styles.getJSONObject("bottomNav").getString("position") == dom.getString("id").substringAfter('-') &&
            abs(styles.getJSONObject("bottomNav").getDouble("bottom")) < .1 &&
            abs(dom.getDouble("rootPaddingTop")*scale-native.getInt("topProtection")) <= maxOf(4.0,scale) &&
            abs(dom.getDouble("rootPaddingBottom")*scale-(surface.bottom-control.top)-native.getInt("endScrollGapPx")) <= maxOf(4.0,scale) &&
            abs(dom.getDouble("visualWidth")*scale-surface.width()) <= maxOf(4.0,scale) &&
            listOf("visualHeight","innerHeight","clientHeight").all {
                abs(dom.getDouble(it)*scale-(surface.height()-native.getInt("bottomProtection"))) <= maxOf(4.0,scale)
            } && abs(layer.getDouble(1)) <= 1 && abs(layer.getDouble(3)-layer.getDouble(1)-dom.getDouble("visualHeight")) <= 2 &&
            listOf("nestedSticky","localFixed","viewportLayer").all { abs(styles.getJSONObject(it).getDouble("top")) < .1 }
    }

    /** Observe the existing Gecko161 callbacks without replacing their normal
     * behavior or driving page pixels. DOM layout alone can precede presentation
     * of the new document, leaving the previous page on the Android surface.
     * All state and registration/cleanup below stay on the Android UI thread.
     */
    private class PagePaintObserver(
        private val id: String,
        private val url: String,
        private val session: GeckoSession,
        private val ownsPage: () -> Boolean
    ) {
        private val originalProgress = requireNotNull(session.progressDelegate)
        private val originalContent = requireNotNull(session.contentDelegate)
        private val choreographer = Choreographer.getInstance()
        private val events = JSONArray()
        private var closed = false
        private var navigation = 0
        private var pageStarted = false
        private var contentPaintAt = -1L
        private var compositeAfterPaintAt = -1L
        private var presentationBarrierNanos = -1L
        private var androidFrameAt = -1L
        private var androidFramesAfterPaint = 0
        private var lastAndroidFrameTimeNanos = -1L
        private var frameCallback: Choreographer.FrameCallback? = null

        private fun event(type: String): JSONObject {
            if (events.length() >= 32) events.remove(0)
            return JSONObject().put("type", type).put("navigation", navigation)
                .put("elapsedRealtime", SystemClock.elapsedRealtime()).also { events.put(it) }
        }
        private fun resetPaint() {
            contentPaintAt = -1; compositeAfterPaintAt = -1; presentationBarrierNanos = -1; androidFrameAt = -1
            androidFramesAfterPaint = 0; lastAndroidFrameTimeNanos = -1
            frameCallback?.let(choreographer::removeFrameCallback); frameCallback = null
        }
        private val progress = object : GeckoSession.ProgressDelegate by originalProgress {
            override fun onPageStart(s: GeckoSession, nextUrl: String) {
                originalProgress.onPageStart(s, nextUrl)
                if (closed || s !== session) return
                navigation++; resetPaint()
                pageStarted = nextUrl == url && ownsPage()
                event("page-start").put("expectedUrl", nextUrl == url).put("owned", pageStarted)
            }
        }
        private val content = object : GeckoSession.ContentDelegate by originalContent {
            override fun onFirstComposite(s: GeckoSession) {
                originalContent.onFirstComposite(s)
                if (!closed && s === session) {
                    event("first-composite")
                    // Passive timing only: this callback does not establish
                    // that the latest DOM inset layout is already presented.
                    if (pageStarted && ownsPage() && contentPaintAt >= 0 && compositeAfterPaintAt < 0) {
                        compositeAfterPaintAt = SystemClock.elapsedRealtime()
                        presentationBarrierNanos = System.nanoTime()
                        event("current-document-composite-after-paint")
                        schedulePresentationFrame()
                    }
                }
            }
            override fun onFirstContentfulPaint(s: GeckoSession) {
                originalContent.onFirstContentfulPaint(s)
                if (closed || s !== session || !pageStarted || !ownsPage()) return
                resetPaint()
                contentPaintAt = SystemClock.elapsedRealtime()
                event("first-contentful-paint")
            }
            override fun onPaintStatusReset(s: GeckoSession) {
                originalContent.onPaintStatusReset(s)
                if (!closed && s === session) { resetPaint(); event("paint-status-reset") }
            }
        }
        private fun schedulePresentationFrame() {
            if (contentPaintAt < 0 || compositeAfterPaintAt < 0 || frameCallback != null || androidFramesAfterPaint >= 2) return
            val expectedNavigation = navigation
            val expectedPaint = contentPaintAt
            val callback = Choreographer.FrameCallback { frameTime ->
                frameCallback = null
                if (!closed && navigation == expectedNavigation && contentPaintAt == expectedPaint &&
                    pageStarted && ownsPage()) {
                    if (frameTime > presentationBarrierNanos && frameTime > lastAndroidFrameTimeNanos) {
                        lastAndroidFrameTimeNanos = frameTime
                        androidFramesAfterPaint++
                        androidFrameAt = SystemClock.elapsedRealtime()
                        event("android-frame-after-current-composite").put("frameTimeNanos", frameTime)
                            .put("ordinal", androidFramesAfterPaint)
                    }
                    schedulePresentationFrame()
                }
            }
            frameCallback = callback
            choreographer.postFrameCallback(callback)
        }
        init {
            session.progressDelegate = progress
            session.contentDelegate = content
            event("observer-installed")
        }
        fun ready() = !closed && pageStarted && ownsPage() && contentPaintAt >= 0

        fun readinessSnapshot() = JSONObject().put("navigation", navigation).put("pageStarted", pageStarted)
            .put("contentPaintAtElapsedRealtime", contentPaintAt).put("ready", ready())

        fun recordCapture(phase: String, boundary: String, domSequence: Int) {
            event("original-capture-$boundary").put("phase", phase).put("domSequence", domSequence).put("ready", ready())
        }
        fun snapshot() = JSONObject().put("id", id).put("navigation", navigation).put("pageStarted", pageStarted)
            .put("contentPaintAtElapsedRealtime", contentPaintAt).put("compositeAfterPaintAtElapsedRealtime", compositeAfterPaintAt)
            .put("presentationBarrierNanos", presentationBarrierNanos).put("androidFrameAtElapsedRealtime", androidFrameAt)
            .put("androidFramesAfterPaint", androidFramesAfterPaint).put("lastAndroidFrameTimeNanos", lastAndroidFrameTimeNanos)
            .put("closed", closed)
            .put("events", JSONArray(events.toString()))

        fun close() {
            if (closed) return
            closed = true
            frameCallback?.let(choreographer::removeFrameCallback); frameCallback = null
            if (session.progressDelegate === progress) session.progressDelegate = originalProgress
            if (session.contentDelegate === content) session.contentDelegate = originalContent
            event("observer-removed")
        }
    }

    private class ViewportPages {
        private val server = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(4)
        private val clients = ConcurrentHashMap.newKeySet<Socket>()
        private val reports = ConcurrentHashMap<String,String>()
        private val inputReports = ConcurrentHashMap<String,String>()
        private val failure = AtomicReference<Throwable?>()
        @Volatile private var closed = false
        fun url(id: String) = "http://127.0.0.1:${server.localPort}/page/$id"
        fun report(id: String): JSONObject? {
            failure.get()?.let { throw AssertionError("Owned viewport63 fixture failed", it) }
            return reports[id]?.let(::JSONObject)
        }
        fun inputReport(id: String): JSONObject? {
            failure.get()?.let { throw AssertionError("Owned viewport63 fixture failed", it) }
            return inputReports[id]?.let(::JSONObject)
        }
        init {
            workers.execute {
                try {
                    while (!closed) {
                        val socket = server.accept()
                        if (clients.size >= 8) { socket.close(); continue }
                        clients.add(socket)
                        workers.execute {
                            try { socket.soTimeout = 5000; handle(socket) }
                            catch (_: SocketTimeoutException) { }
                            catch (_: IOException) { }
                            catch (error: Throwable) { if (!closed) failure.compareAndSet(null,error) }
                            finally { clients.remove(socket); runCatching { socket.close() } }
                        }
                    }
                } catch (error: Throwable) { if (!closed) failure.compareAndSet(null,error) }
            }
        }
        private fun handle(socket: Socket) {
            val input = BufferedInputStream(socket.getInputStream())
            fun line(limit: Int): String {
                val bytes = java.io.ByteArrayOutputStream()
                while (bytes.size() <= limit) {
                    val next = input.read(); if (next < 0) throw IOException("Incomplete fixture request")
                    if (next == 10) return bytes.toString("US-ASCII").removeSuffix("\r")
                    bytes.write(next)
                }
                throw IOException("Fixture request exceeds its bound")
            }
            val request = line(16384).split(' ')
            if (request.size != 3 || request[0] != "GET" || request[2] !in setOf("HTTP/1.0","HTTP/1.1")) throw IOException("Invalid fixture request")
            var headerBytes = 0
            var complete = false
            for (index in 0 until 64) {
                val header = line(8192); headerBytes += header.length
                if (headerBytes > 16384) throw IOException("Fixture headers exceed bound")
                if (header.isEmpty()) { complete = true; break }
            }
            if (!complete) throw IOException("Incomplete fixture headers")
            val path = request[1]
            var body = ""; var type = "text/plain"; var status = "200 OK"
            if (path.startsWith("/report?data=") || path.startsWith("/input?data=")) {
                val raw = URLDecoder.decode(path.substringAfter("?data="),"UTF-8")
                require(raw.length <= 8192)
                val value = JSONObject(raw); val id = value.getString("id")
                require(id.matches(Regex("(portrait|landscape)-(fixed|sticky)")))
                val destination = if (path.startsWith("/input?data=")) inputReports else reports
                destination.compute(id) { _, previous ->
                    if (previous == null || value.getInt("sequence") > JSONObject(previous).getInt("sequence")) raw else previous
                }
            } else if (path.startsWith("/page/")) {
                val id = path.removePrefix("/page/")
                require(id.matches(Regex("(portrait|landscape)-(fixed|sticky)")))
                body = html(id); type = "text/html; charset=utf-8"
            } else status = "404 Not Found"
            val bytes = body.toByteArray(Charsets.UTF_8)
            socket.getOutputStream().apply {
                write("HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
                write(bytes); flush()
            }
        }
        private fun html(id: String): String {
            val kind = id.substringAfter('-')
            val color = if (kind == "fixed") "#17c6c9" else "#ffb51b"
            return """<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'>
                <title>Owned viewport63 fixture</title><style>
                html,body{margin:0;padding:0;font:16px sans-serif;color:#102436}
                #viewportLayer{position:fixed;top:0;left:0;width:100%;height:100dvh;z-index:-1;pointer-events:none;background:repeating-linear-gradient(90deg,#386cbc 0 32px,#39ac58 32px 64px)}
                button{display:block;box-sizing:border-box;border:0;border-radius:0;margin:0;color:#102436;font:bold 16px sans-serif}
                #header{position:$kind;top:0;left:0;width:100%;height:48px;background:$color;z-index:10}
                #bottomNav{position:$kind;bottom:0;left:0;width:100%;height:48px;z-index:10}
                #footer{width:100%;height:48px;background:#ae39dd}
                #nested{margin:40px 20px 0;height:80px;overflow:auto;background:#ddd}
                #nestedSticky{position:sticky;top:0;height:20px;background:#c45d45}
                #local{position:relative;transform:translateZ(0);margin:40px 20px;height:60px;background:#ddd}
                #localFixed{position:fixed;top:0;left:0;width:100px;height:20px;background:#7292e4}
                #long{height:220vh;background:linear-gradient(transparent,#fff8)}
                </style><div id='viewportLayer'></div><button id='header'>Native top $kind</button>
                <div id='nested'><div id='nestedSticky'>Nested local sticky</div><div style='height:160px'></div></div>
                <div id='local'><div id='localFixed'>Local fixed</div></div><div id='long'></div>
                <nav id='bottomNav' aria-label='Owned bottom navigation'><button id='footer'>Native footer</button></nav><script>
                const clicks={header:0,footer:0},events=[];let sequence=0,eventSequence=0;
                function report(){const root=document.documentElement,elements={},styles={};
                  for(const key of ['header','footer','bottomNav','viewportLayer','nestedSticky','localFixed']){
                    const element=document.getElementById(key),r=element.getBoundingClientRect();elements[key]=[r.left,r.top,r.right,r.bottom];
                    if(key!=='footer'){const s=getComputedStyle(element);styles[key]=key==='bottomNav'?
                      {position:s.position,bottom:parseFloat(s.bottom)}:{position:s.position,top:parseFloat(s.top)};}}
                  const value={id:'$id',sequence:++sequence,observedAtMs:performance.now(),devicePixelRatio:devicePixelRatio,
                    innerHeight:innerHeight,clientHeight:root.clientHeight,visualHeight:visualViewport?visualViewport.height:innerHeight,
                    visualWidth:visualViewport?visualViewport.width:innerWidth,scrollY:scrollY,
                    rootPaddingTop:parseFloat(getComputedStyle(root).paddingTop),rootPaddingBottom:parseFloat(getComputedStyle(root).paddingBottom),
                    elements:elements,styles:styles,clicks:clicks,events:events};
                  fetch('/report?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});}
                for(const key of ['header','footer'])document.getElementById(key).addEventListener('click',event=>{
                  clicks[key]++;events.push({sequence:++eventSequence,target:key,isTrusted:event.isTrusted,clientX:event.clientX,clientY:event.clientY});report();});
                function settled(){requestAnimationFrame(()=>requestAnimationFrame(report));}
                addEventListener('load',settled);addEventListener('resize',settled);addEventListener('scroll',settled);
                visualViewport?.addEventListener('resize',settled);
                new MutationObserver(settled).observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:['style']});
                setInterval(report,200);settled();
                // Passive observations use their own endpoint and never add
                // input, alter the document, or change the accepted DOM schema.
                const inputEvents=[];let inputSequence=0,inputEventSequence=0;
                function inputReport(){const value={id:'$id',sequence:++inputSequence,domSequence:sequence,
                  observedAtMs:performance.now(),scrollY:scrollY,visibilityState:document.visibilityState,
                  focused:document.hasFocus(),readyState:document.readyState,eventCount:inputEventSequence,events:inputEvents};
                  fetch('/input?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});}
                for(const type of ['pointerdown','pointerup','pointercancel','click'])document.addEventListener(type,event=>{
                  const target=event.target;inputEvents.push({sequence:++inputEventSequence,type:event.type,isTrusted:event.isTrusted,
                    target:target&&target.id?target.id:(target&&target.tagName?target.tagName:''),
                    clientX:event.clientX,clientY:event.clientY,pageX:event.pageX,pageY:event.pageY,
                    timeStamp:event.timeStamp,observedAtMs:performance.now()});
                  if(inputEvents.length>12)inputEvents.shift();inputReport();
                },{capture:true,passive:true});
                inputReport();setInterval(inputReport,250);
                </script>""".trimIndent()
        }
        fun close() {
            closed = true; runCatching { server.close() }
            clients.forEach { runCatching { it.close() } }
            workers.shutdownNow()
        }
    }
}
