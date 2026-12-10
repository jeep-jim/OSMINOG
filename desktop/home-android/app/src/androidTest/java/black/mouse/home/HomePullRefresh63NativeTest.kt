package black.mouse.home

import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Point
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.roundToInt

/** Installed Gecko gestures against an owned, no-store HTTP document. No test
 * calls the refresh controller, reload(), JS scrolling, or synthetic DOM input.
 */
@RunWith(AndroidJUnit4::class)
class HomePullRefresh63NativeTest {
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
    private fun await(message: String, block: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (block()) return
            SystemClock.sleep(80)
        }
        fail(message)
    }
    private fun box(value: Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun rect(value: JSONArray) = Rect(value.getInt(0), value.getInt(1), value.getInt(2), value.getInt(3))
    private fun binding(file: File): JSONObject {
        val bytes = file.readBytes()
        val sha = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        return JSONObject().put("file", file.name).put("size", bytes.size).put("sha256", sha)
    }
    private fun jsonFile(name: String, value: JSONObject): JSONObject = binding(File(evidence, name).apply { writeText(value.toString(2)) })

    private fun owner(): JSONObject {
        if (Build.VERSION.SDK_INT >= 34) assertTrue(instrumentation.uiAutomation.clearCache())
        // Mouse64 hides its controls after a real downward page scroll. The
        // Gecko rectangle remains the actual available viewport in both states.
        val address = device.findObject(By.pkg(context.packageName).res("home_address_bar"))?.visibleBounds
        return onMain {
            val controller = activity.controller
            val view = requireNotNull(controller.visibleBrowserView())
            val session = requireNotNull(controller.activeSession)
            val at = IntArray(2); view.getLocationOnScreen(at)
            val root = activity.window.decorView
            val frame = Rect(at[0], at[1], at[0] + view.width, at[1] + view.height)
            val clear = Rect(frame.left, frame.top + view.browserInsets.top, frame.right,
                minOf(frame.bottom - view.browserInsets.bottom, address?.top ?: frame.bottom))
            check(clear.width() > 200 && clear.height() > 300)
            JSONObject().put("profile", activity.home.profileKey).put("window", activity.home.activeWindowId)
                .put("windowCount", activity.home.windows.size).put("session", System.identityHashCode(session))
                .put("visibleSession", view.session?.let(System::identityHashCode) ?: 0)
                .put("documentEpoch", controller.documentEpoch).put("url", activity.home.current?.url)
                .put("loading", controller.currentStatus.loading).put("refreshing", controller.pageRefreshing)
                .put("private", activity.home.privateMode).put("overview", controller.overviewVisible)
                .put("fullscreen", controller.fullScreen).put("ready", activity.accountReady && !activity.startupLocked && controller.ready)
                .put("focused", activity.hasWindowFocus()).put("rootBounds", box(Rect(0, 0, root.width, root.height)))
                .put("viewBounds", box(frame)).put("clearBounds", box(clear))
                .put("density", context.resources.displayMetrics.density.toDouble())
        }
    }
    private fun observation(id: String, pages: RefreshPages) = JSONObject()
        .put("atMs", SystemClock.elapsedRealtime()).put("gets", pages.count(id))
        .put("owner", owner()).put("dom", requireNotNull(pages.report(id)))

    private fun swipe(bounds: Rect, direction: String, setup: Boolean = false): JSONObject {
        val from = when (direction) {
            "up" -> Point(bounds.centerX(), bounds.top + bounds.height() * 4 / 5)
            "horizontal" -> Point(bounds.left + bounds.width() / 5, bounds.centerY())
            else -> Point(bounds.centerX(), bounds.top + bounds.height() / 5)
        }
        val to = when (direction) {
            "up" -> Point(from.x, bounds.top + bounds.height() / 5)
            "horizontal" -> Point(bounds.left + bounds.width() * 4 / 5, from.y)
            else -> Point(from.x, bounds.top + bounds.height() * 4 / 5)
        }
        val points = if (setup) arrayOf(from, to, Point(to)) else arrayOf(from, to)
        val steps = if (setup) 101 else 51
        val start = SystemClock.elapsedRealtime()
        val injected = device.swipe(points, steps)
        return JSONObject().put("api", "UiDevice.swipe(Point[], int)").put("direction", direction)
            .put("bounds", box(bounds)).put("points", JSONArray(points.map { JSONArray(listOf(it.x, it.y)) }))
            .put("stepsPerSegment", steps).put("startedAtMs", start)
            .put("finishedAtMs", SystemClock.elapsedRealtime()).put("injected", injected).also {
                assertTrue("Android must inject the actual fixture gesture", injected)
            }
    }
    private fun innerBounds(snapshot: JSONObject): Rect {
        val owner = snapshot.getJSONObject("owner"); val dom = snapshot.getJSONObject("dom")
        val frame = rect(owner.getJSONArray("viewBounds")); val inner = dom.getJSONArray("innerBounds")
        val scale = dom.getDouble("devicePixelRatio")
        val result = Rect(frame.left + (inner.getDouble(0) * scale).roundToInt(),
            frame.top + (inner.getDouble(1) * scale).roundToInt(),
            frame.left + (inner.getDouble(2) * scale).roundToInt(),
            frame.top + (inner.getDouble(3) * scale).roundToInt())
        assertTrue(result.intersect(rect(owner.getJSONArray("clearBounds"))))
        result.inset((8 * scale).roundToInt(), (8 * scale).roundToInt())
        assertTrue(result.height() > 240 && result.width() > 200)
        return result
    }
    private fun indicator(id: String, pages: RefreshPages): JSONObject {
        await("A real held HTTP reload must show the owned native refresh indicator") {
            if (Build.VERSION.SDK_INT >= 34) instrumentation.uiAutomation.clearCache()
            pages.count(id) == 2 && onMain { activity.controller.pageRefreshing && activity.controller.currentStatus.loading } &&
                device.findObject(By.pkg(context.packageName).res("home_page_refresh"))?.visibleBounds?.isEmpty == false
        }
        val observed = owner()
        val indicatorBounds = requireNotNull(device.findObject(By.pkg(context.packageName).res("home_page_refresh"))).visibleBounds
        val png = File(evidence, "home63-pull-refresh-$id-indicator.png")
        val hierarchy = File(evidence, "home63-pull-refresh-$id-indicator.xml")
        assertTrue(device.takeScreenshot(png)); device.dumpWindowHierarchy(hierarchy)
        assertTrue(onMain { activity.controller.pageRefreshing && activity.controller.currentStatus.loading })
        val dimensions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(png.absolutePath, dimensions)
        return JSONObject().put("atMs", SystemClock.elapsedRealtime()).put("owner", observed)
            .put("gets", pages.count(id)).put("tag", "home_page_refresh").put("bounds", box(indicatorBounds))
            .put("screenshot", binding(png).put("width", dimensions.outWidth).put("height", dimensions.outHeight))
            .put("hierarchy", binding(hierarchy))
    }

    @Test fun nativePullRefreshRespectsPageOwnership() {
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        await("Home ready for the owned pull-refresh fixture") {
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
        val configurator = Configurator.getInstance(); val oldIdle = configurator.waitForIdleTimeout
        val pages = RefreshPages(); val cases = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home63-pull-refresh-v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("baseUrl", pages.base).put("cases", cases)
        var activeCase = "setup"
        try {
            configurator.setWaitForIdleTimeout(0L); device.setOrientationNatural()
            onMain {
                activity.controller.switchProfile(activity.home.newGuest())
                activity.home.chooseLanguage("en"); activity.home.chooseTheme("light")
            }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            proof.put("profile", onMain { activity.home.profileKey })
            for (id in IDS) {
                activeCase = id
                val url = pages.url(id); val reload = id == "top" || id == "short"
                onMain { activity.controller.open(url) }
                await("Owned $id document must finish its first real no-store GET") {
                    pages.count(id) == 1 && pages.report(id)?.getInt("loadId") == 1 &&
                        onMain { !activity.controller.currentStatus.loading && activity.home.current?.url == url && activity.controller.visibleBrowserView() != null }
                }
                val setup = JSONArray()
                if (id == "midpage" || id == "inner-scroll") {
                    repeat(2) {
                        val now = observation(id, pages)
                        val bounds = if (id == "inner-scroll") innerBounds(now) else rect(now.getJSONObject("owner").getJSONArray("clearBounds"))
                        setup.put(swipe(bounds, "up", true)); SystemClock.sleep(350)
                    }
                }
                // Fresh periodic reports prove the document is at rest before
                // the measured gesture; no test JS moves its scroll position.
                var previous = requireNotNull(pages.report(id))
                var stable = 0
                await("Owned page scroll must settle before measuring $id") {
                    val next = requireNotNull(pages.report(id))
                    if (next.getInt("sequence") > previous.getInt("sequence")) {
                        stable = if (abs(next.getDouble("scrollY") - previous.getDouble("scrollY")) < .25 &&
                            abs(next.getDouble("innerScroll") - previous.getDouble("innerScroll")) < .25) stable + 1 else 0
                        previous = next
                    }
                    stable >= 3
                }
                val before = observation(id, pages)
                val bounds = if (id == "inner-scroll") innerBounds(before) else rect(before.getJSONObject("owner").getJSONArray("clearBounds"))
                val cssPull = bounds.height() * .6 / before.getJSONObject("dom").getDouble("devicePixelRatio")
                when (id) {
                    "midpage" -> assertTrue(before.getJSONObject("dom").getDouble("scrollY") > cssPull + 64)
                    "inner-scroll" -> {
                        assertTrue(abs(before.getJSONObject("dom").getDouble("scrollY")) <= 1)
                        assertTrue(before.getJSONObject("dom").getDouble("innerScroll") > cssPull + 16)
                    }
                    else -> assertTrue(abs(before.getJSONObject("dom").getDouble("scrollY")) <= 1)
                }
                if (reload) pages.holdNext(id)
                val gesture = swipe(bounds, if (id == "horizontal") "horizontal" else "down")
                val loading = if (reload) try { indicator(id, pages) } finally { pages.release(id) } else null
                if (reload) await("The same owned document must complete exactly one real refresh") {
                    pages.count(id) == 2 && pages.report(id)?.getInt("loadId") == 2 &&
                        onMain { !activity.controller.currentStatus.loading && !activity.controller.pageRefreshing }
                }
                // The monotonic clock is recorded in whole milliseconds. Keep
                // the first quiet sample strictly later than gesture release.
                SystemClock.sleep(2)
                val observations = JSONArray(); val observationDeadline = SystemClock.elapsedRealtime() + 15000
                while (true) {
                    val observed = observation(id, pages); observations.put(observed)
                    assertEquals(if (reload) 2 else 1, observed.getInt("gets"))
                    assertFalse(observed.getJSONObject("owner").getBoolean("refreshing"))
                    assertFalse(observed.getJSONObject("owner").getBoolean("loading"))
                    val span = observed.getLong("atMs") - observations.getJSONObject(0).getLong("atMs")
                    if (observations.length() >= 2 && span >= 1500) break
                    assertTrue("Bounded observations must cover the actual quiet-window timestamps",
                        observations.length() < 40 && SystemClock.elapsedRealtime() < observationDeadline)
                    SystemClock.sleep(100)
                }
                val after = observation(id, pages)
                val firstOwner = before.getJSONObject("owner"); val lastOwner = after.getJSONObject("owner")
                for (key in listOf("profile", "window", "session", "visibleSession", "windowCount", "url")) assertEquals(firstOwner.get(key), lastOwner.get(key))
                if (reload) assertTrue(lastOwner.getLong("documentEpoch") > firstOwner.getLong("documentEpoch"))
                else assertEquals(firstOwner.getLong("documentEpoch"), lastOwner.getLong("documentEpoch"))
                assertEquals(if (reload) 2 else 1, after.getJSONObject("dom").getInt("loadId"))
                when (id) {
                    "short" -> assertTrue(before.getJSONObject("dom").getDouble("scrollHeight") <= before.getJSONObject("dom").getDouble("innerHeight") + 2)
                    "inner-scroll" -> assertTrue(after.getJSONObject("dom").getDouble("innerScroll") < before.getJSONObject("dom").getDouble("innerScroll") - 8)
                    "midpage" -> assertTrue(after.getJSONObject("dom").getDouble("scrollY") in 1.0..(before.getJSONObject("dom").getDouble("scrollY") - 8))
                    "prevent-default" -> assertTrue(after.getJSONObject("dom").getInt("preventedCount") > before.getJSONObject("dom").getInt("preventedCount"))
                    "overscroll-none" -> assertEquals("none", before.getJSONObject("dom").getString("overscrollY"))
                }
                val raw = JSONObject().put("schema", "mouse-home63-pull-refresh-case-v1").put("id", id).put("url", url)
                    .put("expectedReloads", if (reload) 1 else 0).put("before", before).put("after", after)
                    .put("gesture", gesture).put("setupGestures", setup).put("observations", observations)
                    .put("indicator", loading ?: JSONObject.NULL).put("passed", true)
                cases.put(JSONObject().put("id", id).put("raw", jsonFile("home63-pull-refresh-$id.json", raw)))
            }
            proof.put("server", jsonFile("home63-pull-refresh-server.json", pages.journal()))
        } catch (error: Throwable) {
            runCatching { File(evidence, "home63-pull-refresh-failed.json").writeText(proof.put("passed", false)
                .put("failedCase", activeCase).put("failure", error.javaClass.name + ": " + error.message)
                .put("serverJournal", pages.journal()).toString(2)) }.onFailure { error.addSuppressed(it) }
            throw error
        } finally {
            pages.close(); configurator.setWaitForIdleTimeout(oldIdle)
            device.setOrientationNatural(); device.unfreezeRotation()
            onMain {
                if (activity.home.privateMode) activity.controller.closePrivate()
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
            }
            assertEquals(originalWindows, onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } })
        }
        proof.put("originalProfileRestored", true).put("passed", true)
        File(evidence, "home63-pull-refresh.json").writeText(proof.toString(2))
    }

    private class RefreshPages {
        private val server = ServerSocket(0, 12, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(6)
        private val clients = ConcurrentHashMap.newKeySet<Socket>()
        private val reports = ConcurrentHashMap<String, String>()
        private val holds = ConcurrentHashMap<String, CountDownLatch>()
        private val journal = JSONArray(); private val lock = Any()
        private val failure = AtomicReference<Throwable?>()
        @Volatile private var closed = false
        val base = "http://127.0.0.1:${server.localPort}"
        fun url(id: String) = "$base/page/$id"
        fun count(id: String): Int = synchronized(lock) { (0 until journal.length()).count { journal.getJSONObject(it).getString("id") == id } }
        fun holdNext(id: String) { check(holds.putIfAbsent(id, CountDownLatch(1)) == null) }
        fun release(id: String) { holds.remove(id)?.countDown() }
        fun report(id: String): JSONObject? {
            failure.get()?.let { throw AssertionError("Owned pull-refresh fixture failed", it) }
            return reports[id]?.let(::JSONObject)
        }
        fun journal() = synchronized(lock) { JSONObject().put("schema", "mouse-home63-pull-refresh-server-v1")
            .put("baseUrl", base).put("requests", JSONArray(journal.toString())) }
        init {
            workers.execute {
                try {
                    while (!closed) {
                        val socket = server.accept()
                        if (clients.size >= 16) { socket.close(); continue }
                        clients.add(socket)
                        workers.execute {
                            try { socket.soTimeout = 5000; handle(socket) }
                            catch (_: SocketTimeoutException) { }
                            catch (_: IOException) { }
                            catch (error: Throwable) { if (!closed) failure.compareAndSet(null, error) }
                            finally { clients.remove(socket); runCatching { socket.close() } }
                        }
                    }
                } catch (error: Throwable) { if (!closed) failure.compareAndSet(null, error) }
            }
        }
        private fun handle(socket: Socket) {
            val input = BufferedInputStream(socket.getInputStream())
            fun line(): String {
                val out = java.io.ByteArrayOutputStream()
                while (out.size() <= 16384) {
                    val next = input.read(); if (next < 0) throw IOException("Incomplete request")
                    if (next == 10) return out.toString("US-ASCII").removeSuffix("\r")
                    out.write(next)
                }
                throw IOException("Request exceeds bound")
            }
            val request = line().split(' ')
            require(request.size == 3 && request[0] == "GET" && request[2] in setOf("HTTP/1.0", "HTTP/1.1"))
            var complete = false; var headerBytes = 0
            for (i in 0 until 64) { val header = line(); headerBytes += header.length; require(headerBytes <= 16384)
                if (header.isEmpty()) { complete = true; break } }
            require(complete)
            val path = request[1]; var type = "text/plain"; var body = ""; var status = "200 OK"
            var entry: JSONObject? = null
            if (path.startsWith("/report?data=")) {
                val raw = URLDecoder.decode(path.substringAfter("?data="), "UTF-8"); require(raw.length <= 12000)
                val value = JSONObject(raw); val id = value.getString("id"); require(id in IDS)
                reports.compute(id) { _, old ->
                    val prior = old?.let(::JSONObject)
                    if (prior == null || value.getInt("loadId") > prior.getInt("loadId") ||
                        value.getInt("loadId") == prior.getInt("loadId") && value.getInt("sequence") > prior.getInt("sequence")) raw else old
                }
            } else if (path.startsWith("/page/")) {
                val id = path.removePrefix("/page/"); require(id in IDS)
                val hold = holds[id]
                val ordinal = synchronized(lock) {
                    val next = count(id) + 1
                    entry = JSONObject().put("id", id).put("method", "GET").put("path", path).put("ordinal", next)
                        .put("receivedAtMs", SystemClock.elapsedRealtime()).put("respondedAtMs", JSONObject.NULL)
                        .put("cacheControl", "no-store").put("status", 200).put("held", hold != null)
                    journal.put(entry); next
                }
                if (hold != null) check(hold.await(20, TimeUnit.SECONDS)) { "Held fixture response was not released" }
                body = html(id, ordinal); type = "text/html; charset=utf-8"
            } else status = "404 Not Found"
            val bytes = body.toByteArray(Charsets.UTF_8)
            socket.getOutputStream().apply {
                write("HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
                write(bytes); flush()
            }
            synchronized(lock) { entry?.put("respondedAtMs", SystemClock.elapsedRealtime()) }
        }
        private fun html(id: String, ordinal: Int): String {
            val overscroll = if (id == "overscroll-none") "none" else "auto"
            val content = when (id) {
                "short" -> "<main style='height:40px'>Short document</main>"
                "inner-scroll" -> "<div id='inner' style='height:55vh;overflow:auto;margin:16px;background:#cef'><div style='height:400vh'>Inner scroll area</div></div><main style='height:300vh'></main>"
                else -> "<main style='height:500vh;background:linear-gradient(#e6f2ff,#b8d8ef)'>Owned pull-refresh page</main>"
            }
            return """<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'>
                <title>Owned pull-refresh $id</title><style>html,body{margin:0;padding:0;overscroll-behavior-y:$overscroll;font:20px sans-serif;background:#e6f2ff;color:#153047}</style>
                $content<script>
                let sequence=0,touchCount=0,preventedCount=0;const touches=[];
                function report(){const root=document.documentElement,inner=document.getElementById('inner'),r=inner?.getBoundingClientRect();
                  const value={id:'$id',loadId:$ordinal,sequence:++sequence,observedAtMs:performance.now(),
                    scrollY:scrollY,scrollHeight:root.scrollHeight,innerHeight:innerHeight,devicePixelRatio:devicePixelRatio,
                    innerScroll:inner?inner.scrollTop:0,innerBounds:r?[r.left,r.top,r.right,r.bottom]:null,
                    overscrollY:getComputedStyle(root).overscrollBehaviorY,readyState:document.readyState,
                    visibility:document.visibilityState,touchCount:touchCount,preventedCount:preventedCount,touches:touches};
                  fetch('/report?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});}
                for(const type of ['touchstart','touchmove','touchend','touchcancel'])document.addEventListener(type,event=>{
                  if('$id'==='prevent-default'&&event.cancelable){event.preventDefault();preventedCount++;}
                  touchCount++;const p=event.changedTouches[0];touches.push({type:event.type,trusted:event.isTrusted,
                    prevented:event.defaultPrevented,x:p?p.clientX:0,y:p?p.clientY:0,timeStamp:event.timeStamp});
                  if(touches.length>24)touches.shift();if(type!=='touchmove')report();
                },{passive:false});
                addEventListener('load',report);addEventListener('scroll',report);setInterval(report,200);report();
                </script>""".trimIndent()
        }
        fun close() {
            closed = true; holds.values.forEach { it.countDown() }; holds.clear()
            runCatching { server.close() }; clients.forEach { runCatching { it.close() } }; workers.shutdownNow()
        }
    }
    companion object {
        private val IDS = listOf("top", "short", "midpage", "inner-scroll", "overscroll-none", "prevent-default", "horizontal")
    }
}
