package black.mouse.home

import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.WindowManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import black.mouse.home.ui.GlassDiagnostics
import black.mouse.home.ui.GlassPresentation
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicReference

/** Actual compositor-copy and glass-draw timings. The AVD result is not a
 * promise of a frame rate on the owner's physical phone.
 */
@RunWith(AndroidJUnit4::class)
class HomeGlassMotion63NativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun <T> onMain(block: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return requireNotNull(result).getOrThrow()
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 30_000
        while (SystemClock.elapsedRealtime() < end && !condition()) SystemClock.sleep(50)
        assertTrue(message, condition())
    }
    private fun digest(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes)
        .joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun owner(profile: String, url: String, windowId: String) = onMain {
        ownerOnMain(profile, url, windowId)
    }
    private fun ownerOnMain(profile: String, url: String, windowId: String): JSONObject {
        val view = activity.controller.visibleBrowserView()
        val bounds = activity.controller.browserBounds()
        val allowed = !activity.isFinishing && !activity.isDestroyed && activity.accountReady && !activity.startupLocked &&
            activity.home.profileKey == profile && !activity.home.privateMode &&
            activity.home.activeWindowId == windowId && activity.home.current?.url == url &&
            !activity.controller.overviewVisible && activity.hasWindowFocus() &&
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull() === activity &&
            view != null && bounds != null
        return JSONObject().put("allowed", allowed).put("profileMatches", activity.home.profileKey == profile)
            .put("windowMatches", activity.home.activeWindowId == windowId).put("urlMatches", activity.home.current?.url == url)
            .put("publicMode", !activity.home.privateMode).put("focused", activity.hasWindowFocus())
            .put("accountReady", activity.accountReady).put("startupLocked", activity.startupLocked)
            .put("finishing", activity.isFinishing).put("destroyed", activity.isDestroyed)
            .put("overviewVisible", activity.controller.overviewVisible)
            .put("secure", activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
            .put("resumed", ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull() === activity)
            .put("visibleBoundBrowser", view != null)
            .put("documentEpoch", activity.controller.documentEpoch)
            .put("sessionId", view?.session?.let(System::identityHashCode) ?: 0)
            .put("browserBounds", bounds?.let { JSONArray(listOf(it.left, it.top, it.right, it.bottom)) } ?: JSONObject.NULL)
    }
    private fun sameOwner(before: JSONObject, after: JSONObject) = before.getBoolean("allowed") &&
        after.getBoolean("allowed") && before.getLong("documentEpoch") == after.getLong("documentEpoch") &&
        before.getInt("sessionId") == after.getInt("sessionId") &&
        before.getJSONArray("browserBounds").toString() == after.getJSONArray("browserBounds").toString()
    private fun capture(theme: String, profile: String, url: String, windowId: String): JSONObject {
        val tag = "home63-motion-" + theme
        val image = File(evidence, tag + ".png")
        val xml = File(evidence, tag + ".xml")
        val before = owner(profile, url, windowId)
        try {
            check(before.getBoolean("allowed")) { "The motion capture must own the public fixture window" }
            assertTrue(device.takeScreenshot(image))
            check(sameOwner(before, owner(profile, url, windowId))) { "The motion capture changed owner during PNG capture" }
            device.dumpWindowHierarchy(xml)
            check(sameOwner(before, owner(profile, url, windowId))) { "The motion capture changed owner during XML capture" }
        } catch (failure: Throwable) {
            image.delete(); xml.delete()
            throw failure
        }
        val bounds = requireNotNull(device.findObject(By.res("home_glass_backdrop"))).visibleBounds
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(image.absolutePath, options)
        fun entry(file: File) = JSONObject().put("file", file.name).put("size", file.length())
            .put("sha256", digest(file.readBytes()))
        return JSONObject().put("png", entry(image)).put("xml", entry(xml))
            .put("width", options.outWidth).put("height", options.outHeight)
            .put("glassBounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
    }
    /** Observe a painted, current real page before starting the one measured
     * interval. These original PNGs are diagnostics, never replacement finals.
     */
    private fun awaitVisibleMotion(theme: String, profile: String, url: String, windowId: String, fixture: MotionPage) {
        val started = SystemClock.elapsedRealtime()
        val deadline = started + 20_000
        val observations = JSONArray()
        val trace = JSONObject().put("schema", "mouse-home63-motion-visual-readiness/v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("readinessOnly", true)
            .put("theme", theme).put("ready", false).put("startedAtElapsedRealtime", started)
            .put("deadlineElapsedRealtime", deadline).put("maximumObservations", 24)
            .put("minimumCaptureIntervalMs", 500).put("rgbTolerance", 16)
            .put("maximumReportAgeNanos", 1_000_000_000L).put("observations", observations)
        val output = File(evidence, "home63-motion-$theme-readiness.json")
        fun persist() {
            val bytes = trace.toString().toByteArray(Charsets.UTF_8)
            check(bytes.size <= 512 * 1024) { "Motion readiness trace exceeds its archive bound" }
            output.writeBytes(bytes)
        }
        var previousCaptureAt = -1L
        try {
            while (SystemClock.elapsedRealtime() < deadline && observations.length() < 24) {
                val now = SystemClock.elapsedRealtime()
                if (now >= deadline) break
                if (previousCaptureAt >= 0 && now - previousCaptureAt < 500) {
                    SystemClock.sleep(minOf(80L, 500 - (now - previousCaptureAt), deadline - now))
                    continue
                }
                val before = owner(profile, url, windowId)
                trace.put("lastOwner", before)
                check(before.getBoolean("allowed")) { "The public motion owner changed before visual readiness" }
                val domBefore = fixture.latest()
                val index = observations.length() + 1
                val image = File(evidence, "home63-motion-$theme-readiness-${index.toString().padStart(2, '0')}.png")
                val row = JSONObject().put("index", index).put("screenshot", image.name)
                    .put("ownerBefore", before).put("domBefore", domBefore ?: JSONObject.NULL)
                observations.put(row)
                previousCaptureAt = SystemClock.elapsedRealtime()
                val captureStarted = SystemClock.elapsedRealtimeNanos()
                row.put("captureStartedAtNanos", captureStarted)
                val captured = try { device.takeScreenshot(image) } catch (failure: Throwable) {
                    image.delete(); row.put("screenshotDeleted", true); throw failure
                }
                row.put("captureFinishedAtNanos", SystemClock.elapsedRealtimeNanos()).put("androidCaptureResult", captured)
                val immediateOwner = owner(profile, url, windowId)
                row.put("ownerImmediatelyAfter", immediateOwner)
                if (!sameOwner(before, immediateOwner)) {
                    image.delete(); row.put("screenshotDeleted", true)
                    fail("The public motion owner changed during visual readiness capture")
                }
                if (image.isFile) row.put("screenshotSize", image.length()).put("screenshotSha256", digest(image.readBytes()))
                persist()
                assertTrue("The actual motion readiness PNG must be saved", captured && image.isFile)
                val reportDeadline = minOf(deadline, SystemClock.elapsedRealtime() + 1000)
                var domAfter = fixture.latest()
                fun newerReport() = domAfter != null && domBefore != null &&
                    domAfter!!.getInt("frame") > domBefore.getInt("frame") &&
                    domAfter!!.getLong("receivedAtNanos") >= captureStarted
                while (!newerReport() && SystemClock.elapsedRealtime() < reportDeadline) {
                    SystemClock.sleep(minOf(50L, reportDeadline - SystemClock.elapsedRealtime()).coerceAtLeast(1L))
                    domAfter = fixture.latest()
                }
                val after = owner(profile, url, windowId)
                row.put("ownerAfter", after).put("domAfter", domAfter ?: JSONObject.NULL)
                if (!sameOwner(before, after)) {
                    image.delete(); row.put("screenshotDeleted", true)
                    fail("The public motion owner changed while observing readiness")
                }
                val pixels = readinessPixels(image, before.getJSONArray("browserBounds"))
                val reportAge = domAfter?.let { SystemClock.elapsedRealtimeNanos() - it.getLong("receivedAtNanos") }
                val fresh = newerReport() && reportAge != null && reportAge in 0L..1_000_000_000L &&
                    domAfter!!.getDouble("pageTimeMs") > domBefore!!.getDouble("pageTimeMs")
                val ready = fresh && pixels.getBoolean("matches") && SystemClock.elapsedRealtime() < deadline
                row.put("pixels", pixels).put("reportAgeNanos", reportAge ?: JSONObject.NULL)
                    .put("fresh", fresh).put("ready", ready).put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                persist()
                if (ready) { trace.put("ready", true); return }
            }
            fail("Actual motion palette pixels and a fresh page report must appear within 20s and 24 observations")
        } catch (failure: Throwable) {
            trace.put("failureType", failure.javaClass.name).put("failure", failure.message ?: failure.javaClass.simpleName)
            throw failure
        } finally {
            trace.put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime())
            persist()
        }
    }
    private fun readinessPixels(image: File, bounds: JSONArray): JSONObject {
        require(image.length() in 1..(16L * 1024 * 1024))
        val bitmap = requireNotNull(BitmapFactory.decodeFile(image.absolutePath))
        try {
            val left = bounds.getInt(0); val top = bounds.getInt(1)
            val right = bounds.getInt(2); val bottom = bounds.getInt(3)
            require(left >= 0 && top >= 0 && right <= bitmap.width && bottom <= bitmap.height && left < right && top < bottom)
            val palette = listOf(intArrayOf(239, 68, 68), intArrayOf(34, 197, 94),
                intArrayOf(59, 130, 246), intArrayOf(234, 179, 8))
            val probes = JSONArray()
            val colors = mutableSetOf<Int>()
            var matched = 0
            for (yp in listOf(25, 40, 55, 70)) for (xp in listOf(15, 25, 35, 45, 55, 65, 75, 85)) {
                val x = left + (right - left) * xp / 100
                val y = top + (bottom - top) * yp / 100
                val color = bitmap.getPixel(x, y)
                val rgb = intArrayOf((color ushr 16) and 255, (color ushr 8) and 255, color and 255)
                val match = palette.indexOfFirst { expected -> (0..2).all { kotlin.math.abs(expected[it] - rgb[it]) <= 16 } }
                if (match >= 0) { matched++; colors.add(match) }
                probes.put(JSONObject().put("x", x).put("y", y).put("rgb", JSONArray(rgb.toList())).put("paletteIndex", match))
            }
            return JSONObject().put("width", bitmap.width).put("height", bitmap.height).put("probes", probes)
                .put("matched", matched).put("distinctPaletteColors", colors.size)
                .put("matches", matched >= 24 && colors.size >= 3)
        } finally { bitmap.recycle() }
    }
    private fun sample(row: GlassPresentation) = JSONObject()
        .put("sequence", row.sequence).put("sampledAtNanos", row.sampledAtNanos)
        .put("readyAtNanos", row.readyAtNanos).put("drawnAtNanos", row.drawnAtNanos)
        .put("pixels", row.pixels).put("signature", row.signature)
    private fun sampleWithPhases(row: GlassPresentation) = sample(row)
        .put("copyRequestedAtNanos", row.copyRequestedAtNanos).put("copyCompletedAtNanos", row.copyCompletedAtNanos)
        .put("processingStartedAtNanos", row.processingStartedAtNanos).put("blurStartedAtNanos", row.blurStartedAtNanos)
        .put("blurFinishedAtNanos", row.blurFinishedAtNanos).put("processingFinishedAtNanos", row.processingFinishedAtNanos)
        .put("processingThreadId", row.processingThreadId)
        .put("processingStartedThreadCpuNanos", row.processingStartedThreadCpuNanos)
        .put("blurStartedThreadCpuNanos", row.blurStartedThreadCpuNanos)
        .put("blurFinishedThreadCpuNanos", row.blurFinishedThreadCpuNanos)
        .put("processingFinishedThreadCpuNanos", row.processingFinishedThreadCpuNanos)
    private fun phases(theme: String, start: Long, end: Long, rows: List<GlassPresentation>) {
        val trace = JSONObject().put("schema", "mouse-home63-motion-phases/v1").put("diagnosticOnly", true)
            .put("fixture", true).put("physicalPhoneVerified", false).put("theme", theme)
            .put("startedAtNanos", start).put("endedAtNanos", end)
            .put("copyCompletedMeaning", "PixelCopy worker-handler callback entry, including callback dispatch")
            .put("samples", JSONArray(rows.map(::sampleWithPhases)))
        val bytes = trace.toString().toByteArray(Charsets.UTF_8)
        check(rows.size <= 480 && bytes.size <= 512 * 1024) { "Motion phase diagnostics exceed their archive bound" }
        File(evidence, "home63-motion-$theme-phases.json").writeBytes(bytes)
    }
    /** Passive snapshots share the existing Main reads at both interval edges.
     * Their timestamps expose dispatch delay without moving the measured edges.
     * Keep preview history once at measurement end; repeated reference snapshots retain counters only.
     */
    private fun pipelineMomentOnMain(readAtNanos: Long, profile: String, url: String, windowId: String,
        includePreviewTrace: Boolean = false) =
        JSONObject().put("readAtNanos", readAtNanos)
            .put("counters", JSONObject(GlassDiagnostics.samplerSnapshot()))
            .put("preview", JSONObject(activity.controller.previewSamplerSnapshot().let {
                if (includePreviewTrace) it else it - "trace"
            }))
            .put("owner", ownerOnMain(profile, url, windowId))
            .put("readFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
    private fun persistPipeline(theme: String, trace: JSONObject) {
        val bytes = trace.toString().toByteArray(Charsets.UTF_8)
        check(trace.getJSONArray("unfilteredPresentations").length() <= 480 && bytes.size <= 512 * 1024) {
            "Motion pipeline diagnostics exceed their archive bound"
        }
        File(evidence, "home63-motion-$theme-pipeline.json").writeBytes(bytes)
    }
    private val referenceMain = Handler(Looper.getMainLooper())
    private fun <T> referenceOnMain(deadlineNanos: Long, block: () -> T): T {
        if (SystemClock.elapsedRealtimeNanos() >= deadlineNanos) throw TimeoutException()
        val task = FutureTask<T> { block() }
        check(referenceMain.post(task))
        try {
            val remaining = deadlineNanos - SystemClock.elapsedRealtimeNanos()
            if (remaining <= 0) throw TimeoutException()
            return task.get(remaining, TimeUnit.NANOSECONDS)
        }
        finally { if (!task.isDone) task.cancel(false) }
    }
    /** Failure-only reference: original acceptance is already over and remains failed.
     * Waiting for Main is bounded; the cleanup reset stays queued even after timeout.
     */
    private fun referenceAfterFailure(theme: String, profile: String, url: String, windowId: String,
        fixture: MotionPage, originalFailure: AssertionError) {
        val began = SystemClock.elapsedRealtimeNanos()
        val pauseDeadline = began + 6_000_000_000L
        val deadline = began + 11_000_000_000L
        val waits = JSONArray()
        val trace = JSONObject().put("schema", "mouse-home63-motion-reference/v1")
            .put("diagnosticOnly", true).put("fixture", true).put("physicalPhoneVerified", false)
            .put("referenceCannotPassOriginalGate", true).put("theme", theme)
            .put("originalAssertionClass", originalFailure.javaClass.name.take(160))
            .put("diagnosticStartedAtNanos", began).put("deadlineNanos", deadline)
            .put("pauseDeadlineNanos", pauseDeadline).put("referenceDurationNanos", 4_200_000_000L)
            .put("completed", false).put("pauseObservations", waits)
        try {
            val beforePause = referenceOnMain(pauseDeadline) {
                val moment = pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), profile, url, windowId)
                if (moment.getJSONObject("owner").getBoolean("allowed")) {
                    GlassDiagnostics.setPauseForFixture(true)
                    moment.put("pauseSetAtNanos", SystemClock.elapsedRealtimeNanos())
                }
                moment
            }
            trace.put("beforePause", beforePause)
            check(beforePause.getJSONObject("owner").getBoolean("allowed"))
            var quiescent: JSONObject? = null
            while (SystemClock.elapsedRealtimeNanos() < pauseDeadline && waits.length() < 64) {
                val observation = referenceOnMain(pauseDeadline) {
                    pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), profile, url, windowId)
                }
                waits.put(observation)
                check(sameOwner(beforePause.getJSONObject("owner"), observation.getJSONObject("owner")))
                val counters = observation.getJSONObject("counters")
                if (counters.getLong("fixturePauseRequested") == 1L &&
                    counters.getLong("fixturePauseObserved") == 1L && counters.getLong("activeRequestId") == 0L) {
                    quiescent = observation; break
                }
                val remainingMs = (pauseDeadline - SystemClock.elapsedRealtimeNanos()) / 1_000_000
                if (remainingMs > 0) SystemClock.sleep(minOf(100L, remainingMs))
            }
            trace.put("pauseWaitEndedAtNanos", SystemClock.elapsedRealtimeNanos())
                .put("pauseAcknowledged", quiescent != null)
            val before = quiescent ?: throw TimeoutException()
            trace.put("beforeReference", before)
            val firstDom = fixture.latest()
            val firstDomRead = SystemClock.elapsedRealtimeNanos()
            trace.put("sourceBefore", firstDom ?: JSONObject.NULL).put("sourceBeforeReadAtNanos", firstDomRead)
                .put("sourceBeforeAgeNanos", firstDom?.let { firstDomRead - it.getLong("receivedAtNanos") } ?: JSONObject.NULL)
            val start = SystemClock.elapsedRealtimeNanos()
            val endAt = start + 4_200_000_000L
            if (endAt >= deadline) throw TimeoutException()
            trace.put("startedAtNanos", start)
            while (SystemClock.elapsedRealtimeNanos() < endAt) {
                val remainingMs = (endAt - SystemClock.elapsedRealtimeNanos()) / 1_000_000
                if (remainingMs > 0) SystemClock.sleep(minOf(50L, remainingMs))
            }
            val end = SystemClock.elapsedRealtimeNanos()
            val lastDom = fixture.latest()
            val lastDomRead = SystemClock.elapsedRealtimeNanos()
            trace.put("endedAtNanos", end).put("sourceAfter", lastDom ?: JSONObject.NULL)
                .put("sourceAfterReadAtNanos", lastDomRead)
                .put("sourceAfterAgeNanos", lastDom?.let { lastDomRead - it.getLong("receivedAtNanos") } ?: JSONObject.NULL)
            val after = referenceOnMain(deadline) {
                pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), profile, url, windowId)
            }
            val beforeCounters = before.getJSONObject("counters"); val afterCounters = after.getJSONObject("counters")
            val same = sameOwner(before.getJSONObject("owner"), after.getJSONObject("owner"))
            trace.put("afterReference", after).put("sameOwnerAcrossReference", same)
                .put("requestsStartedDelta", afterCounters.getLong("requestsStarted") - beforeCounters.getLong("requestsStarted"))
                .put("publishedDelta", afterCounters.getLong("published") - beforeCounters.getLong("published"))
                .put("counterDeltaScope", "Actual quiescent Main snapshot to actual post-reference Main snapshot")
                .put("samplerStayedQuiescent", afterCounters.getLong("fixturePauseRequested") == 1L &&
                    afterCounters.getLong("fixturePauseObserved") == 1L && afterCounters.getLong("activeRequestId") == 0L &&
                    afterCounters.getLong("requestsStarted") == beforeCounters.getLong("requestsStarted") &&
                    afterCounters.getLong("published") == beforeCounters.getLong("published"))
                .put("completed", true)
        } catch (failure: Throwable) {
            trace.put("diagnosticErrorClass", failure.javaClass.name.take(160))
        } finally {
            // Do not cancel this reset if Main is busy: it must execute when Main resumes.
            val reset = FutureTask<JSONObject> {
                GlassDiagnostics.setPauseForFixture(false)
                pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), profile, url, windowId)
            }
            val posted = referenceMain.post(reset)
            trace.put("resumeEnqueued", posted)
            if (posted) {
                val remaining = deadline - SystemClock.elapsedRealtimeNanos()
                if (remaining > 0) try { trace.put("afterResume", reset.get(remaining, TimeUnit.NANOSECONDS)) }
                catch (failure: Throwable) { trace.put("resumeObservationErrorClass", failure.javaClass.name.take(160)) }
            }
            trace.put("diagnosticFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
            val bytes = trace.toString().toByteArray(Charsets.UTF_8)
            check(bytes.size <= 512 * 1024) { "Motion reference diagnostics exceed their archive bound" }
            File(evidence, "home63-motion-$theme-reference.json").writeBytes(bytes)
        }
    }
    private fun percentile(values: List<Double>, proportion: Double): Double {
        val sorted = values.sorted()
        return sorted[kotlin.math.ceil(sorted.size * proportion).toInt().coerceIn(1, sorted.size) - 1]
    }
    private fun stopped(label: String, observations: JSONArray, action: () -> Unit, ready: () -> Boolean) {
        onMain(action)
        eventually("The real " + label + " guard must become active", ready)
        SystemClock.sleep(200)
        val start = SystemClock.elapsedRealtime()
        val before = onMain { GlassDiagnostics.frames }
        SystemClock.sleep(650)
        val after = onMain { GlassDiagnostics.frames }
        observations.put(JSONObject().put("guard", label).put("before", before).put("after", after)
            .put("elapsedMs", SystemClock.elapsedRealtime() - start))
        assertEquals("No page pixels may be published during " + label, before, after)
    }

    @Test fun framePacedGlassTracksMotionAndStopsWhenHidden() {
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("The owned Home activity must be ready") {
            onMain {
                val current = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()
                if (current != null) activity = current
                current?.let { it.accountReady && !it.startupLocked && it.controller.ready } == true
            }
        }
        val original = onMain { activity.home.profileKey }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val fixture = MotionPage()
        val cases = JSONArray()
        val guards = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home63-glass-motion/v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("passed", false)
            .put("cases", cases).put("guards", guards)
        // If capture cleanup cannot be confirmed, no further UI/profile transition
        // is permitted in this process. The fatal branch terminates instrumentation.
        var nativeBlurCaptureUnsafe = false
        try {
            onMain { activity.controller.switchProfile(activity.home.newGuest()); activity.home.chooseLanguage("en") }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            onMain { activity.controller.open(fixture.url) }
            eventually("The real page must paint into a visible Gecko host") {
                fixture.latest() != null && onMain { !activity.controller.currentStatus.loading &&
                    activity.controller.visibleBrowserView()?.isShown == true && activity.hasWindowFocus() }
            }
            val windowId = onMain { activity.home.activeWindowId }
            val fixtureProfile = onMain { activity.home.profileKey }
            for (theme in listOf("light", "dark")) {
                val baseline = onMain { val n = GlassDiagnostics.frames; activity.home.chooseTheme(theme); n }
                eventually("The themed glass must publish real page copies") {
                    onMain { GlassDiagnostics.frames >= baseline + 3 }
                }
                awaitVisibleMotion(theme, fixtureProfile, fixture.url, windowId, fixture)
                lateinit var beforeMeasurement: JSONObject
                lateinit var afterMeasurement: JSONObject
                val start = SystemClock.elapsedRealtimeNanos()
                val firstSequence = onMain {
                    val readAt = SystemClock.elapsedRealtimeNanos()
                    val sequence = GlassDiagnostics.frames
                    beforeMeasurement = pipelineMomentOnMain(readAt, fixtureProfile, fixture.url, windowId)
                    sequence
                }
                val firstDom = requireNotNull(fixture.latest())
                // A real Android gesture moves the document while its authored
                // animation keeps changing the actual compositor pixels.
                assertTrue(device.swipe(device.displayWidth / 2, device.displayHeight * 3 / 4,
                    device.displayWidth / 2, device.displayHeight / 3, 30))
                val endAt = start + 4_200_000_000L
                while (SystemClock.elapsedRealtimeNanos() < endAt) SystemClock.sleep(50)
                val end = SystemClock.elapsedRealtimeNanos()
                val unfilteredRows = onMain {
                    val readAt = SystemClock.elapsedRealtimeNanos()
                    val presentations = GlassDiagnostics.presentationSnapshot(firstSequence)
                    afterMeasurement = pipelineMomentOnMain(readAt, fixtureProfile, fixture.url, windowId,
                        includePreviewTrace = true)
                    presentations
                }
                val rows = unfilteredRows.filter { it.sampledAtNanos >= start && it.drawnAtNanos <= end }
                val lastDom = requireNotNull(fixture.latest())
                val intervals = rows.zipWithNext { a, b -> (b.drawnAtNanos - a.drawnAtNanos) / 1_000_000.0 }
                val ages = rows.map { (it.drawnAtNanos - it.sampledAtNanos) / 1_000_000.0 }
                val row = JSONObject().put("theme", theme)
                    .put("startedAtNanos", start).put("endedAtNanos", end)
                    .put("sourceBefore", firstDom).put("sourceAfter", lastDom)
                    .put("samples", JSONArray(rows.map(::sample)))
                cases.put(row)
                phases(theme, start, end, rows)
                val pipeline = JSONObject().put("schema", "mouse-home63-motion-pipeline/v1")
                    .put("diagnosticOnly", true).put("fixture", true).put("physicalPhoneVerified", false)
                    .put("theme", theme).put("startedAtNanos", start).put("endedAtNanos", end)
                    .put("themedPublicationBaseline", baseline).put("firstSequence", firstSequence)
                    .put("beforeMeasurement", beforeMeasurement).put("afterMeasurement", afterMeasurement)
                    .put("afterFinalCapture", JSONObject.NULL)
                    .put("sameOwnerAcrossMeasurement", sameOwner(beforeMeasurement.getJSONObject("owner"),
                        afterMeasurement.getJSONObject("owner")))
                    .put("unfilteredScope", "sequence > firstSequence; before interval timestamp filtering")
                    .put("copyCompletedMeaning", "PixelCopy worker-handler callback entry, including callback dispatch")
                    .put("unfilteredPresentations", JSONArray(unfilteredRows.map(::sampleWithPhases)))
                    .put("filterCounts", JSONObject().put("unfiltered", unfilteredRows.size).put("accepted", rows.size)
                        .put("excludedAny", unfilteredRows.size - rows.size)
                        .put("sampledBeforeStart", unfilteredRows.count { it.sampledAtNanos < start })
                        .put("drawnAfterEnd", unfilteredRows.count { it.drawnAtNanos > end })
                        .put("bothConditions", unfilteredRows.count { it.sampledAtNanos < start && it.drawnAtNanos > end }))
                persistPipeline(theme, pipeline)
                // Capture the actual end state once, outside the measured interval,
                // before any timing assertion can fail. Readiness PNGs stay separate.
                row.put("capture", capture(theme, fixtureProfile, fixture.url, windowId))
                val afterFinalCapture = onMain {
                    pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), fixtureProfile, fixture.url, windowId)
                }
                pipeline.put("afterFinalCapture", afterFinalCapture)
                    .put("sameOwnerThroughFinalCapture", sameOwner(afterMeasurement.getJSONObject("owner"),
                        afterFinalCapture.getJSONObject("owner")))
                persistPipeline(theme, pipeline)
                try {
                    assertTrue("Frame-paced glass must exceed the old 5Hz polling cadence", rows.size >= 40)
                    assertTrue("Draw intervals must be positive", intervals.all { it > 0 })
                    assertTrue("Actual displayed page samples must change", rows.map { it.signature }.distinct().size >= 12)
                    assertTrue("At least 90 percent of glass draw intervals must be <=120ms on this AVD",
                        percentile(intervals, .90) <= 120)
                    assertTrue("At least 90 percent of displayed copies must be <=120ms old on this AVD",
                        percentile(ages, .90) <= 120)
                    assertTrue("A real swipe must move the document",
                        lastDom.getDouble("scroll") - firstDom.getDouble("scroll") > 40)
                    assertTrue("The original page animation must continue", lastDom.getInt("frame") > firstDom.getInt("frame") + 20)
                } catch (originalFailure: AssertionError) {
                    runCatching { referenceAfterFailure(theme, fixtureProfile, fixture.url, windowId, fixture, originalFailure) }
                    runCatching {
                        HomeGlassFailureProfiler.collect(evidence, theme, fixture.url, originalFailure,
                            afterFinalCapture.getJSONObject("owner")) {
                            pipelineMomentOnMain(SystemClock.elapsedRealtimeNanos(), fixtureProfile, fixture.url, windowId)
                        }
                    }
                    // Preserve the original failed evidence before any diagnostic
                    // can require terminating this instrumentation process.
                    proof.put("failure", originalFailure.javaClass.name + ": " + originalFailure.message)
                        .put("nativeRgbaDiagnosticPending", true)
                    File(evidence, "home63-glass-motion.json").writeText(proof.toString(2) + "\n")
                    try {
                        NativeBlurRgbaFeasibilityProbe.collect(instrumentation, activity, evidence,
                            theme, fixtureProfile, fixture.url, windowId, originalFailure) { fixture.latest() }
                        proof.put("nativeRgbaDiagnosticPending", false)
                    } catch (diagnosticFailure: Throwable) {
                        // Any unhandled RGBA diagnostic failure has no authoritative
                        // safe-return contract. Block the outer profile finally first.
                        nativeBlurCaptureUnsafe = true
                        try {
                            proof.put("nativeRgbaDiagnosticFatal", diagnosticFailure.javaClass.name)
                                .put("profileRestoreBlocked", true).put("passed", false)
                            val until = (diagnosticFailure as? NativeBlurRgbaCaptureCleanupUnconfirmed)?.deadlineNanos
                                ?: SystemClock.elapsedRealtimeNanos()
                            val remaining = minOf(250_000_000L, (until - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(0))
                            if (remaining > 0) {
                                val bytes = (proof.toString(2) + "\n").toByteArray(Charsets.UTF_8)
                                val flush = FutureTask<Unit> { File(evidence, "home63-glass-motion.json").writeBytes(bytes) }
                                Thread(flush, "MouseRgbaFatalProofFlush").apply { isDaemon = true; start() }
                                runCatching { flush.get(remaining, TimeUnit.NANOSECONDS) }
                            }
                        } finally {
                            // Own process only. Original FAIL was saved before arming
                            // the probe watchdog. Never restore a private/profile UI.
                            try { android.os.Process.killProcess(android.os.Process.myPid()) }
                            finally { Runtime.getRuntime().halt(70) }
                        }
                        throw originalFailure
                    }
                    throw originalFailure
                }
                row.put("p90DrawIntervalMs", percentile(intervals, .90))
                    .put("p90SampleAgeMs", percentile(ages, .90)).put("passed", true)
            }
            stopped("overview", guards, { activity.controller.showOverview() }) {
                onMain { activity.controller.overviewVisible && activity.controller.visibleBrowserView() == null }
            }
            onMain { activity.controller.select(windowId) }
            val resumedAt = onMain { GlassDiagnostics.frames }
            eventually("Page sampling must resume for the original selected window") {
                onMain { GlassDiagnostics.frames > resumedAt + 2 }
            }
            stopped("secure", guards, { activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }) {
                onMain { activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0 }
            }
            onMain { activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
            stopped("private", guards, { activity.controller.open(fixture.url + "?private", newWindow = true, isPrivate = true) }) {
                onMain { activity.home.privateMode && !activity.controller.currentStatus.loading }
            }
            proof.put("passed", true)
        } catch (failure: Throwable) {
            proof.put("failure", failure.javaClass.name + ": " + failure.message)
            throw failure
        } finally {
            File(evidence, "home63-glass-motion.json").writeText(proof.toString(2) + "\n")
            if (!nativeBlurCaptureUnsafe) onMain {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                activity.controller.closePrivate()
                activity.controller.switchProfile(original)
                assertEquals(originalWindows, activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url })
            }
            fixture.close()
        }
    }

    private class MotionPage {
        private val server = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(4)
        private val report = AtomicReference<String?>()
        private val failure = AtomicReference<Throwable?>()
        private val connections = mutableSetOf<Socket>()
        @Volatile private var closed = false
        val url = "http://127.0.0.1:" + server.localPort + "/motion"
        fun latest(): JSONObject? {
            failure.get()?.let { throw IllegalStateException("Owned motion fixture failed", it) }
            return report.get()?.let(::JSONObject)
        }
        init {
            workers.execute {
                try {
                    while (!closed) {
                        val connection = server.accept()
                        synchronized(connections) { connections.add(connection) }
                        workers.execute {
                            try {
                                connection.soTimeout = 5000
                                connection.use {
                                    val input = it.getInputStream().bufferedReader(Charsets.US_ASCII)
                                    val line = input.readLine() ?: return@execute
                                    require(line.length <= 8192)
                                    val request = line.split(' ')
                                    require(request.size == 3 && request[0] == "GET")
                                    var headers = 0
                                    while (true) {
                                        val header = requireNotNull(input.readLine())
                                        require(header.length <= 8192 && ++headers <= 64)
                                        if (header.isEmpty()) break
                                    }
                                    val path = request[1]
                                    val body: String
                                    val type: String
                                    if (path.startsWith("/report?")) {
                                        val values = path.substringAfter('?').split('&').associate { item ->
                                            item.substringBefore('=') to URLDecoder.decode(item.substringAfter('='), "UTF-8")
                                        }
                                        val observed = JSONObject().put("frame", requireNotNull(values["frame"]).toInt())
                                            .put("scroll", requireNotNull(values["scroll"]).toDouble())
                                            .put("pageTimeMs", requireNotNull(values["time"]).toDouble())
                                            .put("receivedAtNanos", SystemClock.elapsedRealtimeNanos())
                                            .put("documentHidden", requireNotNull(values["documentHidden"]).toBooleanStrict())
                                            .put("documentVisibilityState", requireNotNull(values["documentVisibilityState"]))
                                        for (key in listOf("layerTopCss", "layerBottomCss", "layerHeightCss", "innerHeightCss",
                                            "visualHeightCss", "screenHeightCss", "devicePixelRatio")) {
                                            observed.put(key, requireNotNull(values[key]).toDouble())
                                        }
                                        report.set(observed.toString()); body = "ok"; type = "text/plain"
                                    } else { body = html; type = "text/html; charset=utf-8" }
                                    val bytes = body.toByteArray(Charsets.UTF_8)
                                    val head = "HTTP/1.1 200 OK\r\nContent-Type: " + type +
                                        "\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + bytes.size + "\r\n\r\n"
                                    it.getOutputStream().apply { write(head.toByteArray(Charsets.US_ASCII)); write(bytes); flush() }
                                }
                            } catch (_: SocketTimeoutException) {
                                // Gecko may preconnect without sending a request.
                            } catch (error: Throwable) {
                                if (!closed) failure.compareAndSet(null, error)
                            } finally { synchronized(connections) { connections.remove(connection) } }
                        }
                    }
                } catch (error: Throwable) { if (!closed) failure.compareAndSet(null, error) }
            }
        }
        private val html = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mouse63 glass motion</title>
<style>html,body{margin:0}body{min-height:900vh}
#motion-viewport{position:fixed;inset:0;bottom:-25%;overflow:hidden;pointer-events:none;z-index:0}
#motion-pattern{position:absolute;top:0;bottom:0;left:-384px;right:0;will-change:transform;transform:translate3d(0,0,0);animation:motion-pan 3072ms linear infinite;
background:repeating-linear-gradient(90deg,#ef4444 0px,#ef4444 96px,#22c55e 96px,#22c55e 192px,#3b82f6 192px,#3b82f6 288px,#eab308 288px,#eab308 384px)}
@keyframes motion-pan{from{transform:translate3d(0,0,0)}to{transform:translate3d(384px,0,0)}}
main{position:relative;z-index:1}h1{margin:0;padding:80px 16px;font:24px sans-serif;color:#111}
.mark{height:45vh;border-bottom:4px solid #222;font:20px sans-serif;padding-left:20px}</style>
<div id="motion-viewport" aria-hidden="true"><div id="motion-pattern"></div></div>
<main><h1>Mouse63 glass motion fixture</h1><div id="marks"></div></main>
<script>
const marks=document.getElementById('marks');
for(let i=0;i<20;i++){const mark=document.createElement('div');mark.className='mark';mark.textContent='Real page row '+i;marks.append(mark);}
const layer=document.getElementById('motion-viewport');
let frame=0,lastReport=0;
function tick(now){
  frame++;
  // CSS moves the static texture without an inline-style mutation on each rAF.
  // Its 25% bottom overscan covers the native glass below the fixed viewport;
  // texture height stays 1.25 viewports, independent of the 900vh real document.
  if(now-lastReport>150){
    lastReport=now;
    const rect=layer.getBoundingClientRect();
    fetch('/report?frame='+frame+'&scroll='+scrollY+'&time='+now+
      '&layerTopCss='+rect.top+'&layerBottomCss='+rect.bottom+'&layerHeightCss='+rect.height+
      '&innerHeightCss='+innerHeight+'&visualHeightCss='+(visualViewport?visualViewport.height:innerHeight)+
      '&screenHeightCss='+screen.height+'&devicePixelRatio='+devicePixelRatio+
      '&documentHidden='+document.hidden+'&documentVisibilityState='+encodeURIComponent(document.visibilityState),{cache:'no-store'}).catch(()=>{});
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
</script>"""
        fun close() {
            closed = true
            server.close()
            synchronized(connections) { connections.toList().forEach { runCatching { it.close() } } }
            workers.shutdownNow()
        }
    }
}
