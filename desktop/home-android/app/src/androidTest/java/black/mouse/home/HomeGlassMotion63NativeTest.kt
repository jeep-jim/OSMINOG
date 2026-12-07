package black.mouse.home

import android.content.Intent
import android.graphics.BitmapFactory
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
    private fun capture(theme: String, profile: String, url: String, windowId: String): JSONObject {
        val tag = "home63-motion-" + theme
        val image = File(evidence, tag + ".png")
        val xml = File(evidence, tag + ".xml")
        fun owned() = onMain {
            !activity.isFinishing && !activity.isDestroyed && activity.accountReady && !activity.startupLocked &&
                activity.home.profileKey == profile && !activity.home.privateMode &&
                activity.home.activeWindowId == windowId && activity.home.current?.url == url &&
                !activity.controller.overviewVisible && activity.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull() === activity
        }
        try {
            check(owned()) { "The motion capture must own the public fixture window" }
            assertTrue(device.takeScreenshot(image))
            check(owned()) { "The motion capture changed owner during PNG capture" }
            device.dumpWindowHierarchy(xml)
            check(owned()) { "The motion capture changed owner during XML capture" }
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
    private fun sample(row: GlassPresentation) = JSONObject()
        .put("sequence", row.sequence).put("sampledAtNanos", row.sampledAtNanos)
        .put("readyAtNanos", row.readyAtNanos).put("drawnAtNanos", row.drawnAtNanos)
        .put("pixels", row.pixels).put("signature", row.signature)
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
                val image = capture(theme, fixtureProfile, fixture.url, windowId)
                val start = SystemClock.elapsedRealtimeNanos()
                val firstSequence = onMain { GlassDiagnostics.frames }
                val firstDom = requireNotNull(fixture.latest())
                // A real Android gesture moves the document while its authored
                // animation keeps changing the actual compositor pixels.
                assertTrue(device.swipe(device.displayWidth / 2, device.displayHeight * 3 / 4,
                    device.displayWidth / 2, device.displayHeight / 3, 30))
                val endAt = start + 4_200_000_000L
                while (SystemClock.elapsedRealtimeNanos() < endAt) SystemClock.sleep(50)
                val end = SystemClock.elapsedRealtimeNanos()
                val rows = onMain { GlassDiagnostics.presentationSnapshot(firstSequence) }
                    .filter { it.sampledAtNanos >= start && it.drawnAtNanos <= end }
                val lastDom = requireNotNull(fixture.latest())
                val intervals = rows.zipWithNext { a, b -> (b.drawnAtNanos - a.drawnAtNanos) / 1_000_000.0 }
                val ages = rows.map { (it.drawnAtNanos - it.sampledAtNanos) / 1_000_000.0 }
                val row = JSONObject().put("theme", theme).put("capture", image)
                    .put("startedAtNanos", start).put("endedAtNanos", end)
                    .put("sourceBefore", firstDom).put("sourceAfter", lastDom)
                    .put("samples", JSONArray(rows.map(::sample)))
                cases.put(row)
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
            onMain {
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
<style>html,body{margin:0}body{min-height:900vh}h1{margin:0;padding:80px 16px;font:24px sans-serif;color:#111}
.mark{height:45vh;border-bottom:4px solid #222;font:20px sans-serif;padding-left:20px}</style>
<h1>Mouse63 glass motion fixture</h1><div id="marks"></div>
<script>
const marks=document.getElementById('marks');
for(let i=0;i<20;i++){const mark=document.createElement('div');mark.className='mark';mark.textContent='Real page row '+i;marks.append(mark);}
let frame=0,lastReport=0;
function tick(now){
  frame++;
  const hue=(now/18)%360;
  document.body.style.background='repeating-linear-gradient(90deg,hsl('+hue+',85%,60%) 0px,hsl('+hue+',85%,60%) 6px,hsl('+((hue+100)%360)+',80%,65%) 6px,hsl('+((hue+100)%360)+',80%,65%) 12px)';
  if(now-lastReport>150){lastReport=now;fetch('/report?frame='+frame+'&scroll='+scrollY+'&time='+now,{cache:'no-store'}).catch(()=>{});}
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
