package black.mouse.home

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.roundToInt

/** Local authored 100dvh and 100lvh scroll-snap feeds, not a YouTube/phone test.
 * The real engine decodes VP8, Android delivers the swipe/clicks, and screenshots
 * prove moving two-dimensional video continues beside the floating capsules.
 */
@RunWith(AndroidJUnit4::class)
class HomeShortsViewportNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun <T> onMain(block: () -> T): T {
        val result = AtomicReference<T>()
        instrumentation.runOnMainSync { result.set(block()) }
        return result.get()
    }
    private fun eventually(message: String, test: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (test()) return
            SystemClock.sleep(80)
        }
        fail(message)
    }
    private fun array(rect: Rect) = JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom))
    private fun rect(value: JSONArray) = Rect(value.getInt(0), value.getInt(1), value.getInt(2), value.getInt(3))

    @Test fun dynamicFullHeightVideoAndNativeSnapControls() {
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Home must be ready for the local video fixture") {
            onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()?.let {
                        activity = it
                        it.accountReady && !it.startupLocked && it.controller.ready
                    } == true
            }
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val video = instrumentation.context.assets.open("home62-shorts-viewport.webm").use { it.readBytes() }
        val fixture = SnapPage(video)
        val cases = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home62-shorts-viewport/v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("cases", cases)
            .put("videoAssetSha256", sha256(video))
        var profile: String? = null
        var url: String? = null
        var phase = "setup"
        try {
            device.setOrientationNatural()
            onMain { activity.controller.switchProfile(activity.home.newGuest()); activity.home.chooseLanguage("en") }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            profile = onMain { activity.home.profileKey }
            for (theme in listOf("light", "dark")) {
                phase = "$theme-start"
                url = fixture.url(theme)
                onMain { activity.home.chooseTheme(theme); activity.controller.open(requireNotNull(url)) }
                eventually("The video page must report its loaded DOM") { (fixture.report(theme)?.getInt("readyState") ?: 0) >= 2 }
                clickPage("Start video")
                val row = JSONObject().put("theme", theme)
                cases.put(row)
                phase = "$theme-dvh"
                var startPlaybackBaseline: JSONObject? = null
                val dvh = capture(theme, "dvh", requireNotNull(profile), requireNotNull(url), fixture) {
                    // The first RVFC can precede Android's initial page paint.
                    // Observe one natural cycle after the real Start action,
                    // within this same deadline, before the one original PNG.
                    eventually("User-started video must reach its first phase in the next natural video cycle") {
                        fixture.report(theme)?.let {
                            if (!freshFrame(it) || it.getBoolean("paused") || it.getInt("index") != 0 ||
                                it.getString("mode") != "dvh") return@let false
                            if (startPlaybackBaseline == null) {
                                startPlaybackBaseline = it
                                row.put("startPlaybackBaseline", it)
                            }
                            val baseline = requireNotNull(startPlaybackBaseline)
                            it.getString("loadId") == baseline.getString("loadId") &&
                                frameCycle(it) == frameCycle(baseline) + 1 &&
                                it.getDouble("time") in .6..3.5 && frameTime(it) in .6..3.5
                        } == true
                    }
                }
                row.put("dvh", dvh)
                assertCapturedPaint(dvh, fullHeight = false)
                val dvhDom = dvh.getJSONObject("dom")
                assertEquals(frameCycle(requireNotNull(startPlaybackBaseline)) + 1, frameCycle(dvhDom))
                assertEquals("dvh", dvhDom.getString("mode"))
                val dvhVideo = dvhDom.getJSONArray("video")
                assertEquals("A site's authored dynamic viewport must retain its CSS height",
                    dvhDom.getJSONArray("viewport").getDouble(1), dvhVideo.getDouble(3) - dvhVideo.getDouble(1), 1.5)
                val dvhNative = dvh.getJSONObject("native")
                val dvhSurface = rect(dvhNative.getJSONArray("surface")); val dvhBar = rect(dvhNative.getJSONArray("bar"))
                val videoBottom = dvhSurface.top + dvhVideo.getDouble(3) * dvhDom.getDouble("dpr")
                val gapSamples = JSONArray(); row.put("dvhGapSamples", gapSamples)
                // A 100dvh site may intentionally end above the floating bar.
                // Its authored gray must remain there, not a copied final video row.
                if (videoBottom + 16 < dvhBar.bottom) {
                    val picture = requireNotNull(BitmapFactory.decodeFile(File(evidence, dvh.getJSONObject("screenshot").getString("file")).path))
                    try {
                        val y = kotlin.math.ceil(videoBottom).toInt() + 8
                        for (x in listOf(dvhSurface.left + (dvhSurface.width() * .015).roundToInt(),
                            dvhSurface.right - 1 - (dvhSurface.width() * .015).roundToInt())) {
                            val pixel = picture.getPixel(x, y)
                            val red = pixel ushr 16 and 255; val green = pixel ushr 8 and 255; val blue = pixel and 255
                            gapSamples.put(JSONObject().put("x", x).put("y", y).put("red", red).put("green", green).put("blue", blue))
                            assertTrue("Authored gray below a 100dvh video must not be replaced with stretched video pixels",
                                listOf(red, green, blue).all { abs(it - 128) <= 12 })
                        }
                    } finally { picture.recycle() }
                }
                clickPage("Use full viewport")
                eventually("The full-viewport change must have a fresh actual video observation") {
                    fixture.report(theme)?.let { it.getString("mode") == "lvh" && freshFrame(it) } == true
                }
                val fullViewportBaseline = requireNotNull(fixture.report(theme))
                row.put("fullViewportBaseline", fullViewportBaseline)
                phase = "$theme-first-frame"
                val first = capture(theme, "first", requireNotNull(profile), requireNotNull(url), fixture) {
                    // Observe one natural 12-second cycle after the layout change.
                    // RVFC is decoder/compositor telemetry, not an Android paint fence;
                    // the one final PNG below must independently contain this layout.
                    eventually("The full viewport must reach its first phase in the next natural video cycle") {
                        fixture.report(theme)?.let { it.getString("mode") == "lvh" && !it.getBoolean("paused") &&
                            freshFrame(it) && frameCycle(it) == frameCycle(fullViewportBaseline) + 1 &&
                            it.getDouble("time") in .6..3.5 && frameTime(it) in .6..3.5 } == true
                    }
                }
                row.put("first", first)
                assertCapturedPaint(first, fullHeight = true)
                val firstDom = first.getJSONObject("dom")
                assertTrue("The captured first frame must remain in the asset's first color phase",
                    firstDom.getDouble("time") >= .6 && firstDom.getDouble("time") < 6 &&
                        frameTime(firstDom) >= .6 && frameTime(firstDom) < 6)
                assertEquals(frameCycle(fullViewportBaseline) + 1, frameCycle(firstDom))
                phase = "$theme-moving-frame"
                val advanced = capture(theme, "advanced", requireNotNull(profile), requireNotNull(url), fixture) {
                    eventually("The same decoded video must reach its second color phase at least three seconds after the captured first frame") {
                        fixture.report(theme)?.let {
                            !it.getBoolean("paused") && it.getString("loadId") == firstDom.getString("loadId") &&
                                it.getInt("index") == 0 && freshFrame(it) && frameCycle(it) == frameCycle(firstDom) &&
                                it.getDouble("time") in 6.5..9.5 && frameTime(it) in 6.5..9.5 &&
                                it.getDouble("time") - firstDom.getDouble("time") >= 3 &&
                                frameTime(it) - frameTime(firstDom) >= 3 &&
                                it.getJSONObject("frame").getDouble("mediaTime") - firstDom.getJSONObject("frame").getDouble("mediaTime") >= 3
                        } == true
                    }
                }
                row.put("advanced", advanced)
                assertCapturedPaint(advanced, fullHeight = true)
                val advancedDom = advanced.getJSONObject("dom")
                assertTrue("The captured advanced frame must remain in the asset's second color phase without wrapping",
                    advancedDom.getDouble("time") >= 6.5 && advancedDom.getDouble("time") < 12 &&
                        frameTime(advancedDom) >= 6.5 && frameTime(advancedDom) < 12)
                assertEquals(frameCycle(firstDom), frameCycle(advancedDom))
                assertTrue("The observed video frames must advance in the same natural cycle",
                    frameTime(advancedDom) - frameTime(firstDom) >= 3 &&
                        advancedDom.getJSONObject("frame").getDouble("mediaTime") - firstDom.getJSONObject("frame").getDouble("mediaTime") >= 3)
                assertEquals(dvhDom.getString("loadId"), firstDom.getString("loadId"))
                assertEquals("lvh", firstDom.getString("mode")); assertEquals("lvh", advancedDom.getString("mode"))
                assertEquals(firstDom.getString("loadId"), advancedDom.getString("loadId"))
                assertEquals(0, firstDom.getInt("index")); assertEquals(0, advancedDom.getInt("index"))
                assertTrue("The actual media clock must progress", advancedDom.getDouble("time") - firstDom.getDouble("time") >= 3)
                val firstNative = first.getJSONObject("native")
                val surface = rect(firstNative.getJSONArray("surface"))
                val bar = rect(firstNative.getJSONArray("bar"))
                val band = Rect(surface.left, bar.top + 8, surface.right, bar.bottom - 12)
                assertTrue("The sample is beside the capsules, below the bar's upper edge", band.height() >= 32)
                val xSamples = listOf(surface.left + (surface.width() * .015).roundToInt(),
                    surface.right - 1 - (surface.width() * .015).roundToInt())
                val ranges = mutableListOf<Int>()
                val a = requireNotNull(BitmapFactory.decodeFile(File(evidence, first.getJSONObject("screenshot").getString("file")).path))
                val b = requireNotNull(BitmapFactory.decodeFile(File(evidence, advanced.getJSONObject("screenshot").getString("file")).path))
                try {
                    for (image in listOf(a, b)) for (x in xSamples) ranges += verticalRange(image, x, band)
                    val change = temporalDifference(a, b, xSamples, band)
                    row.put("lowerBand", JSONObject().put("rect", array(band)).put("xSamples", JSONArray(xSamples))
                        .put("channelRanges", JSONArray(ranges)).put("temporalMeanDifference", change))
                    for (dom in listOf(firstDom, advancedDom)) {
                        val videoBottom = surface.top + dom.getJSONArray("video").getDouble(3) * dom.getDouble("dpr")
                        assertTrue("A real 100lvh video must extend behind the entire floating address row", videoBottom >= bar.bottom - 2)
                    }
                    assertTrue("Video rows must continue beside the capsules, without a stretched last row or blank band", ranges.all { it >= 60 })
                    assertTrue("The lower page must display the second real video frame", change >= 40)
                } finally { a.recycle(); b.recycle() }
                phase = "$theme-swipe"
                val from = listOf(surface.centerX(), surface.top + surface.height() * 3 / 4)
                // A half-card drag loses distance to APZ's initial touch threshold
                // and can snap back unless the release velocity supplies a fling.
                // Cross the measured midpoint with one real gesture and margin.
                val to = listOf(surface.centerX(), surface.top + surface.height() / 8)
                val cardHeightPx = firstDom.getDouble("clientHeight") * firstDom.getDouble("dpr")
                val travelPx = (from[1] - to[1]).toDouble()
                assertTrue("The single native swipe must cross 60% of the actual card without spanning two cards",
                    travelPx >= cardHeightPx * .60 && travelPx < cardHeightPx)
                assertTrue(device.swipe(from[0], from[1], to[0], to[1], 30))
                row.put("swipe", JSONObject().put("from", JSONArray(from)).put("to", JSONArray(to)).put("steps", 30))
                eventually("A real vertical swipe must settle on and play the second video") {
                    fixture.report(theme)?.let {
                        it.getInt("index") == 1 && !it.getBoolean("paused") && it.getDouble("time") > .3 &&
                            abs(it.getDouble("scrollTop") - it.getDouble("clientHeight")) <= 1
                    } == true
                }
                clickPage("Card control 2")
                eventually("The next card's actual DOM control must receive its native tap") {
                    fixture.report(theme)?.let { it.getJSONArray("clicks").getInt(1) == 1 && freshFrame(it) &&
                        abs(it.getDouble("scrollTop") - it.getDouble("clientHeight")) <= 1 } == true
                }
                val nextTapBaseline = requireNotNull(fixture.report(theme))
                row.put("nextTapBaseline", nextTapBaseline)
                val next = capture(theme, "next", requireNotNull(profile), requireNotNull(url), fixture) {
                    eventually("The tapped second card must present the next natural cycle in its settled layout") {
                        fixture.report(theme)?.let { it.getInt("index") == 1 && !it.getBoolean("paused") && freshFrame(it) &&
                            frameCycle(it) == frameCycle(nextTapBaseline) + 1 && it.getDouble("time") in .6..3.5 &&
                            frameTime(it) in .6..3.5 && it.getJSONArray("clicks").getInt(1) == 1 &&
                            abs(it.getDouble("scrollTop") - it.getDouble("clientHeight")) <= 1 } == true
                    }
                }
                row.put("next", next)
                assertCapturedPaint(next, fullHeight = true)
                val nextDom = next.getJSONObject("dom")
                assertEquals(frameCycle(nextTapBaseline) + 1, frameCycle(nextDom))
                assertTrue("The settled second card must be captured in its observed first phase",
                    nextDom.getDouble("time") >= .6 && nextDom.getDouble("time") < 6 &&
                        frameTime(nextDom) >= .6 && frameTime(nextDom) < 6)
                assertEquals(firstDom.getString("loadId"), nextDom.getString("loadId"))
                assertEquals("lvh", nextDom.getString("mode"))
                assertEquals(1, nextDom.getInt("index")); assertEquals(1, nextDom.getInt("loads"))
                assertTrue(nextDom.getDouble("scrollTop") >= nextDom.getDouble("clientHeight") * .95)
                assertEquals("The captured second card must remain at its actual final snap position",
                    nextDom.getDouble("clientHeight"), nextDom.getDouble("scrollTop"), 1.0)
                for (i in 0..3) assertEquals(firstDom.getJSONArray("video").getDouble(i), nextDom.getJSONArray("video").getDouble(i), 1.5)
            }
            proof.put("passed", true)
            File(evidence, "home62-shorts-viewport.json").writeText(proof.toString(2))
        } catch (failure: Throwable) {
            proof.put("passed", false).put("phase", phase).put("errorType", failure.javaClass.name)
                .put("errorMessage", failure.message ?: JSONObject.NULL)
            if (profile != null && url != null && captureAllowed(requireNotNull(profile), requireNotNull(url))) {
                runCatching {
                    val file = File(evidence, "home62-shorts-viewport-failed.png")
                    device.takeScreenshot(file)
                    if (!captureAllowed(requireNotNull(profile), requireNotNull(url))) file.delete()
                }
                runCatching { proof.put("lastNative", geometry()) }
            }
            runCatching { proof.put("lastDom", fixture.report(phase.substringBefore('-')) ?: JSONObject.NULL) }
            File(evidence, "home62-shorts-viewport-failed.json").writeText(proof.toString(2))
            throw failure
        } finally {
            fixture.close()
            device.unfreezeRotation()
            onMain {
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
            }
            assertEquals(originalWindows, onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } })
        }
    }

    private fun clickPage(label: String) {
        if (Build.VERSION.SDK_INT >= 34) assertTrue(instrumentation.uiAutomation.clearCache())
        val button = requireNotNull(device.wait(Until.findObject(By.text(label)), 10000)) { "Real page control not found: $label" }
        assertTrue(button.isEnabled)
        button.click()
    }

    private fun captureAllowed(profile: String, url: String): Boolean = onMain {
        activity.accountReady && !activity.startupLocked && activity.home.profileKey == profile &&
            !activity.home.privateMode && activity.home.current?.url == url && !activity.controller.overviewVisible &&
            activity.hasWindowFocus() && activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
    }

    private fun frameTime(dom: JSONObject) = dom.getJSONObject("frame").getDouble("phaseTime")
    private fun frameCycle(dom: JSONObject) = dom.getJSONObject("frame").getInt("cycle")
    private fun validFrameClock(frame: JSONObject): Boolean {
        val raw = frame.optDouble("mediaTime")
        val duration = frame.optDouble("duration")
        val phase = frame.optDouble("phaseTime")
        return raw.isFinite() && raw >= 0 && duration == 12.0 && phase.isFinite() && phase >= 0 && phase < duration &&
            abs(phase - raw % duration) <= .000001 && frame.optInt("cycle", -1) == kotlin.math.floor(raw / duration).toInt()
    }
    private fun freshFrame(dom: JSONObject): Boolean {
        val frame = dom.optJSONObject("frame") ?: return false
        val time = frame.optDouble("phaseTime")
        val age = dom.optDouble("reportedAtMs") - frame.optDouble("observedAtMs")
        return frame.optInt("presentedFrames") > 0 && validFrameClock(frame) && age.isFinite() && age in 0.0..1000.0 &&
            abs(dom.optDouble("time") - time) <= .5 &&
            SystemClock.elapsedRealtime() - dom.optLong("receivedAtMs", -1) in 0L..1000L
    }

    private fun assertCapturedPaint(snapshot: JSONObject, fullHeight: Boolean) {
        val dom = snapshot.getJSONObject("dom")
        val before = snapshot.getJSONObject("domBefore")
        val timing = snapshot.getJSONObject("captureTiming")
        for ((value, at) in listOf(before to timing.getLong("screenshotStartedAtMs"), dom to timing.getLong("domReadAtMs"))) {
            val frame = value.getJSONObject("frame")
            assertTrue("The saved video frame observation must be fresh and agree with the actual media clock",
                frame.getInt("presentedFrames") > 0 && validFrameClock(frame) &&
                    value.getDouble("reportedAtMs") - frame.getDouble("observedAtMs") in 0.0..1000.0 &&
                    abs(value.getDouble("time") - frameTime(value)) <= .5 &&
                    at - value.getLong("receivedAtMs") in 0L..1000L)
        }
        // A fast screenshot can finish between the fixture's 150 ms reports.
        // Preserve both raw reads; never claim a later observation when they are equal.
        assertTrue("The raw frame observations must remain ordered across the screenshot",
            dom.getInt("sequence") >= before.getInt("sequence") &&
                dom.getLong("receivedAtMs") >= before.getLong("receivedAtMs") &&
                dom.getJSONObject("frame").getInt("presentedFrames") >= before.getJSONObject("frame").getInt("presentedFrames") &&
                dom.getJSONObject("frame").getDouble("mediaTime") >= before.getJSONObject("frame").getDouble("mediaTime"))
        assertEquals(before.getString("loadId"), dom.getString("loadId"))
        assertEquals(before.getString("mode"), dom.getString("mode"))
        assertEquals(before.getInt("index"), dom.getInt("index"))
        assertEquals(frameCycle(before), frameCycle(dom))
        val control = dom.getJSONArray("control")
        val video = dom.getJSONArray("video")
        val width = video.getDouble(2) - video.getDouble(0)
        val height = video.getDouble(3) - video.getDouble(1)
        val expected = listOf(video.getDouble(0) + width / 4, video.getDouble(1) + height / 4,
            video.getDouble(0) + width * 3 / 4, video.getDouble(1) + height / 4 + 52)
        for (i in 0..3) assertEquals("The measured card control must retain its authored geometry", expected[i], control.getDouble(i), 1.5)
        val left = control.getDouble(0); val top = control.getDouble(1)
        val right = control.getDouble(2); val bottom = control.getDouble(3)
        val black = listOf(left + 1 to top + 8, right - 1 to top + 8, left + 1 to bottom - 8,
            right - 1 to bottom - 8, left + 8 to top + 1, right - 8 to top + 1,
            left + 8 to bottom - 1, right - 8 to bottom - 1)
        val white = listOf(left + 8 to top + 8, right - 8 to top + 8, left + 8 to bottom - 8, right - 8 to bottom - 8)
        val picture = requireNotNull(BitmapFactory.decodeFile(File(evidence, snapshot.getJSONObject("screenshot").getString("file")).path))
        try {
            fun channels(point: Pair<Double, Double>): List<Int> {
                val x = (point.first * dom.getDouble("dpr")).roundToInt()
                val y = (point.second * dom.getDouble("dpr")).roundToInt()
                assertTrue("The actual card control samples must remain on screen", x in 0 until picture.width && y in 0 until picture.height)
                val pixel = picture.getPixel(x, y)
                return listOf(16, 8, 0).map { pixel ushr it and 255 }
            }
            assertTrue("The screenshot must paint the card control border at its measured DOM position",
                black.all { channels(it).all { channel -> channel <= 12 } })
            assertTrue("The screenshot must paint the card control white inset at its measured DOM position",
                white.all { channels(it).all { channel -> channel >= 243 } })
            if (fullHeight) {
                val surface = rect(snapshot.getJSONObject("native").getJSONArray("surface"))
                val bar = rect(snapshot.getJSONObject("native").getJSONArray("bar"))
                val xs = listOf(surface.left + (surface.width() * .015).roundToInt(), surface.right - 1 - (surface.width() * .015).roundToInt())
                for (x in xs) for (y in bar.top + 8 until bar.bottom - 12) {
                    val pixel = picture.getPixel(x, y)
                    val rgb = listOf(16, 8, 0).map { pixel ushr it and 255 }
                    // Authored gray permits each channel within 128 +/- 12.
                    // Every video row must therefore exceed its entire 24-level span.
                    assertTrue("A captured full-height video row is authored gray at ($x,$y)", rgb.max() - rgb.min() > 24)
                }
            }
        } finally { picture.recycle() }
    }

    private fun capture(theme: String, tag: String, profile: String, url: String, fixture: SnapPage,
                        awaitFrame: () -> Unit = {}): JSONObject {
        val startedAt = SystemClock.elapsedRealtime()
        assertTrue("Only the owned public local fixture can be captured", captureAllowed(profile, url))
        val native = geometry()
        val geometryReadyAt = SystemClock.elapsedRealtime()
        assertEquals("The actual rendering surface must continue for the whole screen height",
            native.getJSONArray("root").toString(), native.getJSONArray("surface").toString())
        val file = File(evidence, "home62-shorts-viewport-$theme-$tag.png")
        // Native hierarchy/geometry reads can wait for accessibility idle. Await
        // the real media phase after that work, immediately before the one capture.
        awaitFrame()
        val before = requireNotNull(fixture.report(theme))
        val screenshotStartedAt = SystemClock.elapsedRealtime()
        assertTrue(device.takeScreenshot(file))
        val screenshotFinishedAt = SystemClock.elapsedRealtime()
        // Bind the media probe before subsequent main-thread/file/decode work.
        val dom = requireNotNull(fixture.report(theme))
        val domReadAtMs = SystemClock.elapsedRealtime()
        if (!captureAllowed(profile, url)) { file.delete(); fail("The fixture changed while capturing") }
        val bytes = file.readBytes()
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        assertEquals("The authored feed must own the swipe without scrolling the outer document",
            0.0, dom.getDouble("rootScrollY"), 1.0)
        for (name in listOf("root", "body")) {
            val ancestor = dom.getJSONObject(name)
            assertEquals("The authored video must not sit inside a clipping $name", "visible", ancestor.getString("overflowX"))
            assertEquals("The authored video must not sit inside a clipping $name", "visible", ancestor.getString("overflowY"))
        }
        return JSONObject().put("dom", dom).put("domBefore", before).put("native", native)
            .put("captureTiming", JSONObject().put("startedAtMs", startedAt).put("geometryReadyAtMs", geometryReadyAt)
                .put("screenshotStartedAtMs", screenshotStartedAt).put("screenshotFinishedAtMs", screenshotFinishedAt)
                .put("domReadAtMs", domReadAtMs)
                .put("sequenceBefore", before.getInt("sequence")).put("timeBefore", before.getDouble("time")))
            .put("screenshot", JSONObject().put("file", file.name).put("size", bytes.size).put("sha256", sha256(bytes))
                .put("width", options.outWidth).put("height", options.outHeight))
    }

    private fun geometry(): JSONObject {
        val bar = HomeNativeNavigation.action(device, "home_address_bar").visibleBounds
        return onMain {
            fun findSurface(view: View): SurfaceView? {
                if (view is SurfaceView) return view
                if (view is ViewGroup) for (i in 0 until view.childCount) findSurface(view.getChildAt(i))?.let { return it }
                return null
            }
            fun bounds(view: View): Rect {
                val origin = IntArray(2); view.getLocationOnScreen(origin)
                return Rect(origin[0], origin[1], origin[0] + view.width, origin[1] + view.height)
            }
            val view = requireNotNull(activity.controller.visibleBrowserView())
            JSONObject().put("root", array(bounds(activity.window.decorView)))
                .put("surface", array(bounds(requireNotNull(findSurface(view)))))
                .put("bar", array(bar)).put("theme", activity.home.theme)
        }
    }

    private fun verticalRange(image: Bitmap, x: Int, band: Rect): Int = listOf(16, 8, 0).maxOf { shift ->
        var min = 255; var max = 0
        for (y in band.top until band.bottom) {
            val channel = image.getPixel(x, y) ushr shift and 255
            min = minOf(min, channel); max = maxOf(max, channel)
        }
        max - min
    }
    private fun temporalDifference(a: Bitmap, b: Bitmap, xs: List<Int>, band: Rect): Double {
        var total = 0L; var count = 0
        for (x in xs) for (y in band.top until band.bottom) for (shift in listOf(16, 8, 0)) {
            total += abs((a.getPixel(x, y) ushr shift and 255) - (b.getPixel(x, y) ushr shift and 255))
            count++
        }
        return total.toDouble() / count
    }
    private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    /** Loopback only, bounded headers/reports, three workers, closed with the test. */
    private class SnapPage(private val video: ByteArray) {
        private val server = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(3)
        private val reports = ConcurrentHashMap<String, String>()
        private val loads = ConcurrentHashMap<String, AtomicInteger>()
        private val sockets = ConcurrentHashMap.newKeySet<Socket>()
        private val failure = AtomicReference<Throwable>()
        @Volatile private var closed = false
        init {
            Thread({
                while (!closed) {
                    try {
                        val connection = server.accept(); sockets.add(connection)
                        workers.execute {
                            try { connection.use { handle(it) } }
                            catch (error: Exception) { if (!closed && error !is java.io.IOException) failure.compareAndSet(null, error) }
                            finally { sockets.remove(connection) }
                        }
                    } catch (error: Exception) { if (!closed) failure.compareAndSet(null, error) }
                }
            }, "mouse-shorts-viewport-fixture").apply { isDaemon = true; start() }
        }
        fun url(theme: String) = "http://127.0.0.1:${server.localPort}/page/$theme"
        fun report(theme: String): JSONObject? {
            failure.get()?.let { throw AssertionError("Local viewport fixture failed", it) }
            return reports[theme]?.let(::JSONObject)
        }
        private fun handle(connection: Socket) {
            connection.soTimeout = 3000
            val input = connection.getInputStream().buffered()
            val header = StringBuilder()
            while (!header.endsWith("\r\n\r\n") && header.length < 16384) {
                val byte = input.read(); if (byte == -1) return
                header.append(byte.toChar())
            }
            check(header.length < 16384)
            val target = header.toString().substringBefore("\r\n").split(' ').getOrNull(1).orEmpty()
            var bytes = ByteArray(0); var type = "text/plain"
            when {
                target == "/video.webm" -> { bytes = video; type = "video/webm" }
                target.startsWith("/page/") -> {
                    val theme = target.removePrefix("/page/")
                    check(theme in setOf("light", "dark"))
                    val load = loads.computeIfAbsent(theme) { AtomicInteger() }.incrementAndGet()
                    reports.remove(theme)
                    bytes = html(theme, load).toByteArray(Charsets.UTF_8); type = "text/html; charset=utf-8"
                }
                target.startsWith("/report?data=") -> {
                    val raw = URLDecoder.decode(target.substringAfter("/report?data="), "UTF-8")
                    val value = JSONObject(raw); val theme = value.getString("theme")
                    check(theme in setOf("light", "dark"))
                    value.put("receivedAtMs", SystemClock.elapsedRealtime())
                    reports.compute(theme) { _, prior ->
                        if (prior == null || value.getInt("sequence") > JSONObject(prior).getInt("sequence")) value.toString() else prior
                    }
                }
            }
            connection.getOutputStream().apply {
                write("HTTP/1.1 200 OK\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
                write(bytes); flush()
            }
        }
        private fun html(theme: String, loads: Int): String = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Local vertical video fixture</title><style>
            html,body{margin:0;width:100%;background:#808080}
            #feed{height:100dvh;width:100%;overflow-y:auto;scroll-snap-type:y mandatory;overscroll-behavior-y:contain;scrollbar-width:none}
            article{height:100%;width:100%;scroll-snap-align:start;position:relative;overflow:hidden}
            video{display:block;width:100%;height:100%;object-fit:cover}
            button{position:absolute;top:25%;left:25%;width:50%;height:52px;font:18px sans-serif;border:2px solid black;background:white;color:black}
            #start{position:fixed;top:15%;z-index:2}#expand{position:fixed;top:45%;z-index:2}
            </style><main id="feed"><article><video muted loop playsinline preload="auto" src="/video.webm"></video><button>Card control 1</button></article>
            <article><video muted loop playsinline preload="auto" src="/video.webm"></video><button>Card control 2</button></article></main><button id="start">Start video</button><button id="expand">Use full viewport</button>
            <script>
            const feed=document.getElementById('feed'),videos=Array.from(document.querySelectorAll('video')),clicks=[0,0];
            const controls=Array.from(document.querySelectorAll('article button'));
            const loadId='${UUID.randomUUID()}';let index=0,started=false,sequence=0,pending=false,viewportMode='dvh';
            const frames=videos.map(()=>({presentedFrames:0,mediaTime:0,duration:0,phaseTime:0,cycle:0,observedAtMs:0}));
            // Passive video-frame observations only: never seek, restart or play.
            // RVFC is not an Android presentation fence; native PNG checks remain mandatory.
            videos.forEach((video,i)=>{
              if(typeof video.requestVideoFrameCallback!=='function')return;
              function observed(now,metadata){const frame=frames[i];
                frame.presentedFrames=metadata.presentedFrames;frame.mediaTime=metadata.mediaTime;frame.observedAtMs=now;
                // Pinned Gecko exposes cumulative frame PTS across natural loops.
                // Preserve it verbatim; derive the phase using this exact asset's observed duration.
                frame.duration=video.duration;frame.phaseTime=metadata.mediaTime%video.duration;
                frame.cycle=Math.floor(metadata.mediaTime/video.duration);
                video.requestVideoFrameCallback(observed);}
              video.requestVideoFrameCallback(observed);
            });
            const touchCounts={touchstart:0,touchmove:0,touchend:0,touchcancel:0},touchEvents=[],scrollEvents=[];
            let maxScrollTop=0;
            function keepEvent(list,value){list.push(value);if(list.length>16)list.shift();}
            // Passive, bounded diagnostics distinguish an undelivered gesture
            // from an actual scroll that snaps back; they never move the feed.
            Object.keys(touchCounts).forEach(type=>feed.addEventListener(type,event=>{
              touchCounts[type]++;const point=event.changedTouches[0];
              keepEvent(touchEvents,[type,Math.round(event.timeStamp),point?point.clientX:null,point?point.clientY:null]);
            },{passive:true}));
            // Keep the document in normal flow: only the authored feed is a snap scroller.
            // A viewport-sized, overflow-hidden ancestor would clip the 100lvh video.
            // Contain scroll handoff so the normal-flow root does not steal the feed's swipe.
            function box(element){const r=element.getBoundingClientRect(),s=getComputedStyle(element);
              return {rect:[r.left,r.top,r.right,r.bottom],overflowX:s.overflowX,overflowY:s.overflowY,
                height:s.height,clientHeight:element.clientHeight,scrollHeight:element.scrollHeight};}
            function report(){if(pending)return;pending=true;const v=videos[index],r=v.getBoundingClientRect(),c=controls[index].getBoundingClientRect();
              const data={theme:'$theme',loadId,loads:$loads,sequence:++sequence,index,time:v.currentTime,paused:v.paused,mode:viewportMode,
                readyState:v.readyState,video:[r.left,r.top,r.right,r.bottom],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
                control:[c.left,c.top,c.right,c.bottom],frame:frames[index],reportedAtMs:performance.now(),
                root:box(document.documentElement),body:box(document.body),rootScrollY:scrollY,
                clicks,scrollTop:feed.scrollTop,clientHeight:feed.clientHeight,
                gesture:{touchCounts,touchEvents,scrollEvents,maxScrollTop}};
              fetch('/report?data='+encodeURIComponent(JSON.stringify(data)),{cache:'no-store'}).catch(()=>{}).finally(()=>{pending=false});}
            document.getElementById('start').onclick=()=>{started=true;videos[0].play().then(report);document.getElementById('start').remove();};
            document.getElementById('expand').onclick=()=>{viewportMode='lvh';feed.style.height='100lvh';document.getElementById('expand').remove();requestAnimationFrame(report);};
            document.querySelectorAll('article button').forEach((button,i)=>button.onclick=()=>{clicks[i]++;report();});
            feed.addEventListener('scroll',()=>{const next=Math.max(0,Math.min(1,Math.round(feed.scrollTop/feed.clientHeight)));
              if(next!==index){videos[index].pause();index=next;if(started)videos[index].play().catch(()=>{});}
              maxScrollTop=Math.max(maxScrollTop,feed.scrollTop);
              keepEvent(scrollEvents,[Math.round(performance.now()),feed.scrollTop,index]);report();},{passive:true});
            setInterval(report,150);report();
            </script>""".trimIndent()
        fun close() {
            closed = true
            runCatching { server.close() }
            sockets.forEach { runCatching { it.close() } }
            workers.shutdownNow()
        }
    }
}
