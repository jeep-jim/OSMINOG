package black.mouse.home.flash

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.SystemClock
import android.provider.DocumentsContract
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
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
    private val monitors = mutableListOf<Instrumentation.ActivityMonitor>()
    private val source get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "source")
    private val destination get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "receive")
    private fun required(name: String) = args.getString(name)?.takeIf { it.isNotEmpty() } ?: error("Missing native Flash fixture argument: $name")

    @Before fun prepareFixture() {
        required("flashControl"); required("flashToken"); required("flashBroker"); required("flashStun")
        root.deleteRecursively(); File(root, "source/empty").mkdirs(); File(root, "receive").mkdirs()
        val bytes = ByteArray(3 * 1048576 + 91) { ((it * 17 + 11) % 251).toByte() }
        File(root, "source/android.bin").writeBytes(bytes)
        File(root, "source/empty.dat").writeBytes(ByteArray(0))
        File(root, "source/notes.txt").writeText("Mouse Home → desktop\nПроверка Android.\n")
        desktop("open")
        val intent = Intent(target, FlashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("testBroker", required("flashBroker")).putExtra("testStun", required("flashStun")).putExtra("theme", "dark")
        activity = instrumentation.startActivitySync(intent) as FlashActivity
        // Binding the service is asynchronous; wait for its real view to be
        // attached instead of assuming onCreate owns a WebView immediately.
        val attachDeadline = SystemClock.elapsedRealtime() + 15000
        while (!::view.isInitialized && SystemClock.elapsedRealtime() < attachDeadline) {
            instrumentation.runOnMainSync { activity.window.decorView.findViewWithTag<WebView>("mouse_flash_native")?.let { view = it } }
            if (!::view.isInitialized) SystemClock.sleep(50)
        }
        check(::view.isInitialized) { "Service-owned Flash WebView did not attach" }
        waitFor("Android packaged Flash initializes") { evaluate("({ready:!!document.getElementById('local-device')?.textContent})").optBoolean("ready") }
        val observation = testContext.assets.open("home54-flash-observe.js").bufferedReader().use { it.readText() }
        evaluate("(()=>{$observation;return {ok:true};})()")
        waitFor("Android Flash source chooser becomes available") { state().getBoolean("ready") }
    }

    @After fun closeFixture() {
        monitors.forEach(instrumentation::removeMonitor); monitors.clear()
        if (::activity.isInitialized) instrumentation.runOnMainSync { activity.finish(); FlashService.stopForPrivacy(target) }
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
    private fun click(id: String) = evaluate("(()=>{document.getElementById(${JSONObject.quote(id)}).click();return {ok:true};})()")
    private fun confirm() = evaluate("(()=>{const field=document.getElementById('confirm-code');field.checked=true;field.dispatchEvent(new Event('change',{bubbles:true}));return {ok:true};})()")
    private fun waitFor(label: String, timeout: Long = 65000, condition: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < until) { if (condition()) return; SystemClock.sleep(100) }
        val local = if (::view.isInitialized) runCatching { state().toString() }.getOrDefault("unavailable") else "unavailable"
        error("$label timed out. Android: $local; desktop: ${runCatching { desktop("state").toString() }.getOrDefault("unavailable")}")
    }
    private fun picker(uri: Uri): Instrumentation.ActivityMonitor {
        target.grantUriPermission(target.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        val result = Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
        return instrumentation.addMonitor(IntentFilter(Intent.ACTION_OPEN_DOCUMENT_TREE), Instrumentation.ActivityResult(Activity.RESULT_OK, result), true).also { monitors.add(it) }
    }
    private fun drop(monitor: Instrumentation.ActivityMonitor) { instrumentation.removeMonitor(monitor); monitors.remove(monitor); assertEquals("Exactly one explicit SAF selection", 1, monitor.hits) }
    private fun join(invitation: String) {
        click("receive-mode")
        evaluate("(()=>{const field=document.getElementById('join-text');field.value=${JSONObject.quote(invitation)};field.dispatchEvent(new Event('input',{bubbles:true}));return {ok:true};})()")
        click("join")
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
        desktop("create"); waitFor("Desktop creates encrypted invitation") { desktop("state").getString("invite").isNotBlank() }
        join(desktop("state").getString("invite")); authenticated()
        waitFor("Desktop host approval enabled") { desktop("state").getBoolean("hostReady") }; desktop("approve-host")
        waitFor("Android receives manifest without payload") { state().getBoolean("receiverReady") }
        assertEquals(0L, desktop("state").getLong("sent")); assertEquals(0L, state().getLong("received"))
    }
    private fun digest(file: File): String {
        val hash = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { stream -> val bytes = ByteArray(65536); while (true) { val read = stream.read(bytes); if (read < 0) break; hash.update(bytes, 0, read) } }
        return hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    private fun capture(name: String, value: JSONObject) {
        File(evidence, "$name.json").writeText(value.toString(2))
        assertTrue(UiDevice.getInstance(instrumentation).takeScreenshot(File(evidence, "$name.png")))
        desktop("capture", JSONObject().put("name", name))
    }

    @Test fun desktopToAndroidVerifiesRealSAFBytesAndEmptyDirectory() {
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
        capture("flash-desktop-to-android", JSONObject().put("android", phone).put("desktop", desktop("state")).put("verifiedFiles", files))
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

    companion object { private const val AUTHORITY = "black.mouse.home.test.flash.files" }
}
