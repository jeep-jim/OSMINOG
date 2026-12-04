package black.mouse.home.flash

import android.app.Activity
import android.app.ActivityManager
import android.app.Instrumentation
import android.app.NotificationManager
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import android.os.Build
import android.os.PatternMatcher
import android.provider.DocumentsContract
import android.view.accessibility.AccessibilityNodeInfo
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.MainActivity
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.port.PortActivity
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** A real Android WebView and native SAF adapter exchange bytes with Electron. */
@RunWith(AndroidJUnit4::class)
class FlashNativeInteropTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val target = instrumentation.targetContext
    private val testContext = instrumentation.context
    private val args = InstrumentationRegistry.getArguments()
    private val root get() = File(target.filesDir, "flash-saf-fixture")
    private val evidence get() = File(target.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private lateinit var activity: FlashActivity
    private lateinit var view: WebView
    private var browserActivity: MainActivity? = null
    private val monitors = mutableListOf<Instrumentation.ActivityMonitor>()
    private var connectionSetupMs = 0L
    private var connectionStartedAtMs = 0L
    private var authenticatedAtMs = 0L
    private val source get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "source")
    private val destination get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "receive")
    private fun required(name: String) = args.getString(name)?.takeIf { it.isNotEmpty() } ?: error("Missing native Flash fixture argument: $name")

    @Before fun prepareFixture() {
        required("flashControl"); required("flashToken"); required("flashBroker"); required("flashStun")
        if (Build.VERSION.SDK_INT >= 33) android.os.ParcelFileDescriptor.AutoCloseInputStream(
            instrumentation.uiAutomation.executeShellCommand("pm grant ${target.packageName} android.permission.POST_NOTIFICATIONS")
        ).use { it.readBytes() }
        root.deleteRecursively(); File(root, "source/empty").mkdirs(); File(root, "receive").mkdirs()
        val bytes = ByteArray(3 * 1048576 + 91) { ((it * 17 + 11) % 251).toByte() }
        File(root, "source/android.bin").writeBytes(bytes)
        File(root, "source/empty.dat").writeBytes(ByteArray(0))
        File(root, "source/notes.txt").writeText("Mouse Home → desktop\nПроверка Android.\n")
        desktop("open")
        launchFlash()
    }

    private fun launchFlash(profileKey: String? = null, port: Boolean = false) {
        val intent = Intent(target, if (port) PortActivity::class.java else FlashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("testBroker", required("flashBroker")).putExtra("testStun", required("flashStun")).putExtra("theme", "dark")
        if (profileKey != null) intent.putExtra("profileKey", profileKey)
        activity = instrumentation.startActivitySync(intent) as FlashActivity
        // Binding the service is asynchronous; wait for its real view to be
        // attached instead of assuming onCreate owns a WebView immediately.
        val attachDeadline = SystemClock.elapsedRealtime() + 15000
        var attached: WebView? = null
        while (attached == null && SystemClock.elapsedRealtime() < attachDeadline) {
            instrumentation.runOnMainSync { attached = activity.window.decorView.findViewWithTag<WebView>(if (port) "mouse_port_native" else "mouse_flash_native") }
            if (attached == null) SystemClock.sleep(50)
        }
        view = checkNotNull(attached) { "Service-owned Flash WebView did not attach" }
        waitFor("Android packaged Flash initializes") { evaluate("({ready:!!document.getElementById('local-device')?.textContent})").optBoolean("ready") }
        val observation = testContext.assets.open("home54-flash-observe.js").bufferedReader().use { it.readText() }
        evaluate("(()=>{$observation;return {ok:true};})()")
        waitFor("Android Flash source chooser becomes available") { state().getBoolean("ready") }
        val expectedSurface = if (port) "port" else "files"
        val forbiddenAction = if (port) "list-completed" else "home-share-ready"
        val refusal = if (port) "Файлы передаются только во Флэш." else "Показ Дома доступен только в Порте."
        evaluate("(()=>{globalThis.__surfaceProof=null;const n=globalThis.MousePortNative||globalThis.MouseFlashNative;Promise.all([n.call('config'),n.call(${JSONObject.quote(forbiddenAction)}).then(()=>false,error=>error.message===${JSONObject.quote(refusal)})]).then(([c,blocked])=>{globalThis.__surfaceProof={surface:c.surface,blocked,oneFacade:!!globalThis.MousePortNative!==!!globalThis.MouseFlashNative,home:c.homeShare?.version===1,nativePreview:c.homeShare?.nativePreview===true,performance:c.homeShare?.performance||null};});return {ok:true};})()")
        waitFor("The actual native surface refuses the other feature's capabilities") { evaluate("globalThis.__surfaceProof||{}").has("surface") }
        val surfaceProof = evaluate("globalThis.__surfaceProof")
        assertEquals(expectedSurface, surfaceProof.getString("surface")); assertTrue(surfaceProof.getBoolean("blocked"))
        assertTrue(surfaceProof.getBoolean("oneFacade")); assertEquals(port, surfaceProof.getBoolean("home"))
        assertFalse(surfaceProof.getBoolean("nativePreview"))
        if (port) assertEquals(HomeShareProfile.LATEST, HomeShareProfile.parse(surfaceProof.getJSONObject("performance")))
        File(evidence, "home59-surface-$expectedSurface.json").writeText(surfaceProof.put("fixture", true).put("actualNativeBridge", true).toString())
    }

    @After fun closeFixture() {
        monitors.forEach(instrumentation::removeMonitor); monitors.clear()
        if (::activity.isInitialized) instrumentation.runOnMainSync { activity.finish(); FlashService.stopForPrivacy(target) }
        browserActivity?.let { home -> instrumentation.runOnMainSync {
            if (!home.isDestroyed) {
                if (home.home.privateMode) home.controller.closePrivate()
                home.home.windows.filter { it.url.startsWith(required("flashControl") + "/home/") }.map { it.id }.forEach(home.controller::close)
                home.finish()
            }
        } }
        instrumentation.waitForIdleSync()
    }

    private fun desktop(command: String, values: JSONObject = JSONObject()): JSONObject {
        val connection = URL(required("flashControl") + "/command").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"; connection.doOutput = true; connection.connectTimeout = 10000; connection.readTimeout = 45000
            connection.setRequestProperty("Authorization", "Bearer " + required("flashToken"))
            connection.setRequestProperty("Content-Type", "application/json")
            val body = values.put("command", command).toString().toByteArray(Charsets.UTF_8)
            connection.setFixedLengthStreamingMode(body.size); connection.outputStream.use { it.write(body) }
            val status = connection.responseCode
            val text = (if (status == 200) connection.inputStream else connection.errorStream).bufferedReader().use { it.readText() }
            check(status == 200) { "Desktop fixture rejected $command: $text" }
            return JSONObject(text)
        } finally { connection.disconnect() }
    }
    private fun evaluate(expression: String): JSONObject {
        val latch = CountDownLatch(1); val response = AtomicReference<String>()
        instrumentation.runOnMainSync {
            view.evaluateJavascript("(()=>{try{return JSON.stringify($expression)}catch(error){return JSON.stringify({testError:String(error)})}})()") {
                response.set(it); latch.countDown()
            }
        }
        check(latch.await(15, TimeUnit.SECONDS)) { "Packaged Flash evaluation timed out" }
        val raw = JSONTokener(response.get()).nextValue()
        check(raw is String) { "Packaged Flash returned no result" }
        return JSONObject(raw).also { check(!it.has("testError")) { it.getString("testError") } }
    }
    private fun state() = evaluate("globalThis.__home54.snapshot()")
    private fun click(id: String) = if (id == "create-invite") evaluate("globalThis.__home54.createInvitationOnce()")
        else evaluate("(()=>{const requested=${JSONObject.quote(id)},modern=document.documentElement.dataset.surface==='port',share=requested==='home-start'||requested==='home-stop';if(modern&&share&&__home54.snapshot().home.localSharing!==(requested==='home-stop'))throw Error('Owner share state does not match the requested control');const button=document.getElementById(modern&&share?'port-share':requested);if(!button||button.disabled||button.closest('[hidden]')||!button.getClientRects().length||getComputedStyle(button).visibility==='hidden')throw Error('Actual visible control is unavailable: '+requested);button.click();return {ok:true};})()")
    private fun confirm() = evaluate("(()=>{const field=document.getElementById('confirm-code');field.checked=true;field.dispatchEvent(new Event('change',{bubbles:true}));return {ok:true};})()")
    private fun waitFor(label: String, timeout: Long = 65000,
                        diagnosticSnapshot: (JSONObject) -> JSONObject = { it }, condition: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < until) { if (condition()) return; SystemClock.sleep(100) }
        val local = if (::view.isInitialized) runCatching { diagnosticSnapshot(state()).toString() }.getOrDefault("unavailable") else "unavailable"
        error("$label timed out. Android: $local; desktop: ${runCatching { diagnosticSnapshot(desktop("state")).toString() }.getOrDefault("unavailable")}")
    }
    private fun picker(uri: Uri): Instrumentation.ActivityMonitor {
        target.grantUriPermission(target.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        val result = Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        return instrumentation.addMonitor(IntentFilter(Intent.ACTION_OPEN_DOCUMENT_TREE), Instrumentation.ActivityResult(Activity.RESULT_OK, result), true).also { monitors.add(it) }
    }
    private fun drop(monitor: Instrumentation.ActivityMonitor) { instrumentation.removeMonitor(monitor); monitors.remove(monitor); assertEquals("Exactly one explicit SAF selection", 1, monitor.hits) }
    private fun viewMonitor(uri: Uri, mime: String): Instrumentation.ActivityMonitor {
        val filter = IntentFilter(Intent.ACTION_VIEW).apply {
            addDataScheme("content"); addDataAuthority(requireNotNull(uri.authority), null)
            addDataPath(requireNotNull(uri.path), PatternMatcher.PATTERN_LITERAL); addDataType(mime)
        }
        return instrumentation.addMonitor(filter, Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null), true).also { monitors.add(it) }
    }
    private fun finishViewMonitor(monitor: Instrumentation.ActivityMonitor) {
        val deadline = SystemClock.elapsedRealtime() + 15000
        while (monitor.hits == 0 && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(50)
        instrumentation.removeMonitor(monitor); monitors.remove(monitor)
        assertEquals("One native VIEW action resolves the exact receipt URI", 1, monitor.hits)
    }
    private fun join(invitation: String) {
        evaluate("(()=>{const modern=!!document.documentElement.dataset.surface;if(modern)__home54.openCodeFallback();else document.getElementById('receive-mode').click();const field=document.getElementById(modern?'id-code-input':'join-text');field.value=${JSONObject.quote(invitation)};field.dispatchEvent(new Event('input',{bubbles:true}));const button=document.getElementById(modern?'id-code-join':'join');if(button.disabled||button.closest('[hidden]'))throw Error('Visible code connection must be enabled');button.click();return {ok:true};})()")
    }
    private fun authenticated() {
        waitFor("Both genuine RTC endpoints verify each other's native identity") { state().optString("sas").isNotBlank() && desktop("state").optString("sas").isNotBlank() }
        val phone = state(); val computer = desktop("state")
        assertEquals("SAS must match between the native device identities", computer.getString("sas"), phone.getString("sas"))
        assertEquals("No Android payload before owner approvals", 0L, phone.getLong("sent"))
        assertEquals("No desktop payload before owner approvals", 0L, computer.getLong("sent"))
        confirm(); desktop("confirm")
        waitFor("Selected ICE candidates are direct on both native platforms") { state().getJSONArray("direct").length() > 0 && desktop("state").getJSONArray("direct").length() > 0 }
        for (peer in listOf(state(), desktop("state"))) {
            assertTrue(peer.getBoolean("stunOnly")); assertEquals("RELAY_FORBIDDEN", peer.getString("relayRejected"))
            val pair = peer.getJSONArray("direct").getJSONObject(0)
            assertTrue(pair.getString("local") in setOf("host", "srflx", "prflx")); assertTrue(pair.getString("remote") in setOf("host", "srflx", "prflx"))
        }
    }
    private fun receiveFromDesktop(fixture: String = "standard") {
        if (fixture != "standard") desktop("open", JSONObject().put("fixture", fixture))
        desktop("choose"); waitFor("Desktop selects real source files and enables the visible invitation button") {
            val value = desktop("state"); value.getBoolean("sourceReady") && value.getBoolean("createReady")
        }
        connectionStartedAtMs = SystemClock.elapsedRealtime()
        desktop("create"); waitFor("Desktop creates encrypted invitation") { desktop("state").getString("invite").isNotBlank() }
        join(desktop("state").getString("invite")); authenticated()
        authenticatedAtMs = SystemClock.elapsedRealtime()
        connectionSetupMs = authenticatedAtMs - connectionStartedAtMs
        waitFor("Desktop host approval enabled") { desktop("state").getBoolean("hostReady") }; desktop("approve-host")
        waitFor("Android receives manifest without payload") { state().getBoolean("receiverReady") }
        assertEquals(0L, desktop("state").getLong("sent")); assertEquals(0L, state().getLong("received"))
    }
    private fun digest(file: File): String {
        val hash = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { stream -> val bytes = ByteArray(65536); while (true) { val read = stream.read(bytes); if (read < 0) break; hash.update(bytes, 0, read) } }
        return hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    @Suppress("DEPRECATION")
    private fun flashServiceState(): JSONObject {
        // The platform still reports the caller's own services on API26+.
        // This is test observation, never a production lifecycle decision.
        val entries = target.getSystemService(ActivityManager::class.java).getRunningServices(Int.MAX_VALUE)
            .filter { it.service.packageName == target.packageName && it.service.className == FlashService::class.java.name }
        return JSONObject().put("running", entries.isNotEmpty()).put("foreground", entries.any { it.foreground })
            .put("processIds", JSONArray(entries.map { it.pid }))
    }
    private fun capture(name: String, value: JSONObject) {
        File(evidence, "$name.json").writeText(value.toString(2))
        assertTrue(UiDevice.getInstance(instrumentation).takeScreenshot(File(evidence, "$name.png")))
        desktop("capture", JSONObject().put("name", name))
    }
    private fun <T> onMain(block: () -> T): T {
        val result = AtomicReference<Result<T>>()
        instrumentation.runOnMainSync { result.set(runCatching(block)) }
        return result.get().getOrThrow()
    }
    private fun homeColor(value: JSONObject, name: String, expected: IntArray): Boolean {
        val image = value.getJSONObject("home").getJSONObject(name)
        if (!image.optBoolean("present")) return false
        val rgb = image.getJSONArray("rgb")
        return (0..2).all { kotlin.math.abs(rgb.getInt(it) - expected[it]) <= 12 }
    }
    private fun peerFrameSnapshot(value: JSONObject): JSONObject {
        // Fixed numeric/boolean fields only: never persist invitations, SAS,
        // device names, page URLs, message payloads or free-form error text.
        fun number(source: JSONObject, key: String, maximum: Long = Long.MAX_VALUE): Any =
            (source.opt(key) as? Number)?.toLong()?.takeIf { it in 0..maximum } ?: JSONObject.NULL
        fun flag(source: JSONObject, key: String): Any = (source.opt(key) as? Boolean) ?: JSONObject.NULL
        val result = JSONObject().put("available", true)
        for (key in listOf("sent", "received", "maxFrame", "maxBuffer", "openChannels")) result.put(key, number(value, key))
        for (key in listOf("running", "stunOnly")) result.put(key, flag(value, key))
        val home = value.optJSONObject("home") ?: JSONObject()
        val visible = JSONObject()
        for (key in listOf("session", "acceptReady", "startReady", "localSharing")) visible.put(key, flag(home, key))
        for (name in listOf("local", "peer")) {
            val image = home.optJSONObject(name) ?: JSONObject()
            val rgb = image.optJSONArray("rgb")
            val sample = JSONObject().put("present", flag(image, "present"))
                .put("width", number(image, "width", 32768)).put("height", number(image, "height", 32768))
                .put("rgb", if (rgb == null) JSONObject.NULL else JSONArray((0..2).map { index ->
                    (rgb.opt(index) as? Number)?.toInt()?.takeIf { it in 0..255 } ?: JSONObject.NULL
                }))
            visible.put(name, sample)
        }
        result.put("home", visible)
        val direct = value.optJSONArray("direct") ?: JSONArray()
        val safeDirect = JSONArray()
        for (index in 0 until minOf(direct.length(), 8)) {
            val pair = direct.optJSONObject(index) ?: continue
            val item = JSONObject()
            for (key in listOf("local", "remote"))
                if (pair.optString(key) in setOf("host", "srflx", "prflx", "relay")) item.put(key, pair.getString(key))
            safeDirect.put(item)
        }
        result.put("direct", safeDirect)
        value.optJSONObject("native")?.let { native ->
            val counters = JSONObject()
            for (key in listOf("homeFrames", "homeBytes", "readBytes", "writtenBytes")) counters.put(key, number(native, key))
            result.put("native", counters)
        }
        return result
    }
    private fun portCanvasObservation(): JSONObject = evaluate("""(()=>{
        const allowed=(value,values)=>values.includes(value)?value:'unknown',sample=side=>{
            const canvas=document.getElementById('home-'+side+'-canvas'),label=document.getElementById('home-'+side+'-empty');
            if(!canvas||!label)return {available:false};
            const rect=canvas.getBoundingClientRect(),style=getComputedStyle(canvas);
            const reasons={'Собеседник приостановил показ':'remote-paused','Снимок временно недоступен':'decode-unavailable',
                'Показ завершён':'ended','Собеседник пока не показывает Дом':'not-sharing','Ты пока не показываешь Дом':'not-sharing',
                'Собеседник пока не показывает комнату':'not-sharing','Ты пока не показываешь комнату':'not-sharing',
                'The other person is not sharing a room yet':'not-sharing','You are not sharing a room yet':'not-sharing',
                'Твой показ остановлен':'local-stopped','Вернись к текущему столу':'return-home','Вернись в текущую комнату':'return-home',
                'Return to the current room':'return-home','Открой сайт в своём Доме':'return-home',
                'Показ на паузе: вернись к столу':'local-paused','Показ на паузе: вернись в комнату':'local-paused',
                'Sharing paused: return to the room':'local-paused','Показ на паузе: открой сайт в Доме':'local-paused'};
            return {available:true,hidden:canvas.hidden,width:canvas.width,height:canvas.height,
                bounds:[rect.x,rect.y,rect.width,rect.height].map(x=>Number.isFinite(x)?Math.round(x):null),
                display:allowed(style.display,['none','block','inline','inline-block','flex']),
                visibility:allowed(style.visibility,['visible','hidden','collapse']),
                emptyHidden:label.hidden,emptyReason:reasons[label.textContent]||'unknown'};
        };return {observedAtMs:Math.round(performance.now()),visible:document.visibilityState==='visible',focused:document.hasFocus(),
            selection:allowed(document.documentElement.dataset.portSelection,['local','peer','both']),
            connected:document.documentElement.dataset.portConnected==='true',errorVisible:!document.getElementById('error').hidden,
            rtc:{peers:__home54.pcs.slice(-4).map(pc=>({connection:allowed(pc.connectionState,['new','connecting','connected','disconnected','failed','closed']),
                    ice:allowed(pc.iceConnectionState,['new','checking','connected','completed','disconnected','failed','closed']),
                    signaling:allowed(pc.signalingState,['stable','have-local-offer','have-remote-offer','have-local-pranswer','have-remote-pranswer','closed'])})),
                channels:__home54.channels.slice(-4).map(channel=>({state:allowed(channel.readyState,['connecting','open','closing','closed']),
                    bufferedBytes:Number.isSafeInteger(channel.bufferedAmount)&&channel.bufferedAmount>=0?channel.bufferedAmount:null}))},
            local:sample('local'),peer:sample('peer')};
        })()""")
    private fun viewerObservation(phase: String): JSONObject = onMain {
        val decor = activity.window.decorView
        val insets = androidx.core.view.ViewCompat.getRootWindowInsets(decor)
        val bars = insets?.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars())
        val ime = insets?.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime())
        JSONObject().put("phase", phase).put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
            .put("fullscreen", activity.viewerFullscreen).put("finishing", activity.isFinishing).put("destroyed", activity.isDestroyed)
            .put("windowFocused", activity.hasWindowFocus()).put("webViewAttached", view.isAttachedToWindow)
            .put("sameAttachedWebView", decor.findViewWithTag<WebView>("mouse_port_native") === view)
            .put("activityResumed", ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).any { it === activity })
            .put("webViewWidth", view.width).put("webViewHeight", view.height).put("decorWidth", decor.width).put("decorHeight", decor.height)
            .put("systemBarsVisible", insets?.isVisible(androidx.core.view.WindowInsetsCompat.Type.systemBars()) ?: JSONObject.NULL)
            .put("imeVisible", insets?.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime()) ?: JSONObject.NULL)
            .put("systemBarsTop", bars?.top ?: JSONObject.NULL).put("systemBarsBottom", bars?.bottom ?: JSONObject.NULL)
            .put("imeBottom", ime?.bottom ?: JSONObject.NULL).put("focusedViewClass", activity.currentFocus?.javaClass?.name ?: JSONObject.NULL)
    }
    private fun homeReturnObservation(phase: String, includeHierarchy: Boolean): JSONObject {
        val result = onMain {
            val resumed = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).toList()
            val home = resumed.filterIsInstance<MainActivity>().singleOrNull()
            JSONObject().put("phase", phase).put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
                .put("resumedCount", resumed.size).put("resumedTruncated", resumed.size > 4)
                .put("resumed", JSONArray(resumed.take(4).map { current -> JSONObject()
                    .put("className", current.javaClass.name.take(160)).put("identity", System.identityHashCode(current))
                    .put("finishing", current.isFinishing).put("destroyed", current.isDestroyed) }))
                .put("homePresent", home != null).also { row -> if (home != null) {
                    val decor = home.window.peekDecorView()
                    val insets = decor?.let { androidx.core.view.ViewCompat.getRootWindowInsets(it) }
                    row.put("accountReady", home.accountReady).put("startupLocked", home.startupLocked)
                        .put("welcomeComplete", home.home.welcomeComplete).put("privateMode", home.home.privateMode)
                        .put("controllerReady", home.controller.ready).put("fullscreen", home.controller.fullScreen)
                        .put("overviewVisible", home.controller.overviewVisible)
                        .put("profileMatchesPreference", home.home.profileKey == target.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
                        .put("windowFocused", home.hasWindowFocus()).put("decorAttached", decor?.isAttachedToWindow ?: false)
                        .put("decorShown", decor?.isShown ?: false).put("decorWidth", decor?.width ?: 0).put("decorHeight", decor?.height ?: 0)
                        .put("imeVisible", insets?.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime()) ?: JSONObject.NULL)
                        .put("focusedViewClass", home.currentFocus?.javaClass?.name?.take(160) ?: JSONObject.NULL)
                } }
        }
        if (includeHierarchy) {
            val nodes = JSONArray()
            var truncated = false
            var childReads = 0
            var unavailableChildren = 0
            val allowed = setOf("home_menu", "home_toolbar", "home_address", "home_sheet", "home_sheet_surface", "home_grid",
                "home_content", "home_locked_restore", "home_downloads", "home_close_search", "avatar_picker", "avatar_skip",
                "avatar_choose", "welcome_screen", "welcome_continue", "panel_close")
            fun visit(node: AccessibilityNodeInfo, depth: Int) {
                try {
                    if (nodes.length() >= 128 || depth > 16) { truncated = true; return }
                    val bounds = Rect().also(node::getBoundsInScreen)
                    val resource = node.viewIdResourceName?.takeIf { it in allowed || it.matches(Regex(
                        "(?:android|com\\.android\\.systemui|com\\.android\\.inputmethod\\.latin|com\\.google\\.android\\.inputmethod\\.latin):id/[A-Za-z_][A-Za-z0-9_]{0,99}")) }
                    val name = node.className?.toString()?.takeIf { it.matches(Regex("[A-Za-z_][A-Za-z0-9_.$]{0,159}")) }
                    nodes.put(JSONObject().put("className", name ?: JSONObject.NULL).put("resourceName", resource ?: JSONObject.NULL)
                        .put("windowId", node.windowId).put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                        .put("visible", node.isVisibleToUser).put("clickable", node.isClickable).put("enabled", node.isEnabled))
                    val childCount = node.childCount
                    if (depth >= 16) { if (childCount > 0) truncated = true; return }
                    for (index in 0 until childCount) {
                        if (nodes.length() >= 128 || childReads >= 128) { truncated = true; break }
                        childReads++
                        val child = node.getChild(index)
                        if (child == null) unavailableChildren++ else visit(child, depth + 1)
                    }
                } finally { node.recycle() }
            }
            val root = instrumentation.uiAutomation.rootInActiveWindow
            result.put("activeRootPresent", root != null)
            root?.let { visit(it, 0) }
            result.put("nodeLimit", 128).put("depthLimit", 16).put("childReadLimit", 128)
                .put("childReads", childReads).put("unavailableChildren", unavailableChildren).put("truncated", truncated).put("nodes", nodes)
        }
        return result
    }
    private fun viewerSystemUiObservation(): JSONObject {
        val nodes = JSONArray()
        var truncated = false
        fun visit(node: AccessibilityNodeInfo, depth: Int) {
            try {
                if (nodes.length() >= 128 || depth > 16) { truncated = true; return }
                val bounds = Rect().also { node.getBoundsInScreen(it) }
                val resource = node.viewIdResourceName?.takeIf {
                    it.matches(Regex("(?:android|com\\.android\\.systemui|com\\.android\\.inputmethod\\.latin|com\\.google\\.android\\.inputmethod\\.latin):id/[A-Za-z_][A-Za-z0-9_]{0,99}"))
                }
                val className = node.className?.toString()?.takeIf { it.matches(Regex("[A-Za-z_][A-Za-z0-9_.$]{0,159}")) }
                nodes.put(JSONObject().put("className", className ?: JSONObject.NULL).put("systemResourceName", resource ?: JSONObject.NULL)
                    .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                    .put("visible", node.isVisibleToUser).put("clickable", node.isClickable).put("enabled", node.isEnabled))
                for (index in 0 until node.childCount) {
                    if (nodes.length() >= 128) { truncated = true; break }
                    node.getChild(index)?.let { visit(it, depth + 1) }
                }
            } finally { node.recycle() }
        }
        val root = instrumentation.uiAutomation.rootInActiveWindow
        val rootPresent = root != null
        root?.let { visit(it, 0) }
        // Resource IDs and geometry only: never inspect node text, descriptions,
        // input values, page URLs, invitation contents, or the accessibility title.
        return JSONObject().put("activeWindowPresent", rootPresent).put("nodeLimit", 128)
            .put("truncated", truncated).put("nodes", nodes)
    }

    @Test fun directHomeSharingRequiresIndependentOwnerConsentAndStopsAtPrivateBoundary() {
        val device = UiDevice.getInstance(instrumentation)
        device.wakeUp()
        instrumentation.runOnMainSync { activity.finish(); FlashService.stopForPrivacy(target) }
        desktop("open", JSONObject().put("surface", "port"))
        val fixture = desktop("home-open")
        target.startActivity(Intent(target, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        waitFor("The real ordinary Home must be visible before a share can be offered") {
            val current = onMain { ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().singleOrNull() }
            if (current != null && onMain { current.accountReady && !current.startupLocked && current.home.welcomeComplete && !current.home.privateMode }) {
                browserActivity = current; true
            } else false
        }
        val home = requireNotNull(browserActivity)
        val page = fixture.getString("pageOrigin") + "/home/blue"
        onMain { home.controller.open(page, newWindow = true, isPrivate = false) }
        waitFor("A genuine Gecko page is loaded and visible") { onMain { home.home.current?.url == page && !home.controller.currentStatus.loading && home.visibleSharedBrowser() != null } }
        assertTrue(device.wait(Until.hasObject(By.textContains("Live Home blue")), 20000))
        launchFlash(onMain { home.home.profileKey }, port = true)

        desktop("home-create")
        waitFor("Desktop creates a signed-purpose Home invitation") { desktop("state").getString("invite").isNotBlank() }
        join(desktop("state").getString("invite")); authenticated()
        assertTrue(state().getJSONObject("home").getBoolean("session"))
        assertTrue(desktop("state").getJSONObject("home").getBoolean("session"))
        click("home-accept")
        waitFor("One acceptance cannot start either owner's Home capture") { !state().getJSONObject("home").getBoolean("acceptReady") }
        assertEquals(0L, state().getLong("sent")); assertEquals(0L, desktop("state").getLong("sent"))
        assertFalse(state().getJSONObject("home").getBoolean("startReady"))
        desktop("home-accept")
        waitFor("Both owners independently accept the authenticated Home session") {
            state().getJSONObject("home").getBoolean("startReady") && desktop("state").getJSONObject("home").getBoolean("startReady")
        }
        assertEquals("Session acceptance never starts a camera or browser capture", 0L, state().getLong("sent"))
        assertEquals(0L, desktop("state").getLong("sent"))
        desktop("home-start")
        waitFor("Real Electron visible-pane JPEGs reach and decode on Android over direct RTC") { homeColor(state(), "peer", intArrayOf(183, 28, 28)) }
        assertEquals("The Android owner still has not chosen to share", 0L, state().getLong("sent"))
        assertFalse(onMain { HomeShareProvider.sharing })

        val viewerObservations = JSONArray()
        val viewerEvidence = File(evidence, "home59-port-viewer-transitions.json")
        fun observeViewer(phase: String, beforeBack: Boolean = false,
                          screenshotName: String = "home59-port-viewer-before-back.png", action: JSONObject? = null) {
            val systemUi = if (beforeBack) viewerSystemUiObservation() else null
            val screenshot = if (beforeBack) device.takeScreenshot(File(evidence, screenshotName)) else null
            viewerObservations.put(viewerObservation(phase).put("foregroundPackage", device.currentPackageName ?: JSONObject.NULL).apply {
                if (beforeBack) put("systemUiBeforeBack", systemUi).put("screenshotBeforeBackCaptured", screenshot).put("screenshotFile", screenshotName)
                if (action != null) put("systemHintAction", action)
            })
            viewerEvidence.writeText(JSONObject().put("fixture", true).put("observations", viewerObservations).toString(2))
        }
        fun sameFocusedFullscreenViewer(): Boolean = onMain {
            val decor = activity.window.decorView
            val insets = androidx.core.view.ViewCompat.getRootWindowInsets(decor)
            val bars = insets?.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars())
            activity.viewerFullscreen && !activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus() &&
                view.isAttachedToWindow && decor.findViewWithTag<WebView>("mouse_port_native") === view &&
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).any { it === activity } &&
                insets != null && bars != null && bars.left == 0 && bars.top == 0 && bars.right == 0 && bars.bottom == 0 &&
                insets.isVisible(androidx.core.view.WindowInsetsCompat.Type.statusBars()) == false &&
                insets.isVisible(androidx.core.view.WindowInsetsCompat.Type.navigationBars()) == false &&
                insets.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime()) == false
        }
        observeViewer("windowed")
        val windowedHeight = onMain { view.height }
        try {
            click("port-fullscreen")
            waitFor("The visible Port control hides the actual Android chrome and expands its WebView") {
                onMain { activity.viewerFullscreen && view.height > windowedHeight &&
                    androidx.core.view.ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(androidx.core.view.WindowInsetsCompat.Type.systemBars()) == false }
            }
            assertTrue(evaluate("({active:document.getElementById('port-fullscreen').getAttribute('aria-pressed')==='true'})").getBoolean("active"))
            observeViewer("fullscreen-before-system-hint", beforeBack = true, screenshotName = "home59-port-viewer-system-hint.png")
            // A fresh owned AVD presents Android's first-immersive explanation.
            // It owns input focus, so acknowledge its actual native button before
            // testing the app's Back. Never dismiss an unrelated dialog or use Back.
            if (device.currentPackageName == "android" || device.hasObject(By.res("android:id/immersive_cling_title").pkg("android"))) {
                assertEquals("Only the observed Android immersive explanation may be acknowledged", "android", device.currentPackageName)
                for (resource in listOf("immersive_cling_icon", "immersive_cling_title", "immersive_cling_description")) {
                    val node = requireNotNull(device.findObject(By.res("android:id/$resource").pkg("android"))) { "The exact Android immersive explanation is required" }
                    assertFalse("The system explanation must actually be visible", node.visibleBounds.isEmpty)
                }
                val buttons = device.findObjects(By.res("android:id/ok").pkg("android"))
                assertEquals("The exact system explanation has one native acknowledgement", 1, buttons.size)
                val button = buttons.single()
                assertTrue("The native system acknowledgement is enabled and clickable", button.isEnabled && button.isClickable)
                val bounds = button.visibleBounds
                assertFalse("The native system acknowledgement is visible", bounds.isEmpty)
                val action = JSONObject().put("package", "android").put("resourceName", "android:id/ok")
                    .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                observeViewer("system-hint-verified", action = action)
                assertTrue("A real native tap acknowledges the system explanation", device.click(bounds.centerX(), bounds.centerY()))
                observeViewer("system-hint-tapped", action = JSONObject(action.toString()).put("nativeTapDelivered", true))
            }
            waitFor("The same expanded Port viewer regains native focus after the system explanation", timeout = 15000) {
                sameFocusedFullscreenViewer() && onMain { view.height > windowedHeight }
            }
            observeViewer("fullscreen-before-back", beforeBack = true)
            assertTrue("The same fullscreen viewer owns Back immediately before input", sameFocusedFullscreenViewer())
            device.pressBack()
            observeViewer("back-delivered")
            waitFor("Native Back restores the same Port viewer without closing its session") {
                onMain { !activity.viewerFullscreen && !activity.isFinishing && view.height == windowedHeight }
            }
            observeViewer("windowed-after-back")
        } catch (failure: Throwable) {
            observeViewer("fullscreen-back-failed")
            device.takeScreenshot(File(evidence, "home59-port-viewer-transition-failed.png"))
            throw failure
        }
        assertFalse(evaluate("({active:document.getElementById('port-fullscreen').getAttribute('aria-pressed')==='true'})").getBoolean("active"))
        val peerObservations = JSONArray()
        val peerEvidence = JSONObject().put("fixture", true).put("expectedRgb", JSONArray(listOf(183, 28, 28)))
            .put("channelTolerance", 12).put("observations", peerObservations)
        fun observePeer(phase: String, sampled: JSONObject? = null) {
            check(peerObservations.length() < 4)
            val selection = runCatching {
                evaluate("({selection:document.documentElement.dataset.portSelection})").optString("selection")
                    .takeIf { it in setOf("local", "peer", "both") }
            }.getOrNull()
            peerObservations.put(JSONObject().put("phase", phase).put("elapsedRealtimeMs", SystemClock.elapsedRealtime())
                .put("selection", selection ?: JSONObject.NULL)
                .put("android", runCatching { peerFrameSnapshot(sampled ?: state()) }.getOrElse { JSONObject().put("available", false) })
                .put("desktop", runCatching { peerFrameSnapshot(desktop("state")) }.getOrElse { JSONObject().put("available", false) })
                .put("renderer", runCatching { portCanvasObservation() }.getOrElse { JSONObject().put("available", false) })
                .put("viewer", runCatching { viewerObservation(phase).put("ownerSharing", onMain { HomeShareProvider.sharing }) }
                    .getOrElse { JSONObject().put("available", false) }))
        }
        var peerFailure: Throwable? = null
        var pixelChecks = 0
        var matchedPeer: JSONObject? = null
        try {
            observePeer("before-local")
            evaluate("(()=>{document.querySelector('[data-port-select=local]').click();return {ok:true};})()")
            assertEquals("local", evaluate("({selection:document.documentElement.dataset.portSelection})").getString("selection"))
            assertFalse(onMain { HomeShareProvider.sharing }); assertEquals(0L, state().getLong("sent"))
            evaluate("(()=>{document.querySelector('[data-port-select=peer]').click();return {ok:true};})()")
            assertEquals("peer", evaluate("({selection:document.documentElement.dataset.portSelection})").getString("selection"))
            observePeer("peer-selected", state())
            // Selection changes visibility only. Keep observing the real canvas
            // until the independent receive/decode path supplies the same pixels.
            waitFor("The selected peer canvas contains the real red Home frame", diagnosticSnapshot = ::peerFrameSnapshot) {
                val sampled = state(); pixelChecks++
                peerEvidence.put("lastPixelSample", peerFrameSnapshot(sampled))
                homeColor(sampled, "peer", intArrayOf(183, 28, 28)).also { if (it) matchedPeer = sampled }
            }
            assertFalse(onMain { HomeShareProvider.sharing }); assertEquals(0L, state().getLong("sent"))
            observePeer("peer-pixels-verified", checkNotNull(matchedPeer))
            capture("home59-port-viewer", JSONObject().put("fixture", true).put("nativeFullscreenAndBack", true)
                .put("viewerSwitchDoesNotGrantCapture", true).put("realPeerPixels", true))
        } catch (failure: Throwable) {
            peerFailure = failure
            peerEvidence.put("failureScreenshotCaptured", runCatching {
                device.takeScreenshot(File(evidence, "home59-port-peer-frame-failed.png"))
            }.getOrDefault(false))
            runCatching { observePeer("failed") }
            throw failure
        } finally {
            peerEvidence.put("passed", peerFailure == null).put("pixelChecks", pixelChecks)
            try { File(evidence, "home59-port-peer-frame-observations.json").writeText(peerEvidence.toString(2)) }
            catch (failure: Throwable) { if (peerFailure == null) throw failure else peerFailure.addSuppressed(failure) }
        }

        click("home-start")
        assertTrue("Owner consent brings the actual browser forward with a visible stop control", device.wait(Until.hasObject(By.res("home_share_stop")), 15000))
        waitFor("Real Gecko visible pixels reach and decode on the desktop over direct RTC") { homeColor(desktop("state"), "peer", intArrayOf(23, 71, 168)) }
        assertNull("Dedicated Port rendering does not duplicate a native floating peer preview", onMain { HomeShareProvider.previewFor(home.home.profileKey) })
        val phone = state(); val computer = desktop("state")
        for (value in listOf(phone, computer)) {
            assertTrue(value.getLong("sent") > 0); assertTrue(value.getLong("received") > 0)
            assertTrue(value.getInt("maxFrame") <= 16384); assertEquals(1, value.getInt("openChannels"))
            val pair = value.getJSONArray("direct").getJSONObject(0)
            assertTrue(pair.getString("local") in setOf("host", "srflx", "prflx")); assertTrue(pair.getString("remote") in setOf("host", "srflx", "prflx"))
        }
        assertTrue(computer.getJSONObject("native").getInt("homeFrames") > 0)
        val receipt = JSONObject().put("fixture", true).put("physicalPhone", false).put("nativeAndroidGecko", true)
            .put("nativeDesktopWebContents", true).put("authenticatedDirectRtc", true)
            .put("independentAcceptance", true).put("independentCaptureOptIn", true).put("verifiedBidirectionalPixels", true)
            .put("dedicatedPortSurface", true).put("nativeFullscreenAndBack", true).put("viewerSwitchDoesNotGrantCapture", true)
            .put("android", phone).put("desktop", computer)
        capture("flash-home-live", receipt)

        desktop("home-stop")
        waitFor("One owner's stop clears only that owner's incoming preview") { !state().getJSONObject("home").getJSONObject("peer").getBoolean("present") && onMain { HomeShareProvider.previewFor(home.home.profileKey) == null } }
        assertTrue(onMain { HomeShareProvider.sharing }); assertTrue(homeColor(desktop("state"), "peer", intArrayOf(23, 71, 168)))
        receipt.put("independentOwnerStop", true)
        onMain { home.controller.open(fixture.getString("pageOrigin") + "/home/green", newWindow = true, isPrivate = true) }
        waitFor("Entering an actual private Gecko window revokes the live sender and all peer previews") {
            onMain { home.home.privateMode && !HomeShareProvider.sharing && HomeShareProvider.peerPreview == null }
        }
        waitFor("The remote authenticated RTC session closes and its actual canvas is cleared") {
            val value = desktop("state")
            if (value.getJSONObject("home").getJSONObject("peer").optBoolean("present")) assertTrue("A private green page must never appear remotely", homeColor(value, "peer", intArrayOf(23, 71, 168)))
            !value.getBoolean("running") && !value.getJSONObject("home").getJSONObject("peer").getBoolean("present")
        }
        onMain { home.controller.closePrivate() }
        assertFalse("Returning to the ordinary Home never resumes the previous consent", onMain { HomeShareProvider.sharing })
        File(evidence, "flash-home-live.json").writeText(receipt.put("privateBoundaryClosedSession", true).put("privatePixelsExcluded", true)
            .put("oldConsentNotRevived", true).put("desktopAfterPrivate", desktop("state")).toString(2))
    }

    @Test fun desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory() {
        val profile = requireNotNull(target.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
        val history = FlashDownloads(target, profile)
        val previousTransfers = history.list().map { it.transferId }.toSet()
        receiveFromDesktop()
        // The real receiver must refuse an existing user file before sending
        // ready/allowing the sender to read even the first payload block.
        val existing = File(root, "receive/Desktop/desktop.bin").apply { parentFile!!.mkdirs(); writeText("Existing owner data") }
        val refused = picker(destination); click("approve-receiver")
        // The shared desktop protocol keeps a rejected destination recoverable:
        // no receive capability or ready message exists, so another folder may
        // be selected. Only an explicit owner stop must close both peers.
        waitFor("An occupied filename is refused before payload") {
            val phone = state()
            phone.getBoolean("receiverReady") && phone.getString("error").contains("уже есть файл с таким именем")
        }; drop(refused)
        assertEquals("Existing owner data", existing.readText()); assertEquals(0L, desktop("state").getLong("sent")); assertEquals(0L, state().getLong("received"))
        assertEquals("The desktop must not read a payload block before destination acceptance", 0L, desktop("state").getJSONObject("native").getLong("readBytes"))
        assertFalse(state().getBoolean("complete")); assertFalse(desktop("state").getBoolean("complete"))
        capture("flash-existing-file-refused", JSONObject().put("android", state()).put("desktop", desktop("state"))
            .put("existingSha256", digest(existing)).put("existingBytes", existing.length()))
        click("pause")
        waitFor("Owner stop closes both peers after the rejected destination") { !state().getBoolean("running") && !desktop("state").getBoolean("running") }
        assertEquals("Existing owner data", existing.readText()); assertEquals(0L, desktop("state").getLong("sent")); assertEquals(0L, state().getLong("received"))
        assertTrue(existing.delete()); click("new-transfer")
        waitFor("A new transfer can start after destination rejection") { state().getBoolean("ready") }; desktop("open"); receiveFromDesktop()
        val selection = picker(destination); click("approve-receiver")
        waitFor("Both endpoints acknowledge all persisted files", 120000) { state().getBoolean("complete") && desktop("state").getBoolean("complete") }; drop(selection)
        val files = desktop("source").getJSONArray("files")
        for (i in 0 until files.length()) {
            val expected = files.getJSONObject(i); val file = File(root, "receive/" + expected.getString("path"))
            if (expected.optBoolean("directory")) assertTrue("Empty directories survive SAF receive", file.isDirectory)
            else { assertEquals(expected.getLong("size"), file.length()); assertEquals(expected.getString("sha256"), digest(file)) }
        }
        val phone = state(); assertTrue(phone.getLong("received") > 5 * 1048576); assertTrue(desktop("state").getInt("maxFrame") <= 16384)
        val received = history.refresh().filter { it.transferId !in previousTransfers }
        val expectedFiles = (0 until files.length()).map { files.getJSONObject(it) }.filterNot { it.optBoolean("directory") }
        assertEquals(expectedFiles.size, received.size)
        assertEquals("One completed native transfer owns these Downloads entries", 1, received.map { it.transferId }.toSet().size)
        for (expected in expectedFiles) {
            val entry = received.single { it.name == expected.getString("path") }
            assertEquals(expected.getLong("size"), entry.size); assertEquals(expected.getString("sha256"), entry.sha256)
            assertEquals(entry.uri, history.fileIntent(entry.transferId, entry.fileId).data)
        }
        val transfer = received.first().transferId
        waitFor("Completed receive exposes the native Open folder action") {
            evaluate("(()=>{const b=document.getElementById('open-received-folder');return {visible:!!b&&!b.hidden&&!b.disabled};})()").getBoolean("visible")
        }
        val folderIntent = history.folderIntent(transfer, null)
        val receivedFolder = viewMonitor(requireNotNull(folderIntent.data), DocumentsContract.Document.MIME_TYPE_DIR)
        click("open-received-folder"); finishViewMonitor(receivedFolder)
        capture("flash-desktop-to-android", JSONObject().put("android", phone).put("desktop", desktop("state")).put("verifiedFiles", files)
            .put("receivedDownloadCount", received.size).put("receivedFolderActionVerified", true))

        val returnObservations = JSONArray()
        fun observeReturn(phase: String, includeHierarchy: Boolean) {
            runCatching {
                check(returnObservations.length() < 2)
                val row = runCatching { homeReturnObservation(phase, includeHierarchy) }
                    .getOrElse { JSONObject().put("phase", phase).put("readError", it.javaClass.simpleName.take(80)) }
                returnObservations.put(row)
                val payload = JSONObject().put("schema", "mouse-home59-flash-return/v1").put("fixtureOnly", true)
                    .put("passive", true).put("snapshotLimit", 2).put("byteLimit", 131072)
                    .put("observations", returnObservations).toString(2)
                check(payload.toByteArray(Charsets.UTF_8).size <= 131072)
                File(evidence, "home59-flash-home-return.json").writeText(payload)
            }
        }
        try {
            // Close the transfer surface, then use the actual shared Downloads panel.
            onMain { activity.finish(); FlashService.stopForPrivacy(target) }
            val device = UiDevice.getInstance(instrumentation)
            target.startActivity(Intent(target, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            HomeNativeNavigation.completeWelcomeIfShown(device)
            val deadline = SystemClock.elapsedRealtime() + 30000
            var home: MainActivity? = null
            while (home == null && SystemClock.elapsedRealtime() < deadline) {
                home = onMain { ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().singleOrNull()?.takeIf { it.accountReady && !it.startupLocked } }
                if (home == null) SystemClock.sleep(50)
            }
            browserActivity = requireNotNull(home) { "The real Home must return after Flash" }
            observeReturn("before-menu", false)
            HomeNativeNavigation.action(device, "home_menu").click()
            HomeNativeNavigation.action(device, "home_downloads").click()
            val entry = received.first()
            val openTag = "flash_download_open_${entry.transferId}_${entry.fileId}"
            for (attempt in 0 until 8) {
                if (device.hasObject(By.res(openTag))) break
                val list = device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                if (list == null) { SystemClock.sleep(100); continue }
                list.scroll(Direction.DOWN, .6f); device.waitForIdle(1000)
            }
            assertTrue("A received file appears in unified native Downloads", device.wait(Until.hasObject(By.res(openTag)), 15000))
            assertTrue("The native download identifies its Flash source", device.hasObject(By.text("Flash")))
            val openIntent = history.fileIntent(entry.transferId, entry.fileId)
            val fileView = viewMonitor(requireNotNull(openIntent.data), requireNotNull(openIntent.type))
            requireNotNull(device.findObject(By.res(openTag))).click(); finishViewMonitor(fileView)
            val parentIntent = history.folderIntent(entry.transferId, entry.fileId)
            val folderView = viewMonitor(requireNotNull(parentIntent.data), DocumentsContract.Document.MIME_TYPE_DIR)
            requireNotNull(device.findObject(By.res("flash_download_folder_${entry.transferId}_${entry.fileId}"))).click(); finishViewMonitor(folderView)
            capture("flash-unified-downloads", JSONObject().put("fixture", true).put("source", "Flash").put("receivedDownloadCount", received.size)
                .put("nativeFileActionVerified", true).put("nativeFolderActionVerified", true)
                .put("verifiedFiles", JSONArray(received.map { JSONObject().put("name", it.name).put("size", it.size).put("sha256", it.sha256).put("uri", it.uri.toString()) })))
        } catch (failure: Throwable) {
            observeReturn("failed-before-cleanup", true)
            throw failure
        }
    }

    @Test fun androidToDesktopVerifiesRealNativeBytesAndEmptyDirectory() {
        val selection = picker(source); click("choose-folder"); waitFor("Android stages the selected SAF source and enables the visible invitation button") {
            val value = state(); value.getBoolean("sourceReady") && value.getBoolean("createReady")
        }; drop(selection)
        val dispatch = evaluate("globalThis.__home54.createInvitationOnce()")
        File(evidence, "flash-android-invitation-dispatch.json").writeText(dispatch.toString(2))
        waitFor("Android creates encrypted invitation") { state().getString("invite").isNotBlank() }
        desktop("join", JSONObject().put("invite", state().getString("invite"))); authenticated()
        waitFor("Android host approval enabled") { state().getBoolean("hostReady") }; click("approve-host")
        waitFor("Desktop confirms receiving manifest") { desktop("state").getBoolean("receiverReady") }
        assertEquals(0L, state().getLong("sent")); desktop("approve-receiver")
        waitFor("Desktop fsync and receipts reach Android", 120000) { state().getBoolean("complete") && desktop("state").getBoolean("complete") }
        val received = desktop("files").getJSONArray("files")
        for (file in File(root, "source").walkTopDown().filter { it.isFile }.toList()) {
            val relative = file.relativeTo(File(root, "source")).invariantSeparatorsPath
            val matches = (0 until received.length()).map { received.getJSONObject(it) }.filter { it.getString("path").endsWith("/$relative") }
            assertEquals("Each selected file is published once", 1, matches.size); assertEquals(file.length(), matches.single().getLong("size")); assertEquals(digest(file), matches.single().getString("sha256"))
        }
        assertTrue((0 until received.length()).map { received.getJSONObject(it) }.any { it.optBoolean("directory") && it.getString("path").endsWith("/empty") })
        val phone = state(); assertTrue(phone.getLong("sent") > 3 * 1048576); assertTrue(phone.getInt("maxFrame") <= 16384)
        capture("flash-android-to-desktop", JSONObject().put("android", phone).put("desktop", desktop("state")).put("verifiedFiles", received))
    }

    @Test fun ownerCancellationNeverPublishesAPartialFileAsComplete() {
        receiveFromDesktop("cancel")
        val selection = picker(destination); click("approve-receiver")
        waitFor("Real payload crosses the RTC channel before cancellation") { state().getLong("received") >= 1048576 }; drop(selection)
        click("pause")
        waitFor("Both peers close after the owner's stop action") { !state().getBoolean("running") && !desktop("state").getBoolean("running") }
        assertFalse(state().getBoolean("complete")); assertFalse(desktop("state").getBoolean("complete"))
        assertFalse("An interrupted staged file is never published", File(root, "receive/Cancel/cancel.bin").exists())
        capture("flash-owner-cancelled", JSONObject().put("android", state()).put("desktop", desktop("state")))
    }

    @Test fun seventeenFilesRecordVerifiedBytesAndSeparateConnectionFromTransferTime() {
        receiveFromDesktop("speed")
        val selection = picker(destination)
        val acceptedAt = SystemClock.elapsedRealtime()
        click("approve-receiver")
        waitFor("All 17 real files are saved and verified", 120000) { state().getBoolean("complete") && desktop("state").getBoolean("complete") }
        val protocolCompleteAt = SystemClock.elapsedRealtime()
        val duration = protocolCompleteAt - acceptedAt
        drop(selection)
        val expected = desktop("source").getJSONArray("files")
        assertEquals(17, expected.length())
        val verifiedFiles = JSONArray()
        val auditStartedAt = SystemClock.elapsedRealtime()
        var total = 0L
        for (index in 0 until expected.length()) {
            val entry = expected.getJSONObject(index)
            val file = File(root, "receive/" + entry.getString("path"))
            val actualHash = digest(file)
            assertEquals(entry.getLong("size"), file.length())
            assertEquals(entry.getString("sha256"), actualHash)
            verifiedFiles.put(JSONObject().put("path", entry.getString("path")).put("size", file.length()).put("sha256", actualHash))
            total += file.length()
        }
        val auditFinishedAt = SystemClock.elapsedRealtime()
        assertEquals(3340000L, total)
        capture("flash-seventeen-file-timing", JSONObject().put("nativeAndroidWebView", true).put("physicalPhone", false)
            .put("fileCount", verifiedFiles.length()).put("verifiedBytes", total).put("verifiedFiles", verifiedFiles)
            .put("connectionSetupMs", connectionSetupMs).put("acceptToProtocolCompleteMs", duration)
            .put("timing", JSONObject().put("clock", "android.os.SystemClock.elapsedRealtime")
                .put("connectionStartedMs", connectionStartedAtMs).put("authenticatedObservedMs", authenticatedAtMs)
                .put("acceptClickStartedMs", acceptedAt).put("protocolCompleteObservedMs", protocolCompleteAt)
                .put("independentAuditStartedMs", auditStartedAt).put("independentAuditFinishedMs", auditFinishedAt))
            // Preserve the older field for existing readers; its exact segment
            // ends at protocolCompleteAt, before the independent SAF hash audit.
            .put("acceptToVerifiedMs", duration).put("verifiedBytesPerSecond", if (duration > 0) total * 1000 / duration else 0)
            .put("android", state()).put("desktop", desktop("state")))
    }

    @Test fun serviceFinishesRealTransferAfterActivityClosesWithScreenOff() {
        receiveFromDesktop("cancel")
        val expected = desktop("source").getJSONArray("files").getJSONObject(0)
        val selection = picker(destination)
        click("approve-receiver")
        waitFor("Payload is flowing before the visible Activity closes") { state().getLong("received") >= 1048576 }
        drop(selection)
        val notifications = target.getSystemService(NotificationManager::class.java)
        val notificationBefore = notifications.activeNotifications.any { it.id == 655 }
        assertTrue("A real visible foreground notification owns the transfer", notificationBefore)
        val serviceBefore = flashServiceState()
        assertTrue("The operating system reports the real foreground transfer service", serviceBefore.getBoolean("running") && serviceBefore.getBoolean("foreground"))
        val before = state()
        assertFalse("The payload must still be in flight when its Activity closes", before.getBoolean("complete"))
        assertTrue("Bytes must remain to be sent after the Activity closes", before.getLong("received") < expected.getLong("size"))
        instrumentation.runOnMainSync { activity.finish() }
        instrumentation.waitForIdleSync()
        val device = UiDevice.getInstance(instrumentation)
        try {
            device.sleep()
            assertFalse("The emulator screen is off during transfer", device.isScreenOn)
            // The Activity's WebView may be destroyed after a successful
            // finish. Observe the independent desktop and native SAF files.
            val deadline = SystemClock.elapsedRealtime() + 120000
            var complete = false
            var finalDesktop = JSONObject()
            while (SystemClock.elapsedRealtime() < deadline) {
                finalDesktop = desktop("state")
                if (finalDesktop.getBoolean("complete")) { complete = true; break }
                SystemClock.sleep(100)
            }
            val file = File(root, "receive/" + expected.getString("path"))
            // Save the terminal peer/native observations even if the assertion
            // fails. A missing ACK must be distinguishable from missing payload.
            File(evidence, "flash-background-observation.json").writeText(JSONObject()
                .put("activityClosed", onMain { activity.isDestroyed }).put("screenOff", !device.isScreenOn)
                .put("desktopComplete", complete).put("desktop", finalDesktop)
                .put("foregroundNotification", notifications.activeNotifications.any { it.id == 655 })
                .put("service", flashServiceState())
                .put("publishedFile", file.isFile).put("publishedBytes", if (file.isFile) file.length() else 0)
                .put("expectedBytes", expected.getLong("size"))
                .put("publishedSha256", if (file.isFile && file.length() == expected.getLong("size")) digest(file) else JSONObject.NULL)
                .put("beforeActivityClose", before).toString(2))
            assertTrue("RTC, SAF publication and final ACK survive the closed screen", complete)
            assertEquals(expected.getLong("size"), file.length())
            assertEquals(expected.getString("sha256"), digest(file))
            val cleanupStartedAt = SystemClock.elapsedRealtime()
            val stopDeadline = cleanupStartedAt + 5000
            var notificationAfter = notifications.activeNotifications.any { it.id == 655 }
            var serviceAfter = flashServiceState()
            while ((notificationAfter || serviceAfter.getBoolean("running")) && SystemClock.elapsedRealtime() < stopDeadline) {
                SystemClock.sleep(50)
                notificationAfter = notifications.activeNotifications.any { it.id == 655 }
                serviceAfter = flashServiceState()
            }
            val cleanupWaitMs = SystemClock.elapsedRealtime() - cleanupStartedAt
            val activityClosed = onMain { activity.isDestroyed }
            val screenOff = !device.isScreenOn
            val after = desktop("state")
            // Save the measured post-cleanup state before assertions too, so a
            // retained service/notification remains visible in failed artifacts.
            File(evidence, "flash-background-screen-off.json").writeText(JSONObject().put("activityClosed", activityClosed).put("screenOff", screenOff)
                .put("physicalPhone", false).put("verifiedBytes", file.length()).put("sha256", digest(file))
                .put("foregroundNotificationBeforeActivityClose", notificationBefore).put("serviceBeforeActivityClose", serviceBefore)
                .put("foregroundNotificationAfterCleanup", notificationAfter).put("serviceAfterCleanup", serviceAfter)
                .put("cleanupWaitMs", cleanupWaitMs)
                .put("beforeActivityClose", before).put("desktop", after).toString(2))
            assertTrue("The Activity remains destroyed after background completion", activityClosed)
            assertTrue("The screen stays off through completion and cleanup", screenOff)
            assertTrue("The sender observed the final ACK before background cleanup", after.getBoolean("complete"))
            assertFalse("The foreground notification is removed on verified completion", notificationAfter)
            assertFalse("The unbound service terminates after the final RTC acknowledgement", serviceAfter.getBoolean("running"))
        } finally { device.wakeUp() }
    }

    companion object { private const val AUTHORITY = "black.mouse.home.test.flash.files" }
}
