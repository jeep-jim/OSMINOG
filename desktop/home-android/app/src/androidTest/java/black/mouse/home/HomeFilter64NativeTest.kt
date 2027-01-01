package black.mouse.home

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleCallback
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.StaleObjectException
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import black.mouse.home.engine.HomeGeckoView
import black.mouse.home.media.MediaGeckoSession
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoResult
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Real subscription cancellation in the installed Gecko engine, without live advertising servers. */
@RunWith(AndroidJUnit4::class)
class HomeFilter64NativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val diagnosticStates = JSONArray()

    private fun identity(value: Any?): Any = value?.let { System.identityHashCode(it) } ?: JSONObject.NULL

    /** Passive observations only: no wait, load, policy message or compositor request. Main thread. */
    private fun observeState(name: String, expectedUrl: String? = null) {
        val observation = JSONObject().put("name", name).put("elapsedNanos", SystemClock.elapsedRealtimeNanos())
        diagnosticStates.put(observation)
        try {
            val controller = activity.controller
            val current = activity.home.current
            val session = controller.activeSession
            val displayed = controller.visibleBrowserView()
            val views = JSONArray()
            fun inspect(view: View) {
                if (view is HomeGeckoView) views.put(JSONObject()
                    .put("identity", identity(view)).put("session", identity(view.session))
                    .put("sessionIsActive", session != null && view.session === session)
                    .put("isVisibleControllerView", displayed === view)
                    .put("enabled", view.isEnabled).put("shown", view.isShown)
                    .put("attached", view.isAttachedToWindow).put("focused", view.hasWindowFocus())
                    .put("width", view.width).put("height", view.height)
                    .put("bindingEpoch", view.sessionBindingEpoch)
                    .put("firstComposite", view.hasPresentedSessionFrame)
                    .put("surfaceRecoveryRequests", view.surfaceRecoveryRequests))
                if (view is ViewGroup) for (index in 0 until view.childCount) inspect(view.getChildAt(index))
            }
            inspect(activity.window.decorView)
            observation.put("activity", identity(activity)).put("controller", identity(controller))
                .put("lifecycle", activity.lifecycle.currentState.name)
                .put("finishing", activity.isFinishing).put("destroyed", activity.isDestroyed)
                .put("accountReady", activity.accountReady).put("startupLocked", activity.startupLocked)
                .put("engineReady", controller.ready).put("overview", controller.overviewVisible)
                .put("windowFocused", activity.hasWindowFocus())
                .put("windowSecure", activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
                .put("profile", activity.home.profileKey).put("privateMode", activity.home.privateMode)
                .put("window", current?.id ?: JSONObject.NULL).put("url", current?.url ?: JSONObject.NULL)
                .put("expectedUrl", expectedUrl ?: JSONObject.NULL)
                .put("documentEpoch", controller.documentEpoch)
                .put("activeSession", identity(session)).put("activeSessionOpen", session?.isOpen == true)
                .put("activeSessionOwnedByWindow", session != null && current?.let { controller.sessions[it.id] } === session)
                .put("sessionContext", session?.settings?.contextId ?: JSONObject.NULL)
                .put("sessionHasDisplay", (session as? MediaGeckoSession)?.captureDisplay() != null)
                .put("loading", controller.currentStatus.loading).put("progress", controller.currentStatus.progress)
                .put("error", controller.currentStatus.error ?: JSONObject.NULL).put("views", views)
        } catch (error: Exception) {
            observation.put("observationError", error.javaClass.name + ": " + error.message)
        }
    }

    private fun captureFailure(diagnostics: JSONObject, fixtureProfile: String?) {
        val safe = onMain {
            activity.home.profileKey == fixtureProfile && !activity.home.privateMode &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        }
        diagnostics.put("liveCaptureAllowed", safe)
        if (!safe) return
        val captures = JSONArray()
        diagnostics.put("liveCaptures", captures)
        // Capture before profile restoration releases the failing session/surface.
        for ((suffix, command) in listOf("logcat" to "logcat -d -t 2500 -b main -b system -b crash",
            "windows" to "dumpsys window", "layers" to "dumpsys SurfaceFlinger")) {
            val name = "home64-filter-failure-$suffix.txt"
            val result = JSONObject().put("file", name)
            captures.put(result)
            runCatching { File(evidence, name).writeText(device.executeShellCommand(command).take(2 * 1024 * 1024)) }
                .onSuccess { result.put("saved", true) }
                .onFailure { result.put("error", it.javaClass.name + ": " + it.message) }
        }
    }

    private fun <T> onMain(action: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(action) }
        return requireNotNull(result).getOrThrow()
    }

    private fun await(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 30000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (condition()) return
            SystemClock.sleep(50)
        }
        fail(message)
    }

    private fun node(tag: String): UiObject2 {
        await("The actual settings control must be visible: $tag") {
            if (Build.VERSION.SDK_INT >= 34) instrumentation.uiAutomation.clearCache()
            device.findObject(By.pkg(context.packageName).res(tag))?.visibleBounds?.isEmpty == false
        }
        return requireNotNull(device.findObject(By.pkg(context.packageName).res(tag)))
    }

    private fun click(tag: String) {
        for (attempt in 0..2) try { node(tag).click(); return }
        catch (error: StaleObjectException) { if (attempt == 2) throw error }
    }

    private fun awaitActivity(previous: MainActivity? = null) = await("The actual Home engine must finish startup") {
        onMain {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()?.let {
                    if (it === previous) false else {
                        activity = it
                        it.accountReady && !it.startupLocked && it.controller.ready
                    }
                } == true
        }
    }

    /** Wait for the existing background/native policy acknowledgement, not a preference-only toggle. */
    private fun applyPolicy(action: () -> GeckoResult<Void>) {
        val complete = CountDownLatch(1)
        var failure: Throwable? = null
        onMain {
            action().accept({ complete.countDown() }, { error -> failure = error; complete.countDown() })
        }
        assertTrue("The running extension must acknowledge the current policy", complete.await(30, TimeUnit.SECONDS))
        failure?.let { throw AssertionError("The running extension rejected its policy", it) }
    }

    private fun enabled(name: String, value: Boolean, actions: JSONArray) {
        onMain { activity.controller.showOverview() }
        click("home_settings")
        click("settings_protection")
        val before = node("filter_enabled").isChecked
        val clicked = before != value
        val action = JSONObject().put("name", name).put("beforeChecked", before).put("clicked", clicked)
            .put("policyRepublished", false)
        actions.put(action)
        if (clicked) click("filter_enabled")
        await("The real protection switch must display its new state") {
            if (Build.VERSION.SDK_INT >= 34) instrumentation.uiAutomation.clearCache()
            device.findObject(By.pkg(context.packageName).res("filter_enabled"))?.isChecked == value &&
                onMain { activity.home.blockAds == value && activity.controller.filter.isEnabled() == value }
        }
        action.put("afterChecked", node("filter_enabled").isChecked)
            .put("storedEnabled", onMain { activity.controller.filter.isEnabled() })
        // Do not call install()/publish() here: a second native settings message
        // could conceal a lost UI update. The actual subsequent request hits
        // and resource events must prove that this switch reached the extension.
        click("panel_close")
        await("The settings panel must close") { device.findObject(By.pkg(context.packageName).res("home_sheet")) == null }
    }

    private fun verifySiteProtectionControls(globalEnabled: Boolean, blocks: Boolean) {
        click("home_page_menu")
        click("site_info")
        assertEquals("The site switch must show effective protection, including the global setting",
            blocks, node("site_filter").isChecked)
        assertEquals("A site exception cannot override disabled global protection",
            globalEnabled, node("site_filter").isEnabled)
        if (!globalEnabled) {
            click("site_protection_settings")
            assertFalse("The direct route must open the same disabled global setting", node("filter_enabled").isChecked)
            click("panel_back")
            assertFalse("Back must restore the disabled site switch", node("site_filter").isChecked)
        }
        click("panel_close")
        await("The site panel must close without changing protection") {
            device.findObject(By.pkg(context.packageName).res("home_sheet")) == null
        }
    }

    @Test fun nativeNetworkFilterPreservesLocalPolicy() {
        check(BuildConfig.DEBUG) { "This fixture runs only in the isolated debug app" }
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        awaitActivity()
        val originalProfile = onMain { activity.home.profileKey }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val cases = JSONArray()
        val uiActions = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home64-filter-v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("cases", cases)
            .put("uiPolicyActions", uiActions).put("passed", false)
        val media = instrumentation.context.assets.open("home62-shorts-viewport.webm").use { it.readBytes() }
        val pages = FilterPages(media)
        val lifecycleEvents = JSONArray()
        val diagnostics = JSONObject().put("schema", "mouse-home64-filter-diagnostic-v1")
            .put("fixture", true).put("states", diagnosticStates).put("lifecycleEvents", lifecycleEvents)
        var fixtureProfileForDiagnostics: String? = null
        var currentPhaseUrl: String? = null
        val lifecycleObserver = ActivityLifecycleCallback { observed, stage ->
            if (observed is MainActivity && lifecycleEvents.length() < 128) lifecycleEvents.put(JSONObject()
                .put("activity", identity(observed)).put("stage", stage.name)
                .put("elapsedNanos", SystemClock.elapsedRealtimeNanos()))
        }
        onMain { ActivityLifecycleMonitorRegistry.getInstance().addLifecycleCallback(lifecycleObserver) }
        val configurator = Configurator.getInstance()
        val previousIdle = configurator.waitForIdleTimeout
        try {
            configurator.setWaitForIdleTimeout(0)
            // Separate fixture profile; ordinary user windows and their filter preferences are preserved.
            onMain { activity.controller.switchProfile(activity.home.newGuest()) }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            proof.put("assetDigests", JSONObject().apply {
                for (name in listOf("manifest.json", "matcher.js", "adapter.js", "background.js",
                    "easylist.txt", "ruadlist.txt", "list-manifest.json", "provenance.json")) {
                    val bytes = context.assets.open("filter/$name").use { it.readBytes() }
                    put(name, MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") {
                        "%02x".format(it.toInt() and 255)
                    })
                }
            })
            val initialPolicy = onMain { activity.controller.filter }
            val initialProcess = android.os.Process.myPid()
            val fixtureProfile = onMain { activity.home.profileKey }
            fixtureProfileForDiagnostics = fixtureProfile
            proof.put("extensionId", onMain { initialPolicy.geometryExtension()?.id })
            assertEquals("The real built-in filter must be installed", "mouse-filter@mouse.black", proof.getString("extensionId"))

            fun visitCase(name: String, isEnabled: Boolean, excluded: Boolean) {
                val case = JSONObject().put("name", name).put("enabled", isEnabled)
                    .put("excludedHosts", JSONArray(if (excluded) listOf("127.0.0.1") else emptyList<String>()))
                val visits = JSONArray()
                case.put("visits", visits)
                cases.put(case)
                assertEquals("Stored and applied global policy must agree", isEnabled, onMain { initialPolicy.isEnabled() })
                for ((index, pageHost) in listOf("127.0.0.1", "localhost").withIndex()) {
                    val resourceHost = if (pageHost == "127.0.0.1") "localhost" else "127.0.0.1"
                    val phase = "$name-$index"
                    val url = pages.register(phase, pageHost, resourceHost)
                    assertEquals("Only the selected top host may have an exception", excluded && pageHost == "127.0.0.1",
                        onMain { initialPolicy.isSiteExcluded(url) })
                    val result = JSONObject().put("pageHost", pageHost).put("resourceHost", resourceHost)
                        .put("phase", phase).put("settled", false)
                    visits.put(result)
                    currentPhaseUrl = url
                    onMain {
                        observeState("before-open:$phase", url)
                        activity.controller.open(url)
                        observeState("after-open:$phase", url)
                    }
                    try {
                        await("Every control and candidate request must settle in the actual document: $phase") {
                            pages.report(phase) != null
                        }
                    } finally {
                        val snapshot = pages.snapshot(phase)
                        result.put("requests", snapshot.getJSONObject("requests"))
                            .put("serverRequests", snapshot.getJSONArray("serverRequests"))
                            .put("events", snapshot.optJSONObject("events") ?: JSONObject.NULL)
                    }
                    val events = result.getJSONObject("events")
                    val hits = result.getJSONObject("requests")
                    val blocks = isEnabled && !(excluded && pageHost == "127.0.0.1")
                    for (key in listOf("page", "allowedScript", "allowedMedia", "report")) {
                        assertTrue("The allowed $key request must reach the owned server: $phase", hits.getInt(key) > 0)
                    }
                    assertEquals("The control script must execute", "load", events.getString("allowedScript"))
                    assertEquals("The control media must load real metadata", "loadedmetadata", events.getString("allowedMedia"))
                    for (key in listOf("adScript", "adMedia")) {
                        if (blocks) {
                            assertEquals("The complete subscription must cancel $key before the server: $phase", 0, hits.getInt(key))
                            assertEquals("A cancelled $key request must settle as an error: $phase", "error", events.getString(key))
                        } else {
                            assertTrue("Disabled/excluded $key must reach the server: $phase", hits.getInt(key) > 0)
                            assertEquals("Allowed $key must complete: $phase", if (key == "adScript") "load" else "loadedmetadata", events.getString(key))
                        }
                    }
                    if (index == 0 && name in listOf("enabled", "disabled", "exception")) {
                        // The user's report exposed contradictory switches. Read
                        // the actual site controls for the policy just exercised,
                        // without changing or republishing that policy.
                        verifySiteProtectionControls(isEnabled, blocks)
                    }
                    result.put("settled", true)
                }
            }

            enabled("enabled", true, uiActions)
            visitCase("enabled", isEnabled = true, excluded = false)
            enabled("disabled", false, uiActions)
            visitCase("disabled", isEnabled = false, excluded = false)
            enabled("reenabled", true, uiActions)
            visitCase("reenabled", isEnabled = true, excluded = false)
            applyPolicy { initialPolicy.setSiteExcluded(pages.origin("127.0.0.1"), true) }
            visitCase("exception", isEnabled = true, excluded = true)

            val previous = activity
            onMain { observeState("before-recreation", currentPhaseUrl); previous.recreate() }
            awaitActivity(previous)
            // Engine readiness precedes restoration of the previous document.
            // Let that navigation finish before starting another policy probe.
            await("Restored page must finish loading in the replacement activity") {
                onMain {
                    val controller = activity.controller
                    controller.documentEpoch > 0 && !controller.currentStatus.loading &&
                        controller.currentStatus.progress == 100 && controller.currentStatus.error == null &&
                        activity.home.current?.url == currentPhaseUrl
                }
            }
            onMain { observeState("after-recreation", currentPhaseUrl) }
            val recreation = onMain { JSONObject()
                .put("sameProcess", initialProcess == android.os.Process.myPid())
                .put("samePolicyOwner", initialPolicy === activity.controller.filter)
                .put("sameProfile", fixtureProfile == activity.home.profileKey)
                .put("engineReady", activity.controller.ready) }
            proof.put("recreation", recreation)
            for (key in listOf("sameProcess", "samePolicyOwner", "sameProfile", "engineReady")) {
                assertTrue("Activity recreation must preserve $key", recreation.getBoolean(key))
            }
            visitCase("exception-after-recreation", isEnabled = true, excluded = true)
            applyPolicy { initialPolicy.setSiteExcluded(pages.origin("127.0.0.1"), false) }
            visitCase("exception-removed", isEnabled = true, excluded = false)
            proof.put("passed", true)
        } catch (error: Throwable) {
            proof.put("failure", error.javaClass.name + ": " + error.message)
            diagnostics.put("failure", error.javaClass.name + ": " + error.message)
            runCatching { onMain { observeState("failure", currentPhaseUrl) }; captureFailure(diagnostics, fixtureProfileForDiagnostics) }
                .onFailure { diagnostics.put("captureError", it.javaClass.name + ": " + it.message) }
            throw error
        } finally {
            File(evidence, "home64-filter.json").writeText(proof.toString(2))
            onMain { ActivityLifecycleMonitorRegistry.getInstance().removeLifecycleCallback(lifecycleObserver) }
            runCatching {
                diagnostics.put("serverConnections", pages.connectionDiagnostics())
                File(evidence, "home64-filter-diagnostic.json").writeText(diagnostics.toString(2))
            }
            try {
                onMain {
                    activity.controller.switchProfile(originalProfile)
                    assertTrue("Original ordinary windows must be preserved", originalWindows ==
                        activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url })
                }
            } finally {
                pages.close()
                configurator.setWaitForIdleTimeout(previousIdle)
            }
        }
    }

    /** Both names resolve to this listener; each page loads resources from the other host. */
    private class FilterPages(private val media: ByteArray) : AutoCloseable {
        private data class Phase(val pageHost: String, val resourceHost: String)
        private class Observations {
            val counts = mutableMapOf<String, Int>()
            val requests = mutableListOf<JSONObject>()
            var report: JSONObject? = null
        }
        private val server = ServerSocket(0, 40, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newCachedThreadPool()
        private val phases = ConcurrentHashMap<String, Phase>()
        private val observations = ConcurrentHashMap<String, Observations>()
        private val connections = mutableListOf<JSONObject>()
        private val names = mapOf("/filter" to "page", "/allowed.js" to "allowedScript", "/control.mp4" to "allowedMedia",
            "/ads/slideup.js" to "adScript", "/ads/advert.mp4" to "adMedia", "/settled" to "report")
        @Volatile private var stopped = false

        init {
            workers.execute {
                while (!stopped) try {
                    val socket = server.accept()
                    workers.execute { reply(socket) }
                } catch (_: java.io.IOException) { if (!stopped) throw IllegalStateException("Owned filter listener stopped") }
            }
        }
        fun origin(host: String) = "http://$host:${server.localPort}"
        fun register(id: String, pageHost: String, resourceHost: String): String {
            check(phases.putIfAbsent(id, Phase(pageHost, resourceHost)) == null)
            observations[id] = Observations()
            return "${origin(pageHost)}/filter?phase=$id"
        }
        fun report(id: String): JSONObject? {
            val observed = requireNotNull(observations[id])
            return synchronized(observed) { observed.report }
        }
        fun snapshot(id: String): JSONObject {
            val observed = requireNotNull(observations[id])
            return synchronized(observed) { JSONObject()
                .put("requests", JSONObject().apply { for (name in names.values) put(name, observed.counts[name] ?: 0) })
                .put("serverRequests", JSONArray(observed.requests))
                .put("events", observed.report ?: JSONObject.NULL) }
        }
        fun connectionDiagnostics() = synchronized(connections) {
            JSONArray(connections.map { JSONObject(it.toString()) })
        }

        private fun reply(peer: Socket) = peer.use { socket ->
            val connection = JSONObject().put("startedAtNanos", SystemClock.elapsedRealtimeNanos())
                .put("stage", "request").put("responseFlushed", false)
            synchronized(connections) { if (connections.size < 256) connections.add(connection) }
            fun note(action: JSONObject.() -> Unit) { synchronized(connections) { connection.action() } }
            try {
                socket.soTimeout = 5000
                val reader = socket.getInputStream().bufferedReader(Charsets.US_ASCII)
                val request = reader.readLine()?.split(' ') ?: return@use
                if (request.size < 2 || request[0] != "GET" || request[1].length > 8192) return@use
                val uri = Uri.parse(request[1])
                val id = uri.getQueryParameter("phase") ?: return@use
                note { put("phase", id.take(120)).put("path", uri.path).put("stage", "headers") }
                val phase = phases[id] ?: return@use
                val path = uri.path ?: return@use
                val key = names[path] ?: return@use
                var host = ""
                var headerBytes = 0
                while (headerBytes < 8192) {
                    val line = reader.readLine() ?: return@use
                    if (line.isEmpty()) break
                    headerBytes += line.length
                    if (line.startsWith("Host:", ignoreCase = true)) host = line.substringAfter(':').trim().substringBefore(':')
                }
                if (headerBytes >= 8192 || host != (if (key in setOf("page", "report")) phase.pageHost else phase.resourceHost)) return@use
                val observed = requireNotNull(observations[id])
                synchronized(observed) {
                    check(observed.requests.size < 128) { "Bounded fixture request log exceeded" }
                    observed.counts[key] = (observed.counts[key] ?: 0) + 1
                    observed.requests.add(JSONObject().put("method", request[0]).put("host", host).put("path", request[1]))
                }
                val (type, body) = when (key) {
                    "page" -> "text/html; charset=utf-8" to page(id, phase).toByteArray(Charsets.UTF_8)
                    "allowedScript", "adScript" -> "application/javascript" to "/* owned subscription fixture */".toByteArray(Charsets.UTF_8)
                    "allowedMedia", "adMedia" -> "video/webm" to media
                    else -> {
                        val value = JSONObject(requireNotNull(uri.getQueryParameter("events")))
                        require(value.keys().asSequence().toSet() == setOf("allowedScript", "allowedMedia", "adScript", "adMedia"))
                        require(value.keys().asSequence().all { value.getString(it) in setOf("load", "loadedmetadata", "error") })
                        synchronized(observed) { if (observed.report == null) observed.report = value }
                        "text/plain" to "ok".toByteArray(Charsets.UTF_8)
                    }
                }
                note { put("stage", "write-headers").put("contentType", type).put("bodyBytes", body.size) }
                val out = socket.getOutputStream()
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: $type\r\nContent-Length: ${body.size}\r\n" +
                    "Cache-Control: no-store\r\nConnection: close\r\n\r\n").toByteArray(Charsets.US_ASCII))
                note { put("stage", "write-body") }
                out.write(body)
                note { put("stage", "flush") }
                out.flush()
                note { put("stage", "complete").put("responseFlushed", true) }
            } catch (error: Exception) {
                note { put("error", error.javaClass.name + ": " + error.message) }
                // Preserve the existing behavior for early-closing fixture sockets.
                if (error !is java.io.IOException) throw error
            } finally { note { put("finishedAtNanos", SystemClock.elapsedRealtimeNanos()) } }
        }

        private fun page(id: String, phase: Phase) = """
            <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Mouse local subscription fixture</title></head><body><h1>Local network filtering</h1><script>
            const phase=${JSONObject.quote(id)},base=${JSONObject.quote(origin(phase.resourceHost))},events={};
            function script(key,path){return new Promise(resolve=>{
              const item=document.createElement('script');
              for(const kind of ['load','error'])item.addEventListener(kind,()=>{events[key]=kind;resolve();},{once:true});
              item.src=base+path+'?phase='+phase;document.body.append(item);
            });}
            function video(key,path){return new Promise(resolve=>{
              const item=document.createElement('video');item.preload='auto';item.muted=true;item.width=80;item.height=80;
              for(const kind of ['loadedmetadata','error'])item.addEventListener(kind,()=>{if(!events[key]){events[key]=kind;resolve();}},{once:true});
              document.body.append(item);item.src=base+path+'?phase='+phase;item.load();
            });}
            Promise.all([script('allowedScript','/allowed.js'),script('adScript','/ads/slideup.js'),
              video('allowedMedia','/control.mp4'),video('adMedia','/ads/advert.mp4')]).then(()=>{
                fetch('/settled?phase='+phase+'&events='+encodeURIComponent(JSON.stringify(events)),{cache:'no-store'});
              });
            </script></body></html>
        """.trimIndent()

        override fun close() { stopped = true; server.close(); workers.shutdownNow() }
    }
}
