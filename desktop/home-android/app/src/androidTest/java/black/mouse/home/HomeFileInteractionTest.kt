package black.mouse.home

import android.app.Activity
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.SystemClock
import android.provider.DocumentsContract
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/** Real Gecko file-input and authenticated download streams through a real DocumentsProvider.
 * Only the external picker selection is supplied by an instrumentation ActivityResult. */
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class HomeFileInteractionTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val target = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val providerRoot get() = File(target.filesDir, "flash-saf-fixture/web-fixture").apply { mkdirs() }
    private val evidence get() = File(target.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val monitors = mutableListOf<Instrumentation.ActivityMonitor>()
    private var selectionRequests = 0
    private lateinit var fixture: WebFileFixture

    @get:Rule val failureEvidence = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            runCatching {
                val details = JSONObject().put("test", description.methodName).put("failure", error.toString())
                    .put("safPickerRequests", selectionRequests)
                if (::fixture.isInitialized) details.put("uploadRequests", fixture.uploadCount.get())
                    .put("downloadRequests", fixture.downloadCount.get()).put("authenticatedDownloads", fixture.authenticatedDownloads.get())
                capture("web-failure-${description.methodName}", details)
            }
        }
    }

    @Before fun openFixture() { fixture = WebFileFixture() }
    @After fun closeFixture() {
        monitors.forEach { selectionRequests += it.hits; instrumentation.removeMonitor(it) }; monitors.clear()
        if (::fixture.isInitialized) fixture.close()
    }
    private fun openPage(path: String, title: String) {
        target.startActivity(Intent(target, MainActivity::class.java).setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse(fixture.url(path))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        assertTrue("Native address control must appear", device.wait(Until.hasObject(By.res("home_address")), 30000))
        assertTrue("Actual Gecko fixture must render", device.wait(Until.hasObject(By.textContains(title)), 30000))
    }
    private fun clickText(text: String) {
        val item = device.wait(Until.findObject(By.text(text)), 15000) ?: error("Native page control missing: $text")
        item.click()
    }
    private fun clickTag(tag: String) {
        val item = device.wait(Until.findObject(By.res(tag)), 15000) ?: error("Native Home control missing: $tag")
        item.click()
    }
    private fun resumedActivity(): MainActivity? = ActivityLifecycleMonitorRegistry.getInstance()
        .getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().singleOrNull()
    private fun closeWindow(id: String) {
        clickTag("home_windows")
        val tag = "close_window_$id"
        for (attempt in 0 until 12) {
            if (device.hasObject(By.res(tag))) break
            val list = device.findObjects(By.scrollable(true)).maxByOrNull { it.visibleBounds.height() }
                ?: error("Visible window list must be scrollable to the owning window")
            list.scroll(Direction.DOWN, 0.8f)
            device.waitForIdle(1000)
        }
        clickTag(tag)
        device.pressBack()
    }
    private fun selectedDocument(action: String, file: File, write: Boolean): Instrumentation.ActivityMonitor {
        val uri = DocumentsContract.buildDocumentUri(AUTHORITY, "web-fixture/${file.name}")
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or if (write) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0
        target.grantUriPermission(target.packageName, uri, flags)
        val result = Intent().setData(uri).addFlags(flags)
        val filter = IntentFilter(action).apply { addCategory(Intent.CATEGORY_OPENABLE); addDataType("*/*") }
        return instrumentation.addMonitor(filter, Instrumentation.ActivityResult(Activity.RESULT_OK, result), true).also { monitors.add(it) }
    }
    private fun removeSelection(monitor: Instrumentation.ActivityMonitor) {
        selectionRequests += monitor.hits
        instrumentation.removeMonitor(monitor); monitors.remove(monitor)
        assertEquals("One explicit native SAF picker request", 1, monitor.hits)
    }
    private fun eventually(label: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 30000
        while (!condition() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue(label, condition())
    }
    private fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun capture(name: String, report: JSONObject) {
        File(evidence, "$name.json").writeText(report.toString(2))
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }

    @Test fun test01WebFileInputUploadsTheSelectedSAFBytes() {
        val source = File(providerRoot, "mouse-home-файл-654.bin")
        val expected = ByteArray(1024 * 1024 + 37) { ((it * 19 + 23) % 251).toByte() }
        source.writeBytes(expected)
        openPage("/upload-page", "Mouse file upload fixture")
        val uploadRoot = File(target.cacheDir, "web-uploads")
        val priorCopies = uploadRoot.walkTopDown().filter { it.isFile }.map { it.canonicalPath }.toSet()
        var owningWindow = ""
        instrumentation.runOnMainSync { owningWindow = requireNotNull(resumedActivity()).home.activeWindowId }
        val selection = selectedDocument(Intent.ACTION_OPEN_DOCUMENT, source, false)
        clickText("Choose fixture file")
        assertTrue("Gecko receives the selected document's filename", device.wait(Until.hasObject(By.textContains("Selected ${source.name}")), 20000))
        removeSelection(selection)
        val staged = requireNotNull(uploadRoot.walkTopDown().filter {
            it.isFile && it.name == source.name && it.canonicalPath !in priorCopies
        }.singleOrNull()) { "One private copy must back the selected SAF document" }
        // A File input remains usable when the owner submits later, after the picker closes.
        SystemClock.sleep(1200)
        assertTrue("Selected files must outlive their picker prompt", staged.isFile)
        assertArrayEquals(expected, staged.readBytes())
        clickText("Send selected file")
        eventually("The server must receive the actual uploaded file") { fixture.uploaded.get() != null && fixture.uploadCount.get() == 1 }
        assertArrayEquals(expected, fixture.uploaded.get())
        assertEquals(source.name, fixture.uploadedName.get())
        assertEquals(1, fixture.uploadCount.get())
        assertTrue("The web page observes a successful upload", device.wait(Until.hasObject(By.textContains("Upload finished")), 20000))
        capture("web-file-input-saf-upload", JSONObject().put("bytes", expected.size).put("sha256", hash(expected))
            .put("serverSha256", hash(requireNotNull(fixture.uploaded.get()))).put("requests", fixture.uploadCount.get())
            .put("selection", "explicit SAF document via instrumentation activity result"))
        closeWindow(owningWindow)
        eventually("Closing the owning window must delete its upload copy") { !staged.exists() }
        assertTrue("The original selected document must remain on the device", source.isFile)
        assertArrayEquals(expected, source.readBytes())
    }

    @Test fun test02CookieAuthenticatedDownloadUsesTheOriginalResponse() {
        val destination = File(providerRoot, "mouse-home-web-download-654.bin").apply { writeBytes(ByteArray(0)) }
        openPage("/download-page", "Mouse file download fixture")
        val selection = selectedDocument(Intent.ACTION_CREATE_DOCUMENT, destination, true)
        clickText("Download fixture file")
        eventually("Authenticated response bytes must reach the selected SAF destination") { destination.length() == fixture.downloadBytes.size.toLong() }
        removeSelection(selection)
        assertArrayEquals(fixture.downloadBytes, destination.readBytes())
        assertEquals("Download must keep Gecko's authenticated response, without a second URL fetch", 1, fixture.downloadCount.get())
        assertEquals("HTTP-only website cookie must authorize the original request", 1, fixture.authenticatedDownloads.get())
        clickTag("home_menu"); clickTag("home_downloads")
        assertTrue("Native download history identifies the saved file", device.wait(Until.hasObject(By.textContains(destination.name)), 10000))
        assertTrue("Only finished stream is presented as saved", device.wait(Until.hasObject(By.textContains("Saved on device")), 10000) ||
            device.wait(Until.hasObject(By.textContains("Сохранено на устройстве")), 10000))
        capture("web-cookie-download-saf", JSONObject().put("bytes", destination.length()).put("sha256", hash(destination.readBytes()))
            .put("expectedSha256", hash(fixture.downloadBytes)).put("requests", fixture.downloadCount.get()).put("authenticatedRequests", fixture.authenticatedDownloads.get())
            .put("selection", "explicit SAF destination via instrumentation activity result"))
        device.pressBack()
    }

    companion object { private const val AUTHORITY = "black.mouse.home.test.flash.files" }

    private class WebFileFixture : AutoCloseable {
        private val server = ServerSocket(0)
        private val pool = Executors.newCachedThreadPool()
        private val cookie = UUID.randomUUID().toString()
        val uploaded = AtomicReference<ByteArray?>()
        val uploadedName = AtomicReference<String?>()
        val uploadCount = AtomicInteger()
        val downloadCount = AtomicInteger()
        val authenticatedDownloads = AtomicInteger()
        val downloadBytes = ByteArray(1024 * 1024 + 91) { ((it * 31 + 7) % 251).toByte() }
        init { pool.execute { while (!server.isClosed) try { val peer = server.accept(); pool.execute { runCatching { reply(peer) } } } catch (_: Exception) { break } } }
        fun url(path: String) = "http://127.0.0.1:${server.localPort}$path"
        override fun close() { server.close(); pool.shutdownNow() }
        private fun line(input: BufferedInputStream): String? {
            val bytes = ByteArrayOutputStream()
            while (bytes.size() < 16384) { val c = input.read(); if (c < 0) return if (bytes.size() == 0) null else bytes.toString("US-ASCII"); if (c == 10) return bytes.toString("US-ASCII").trimEnd('\r'); bytes.write(c) }
            error("Fixture header too large")
        }
        private fun body(input: BufferedInputStream, headers: Map<String, String>): ByteArray {
            val length = headers["content-length"]?.toIntOrNull()
            if (length != null) {
                require(length in 0..4 * 1024 * 1024)
                val bytes = ByteArray(length); var offset = 0
                while (offset < length) { val read = input.read(bytes, offset, length - offset); check(read > 0); offset += read }
                return bytes
            }
            check(headers["transfer-encoding"]?.equals("chunked", true) == true)
            val bytes = ByteArrayOutputStream()
            while (true) {
                val count = requireNotNull(line(input)).substringBefore(';').toInt(16)
                if (count == 0) break
                require(count > 0 && bytes.size() + count <= 4 * 1024 * 1024)
                repeat(count) { val b = input.read(); check(b >= 0); bytes.write(b) }
                check(line(input).orEmpty().isEmpty())
            }
            return bytes.toByteArray()
        }
        private fun reply(peer: Socket) = peer.use { socket ->
            socket.soTimeout = 15000
            val input = BufferedInputStream(socket.getInputStream())
            val request = line(input)?.split(' ') ?: return@use
            val path = request.getOrNull(1)?.substringBefore('?') ?: return@use
            val headers = mutableMapOf<String, String>()
            while (true) { val row = line(input) ?: break; if (row.isEmpty()) break; headers[row.substringBefore(':').lowercase()] = row.substringAfter(':').trim() }
            if (headers["expect"]?.equals("100-continue", true) == true) { socket.getOutputStream().write("HTTP/1.1 100 Continue\r\n\r\n".toByteArray(Charsets.US_ASCII)); socket.getOutputStream().flush() }
            var status = "200 OK"; var mime = "text/html; charset=utf-8"; var extra = ""
            val bytes = when (path) {
                "/upload-page" -> page("Mouse file upload fixture", """
                    <input id="file" type="file" accept="application/octet-stream" hidden>
                    <button onclick="document.getElementById('file').click()">Choose fixture file</button>
                    <p id="selected" role="status" aria-live="polite">No file selected</p>
                    <button onclick="upload()">Send selected file</button><p id="result" role="status" aria-live="polite">Waiting for upload</p>
                    <script>
                    const file=document.getElementById('file');
                    file.addEventListener('change',()=>document.getElementById('selected').textContent='Selected '+file.files[0].name);
                    async function upload(){const f=file.files[0];const response=await fetch('/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Fixture-Name':encodeURIComponent(f.name)},body:await f.arrayBuffer()});document.getElementById('result').textContent=response.ok?'Upload finished':'Upload rejected';}
                    </script>
                """.trimIndent()).toByteArray(Charsets.UTF_8)
                "/upload" -> { check(request[0] == "POST"); uploaded.set(body(input, headers)); uploadedName.set(URLDecoder.decode(headers["x-fixture-name"].orEmpty(), "UTF-8")); uploadCount.incrementAndGet(); "ok".toByteArray() }
                "/download-page" -> {
                    extra = "Set-Cookie: mouse_file_auth=$cookie; HttpOnly; SameSite=Lax; Path=/\r\n"
                    page("Mouse file download fixture", "<a href='/protected-download' download='mouse-home-web-download-654.bin'>Download fixture file</a>").toByteArray(Charsets.UTF_8)
                }
                "/protected-download" -> {
                    downloadCount.incrementAndGet()
                    if (headers["cookie"].orEmpty().split(';').any { it.trim() == "mouse_file_auth=$cookie" }) {
                        authenticatedDownloads.incrementAndGet(); mime = "application/octet-stream"
                        extra = "Content-Disposition: attachment; filename=\"mouse-home-web-download-654.bin\"\r\n"; downloadBytes
                    } else { status = "403 Forbidden"; "Missing website cookie".toByteArray() }
                }
                else -> "ok".toByteArray()
            }
            socket.getOutputStream().use { output ->
                output.write("HTTP/1.1 $status\r\nContent-Type: $mime\r\nContent-Length: ${bytes.size}\r\n${extra}Cache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII))
                output.write(bytes); output.flush()
            }
        }
        private fun page(title: String, body: String) = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'><title>$title</title></head><body style='font:18px sans-serif;padding:18px'><h1>$title</h1>$body</body></html>"
    }
}
