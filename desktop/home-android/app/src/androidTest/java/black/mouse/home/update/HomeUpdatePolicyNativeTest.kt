package black.mouse.home.update

import android.os.Build
import androidx.core.content.FileProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread

/** Real platform archive parsing and real loopback HTTP; no installer, account, or profile bypass. */
@RunWith(AndroidJUnit4::class)
class HomeUpdatePolicyNativeTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }

    @Test fun strictFeedRejectsDowngradeWrongSignerAndUnownedHosts() {
        val trust = UpdatePolicy.production
        val value = feed(trust, "6.0.56", 656, 4096, "a".repeat(64),
            "https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-home-android-v6.0.56/Mouse-Home-6.0.56-Android.apk")
        val valid = UpdatePolicy.parse(value.toString(), trust)
        val future = UpdatePolicy.parse(JSONObject(value.toString()).put("futureMetadata", JSONObject()
            .put("notesFormat", 2).put("url", "https://ignored.example/app.apk").put("signerSha256", "0".repeat(64))).toString(), trust)
        assertEquals("Unknown bounded metadata may not replace the authoritative URL", valid.url, future.url)
        assertEquals(valid.signerSha256, future.signerSha256)
        val previous = InstalledUpdateIdentity(UpdatePolicy.APPLICATION_ID, 655, "6.0.55", setOf(UpdatePolicy.SIGNER))
        UpdatePolicy.upgrade(valid, previous, Build.VERSION.SDK_INT)
        var rejected = 0
        fun refuse(code: String, body: () -> Unit) { expect(code, body); rejected++ }
        fun copy() = JSONObject(value.toString())
        refuse("wrong_package") { UpdatePolicy.parse(copy().put("applicationId", "black.mouse.other").toString(), trust) }
        refuse("wrong_signer") { UpdatePolicy.parse(copy().put("signerSha256", "b".repeat(64)).toString(), trust) }
        refuse("wrong_package") { UpdatePolicy.parse(copy().put("applicationId", "black.mouse.other")
            .put("futureMetadata", JSONObject().put("applicationId", UpdatePolicy.APPLICATION_ID)).toString(), trust) }
        refuse("wrong_signer") { UpdatePolicy.parse(copy().put("signerSha256", "b".repeat(64))
            .put("futureMetadata", JSONObject().put("signerSha256", UpdatePolicy.SIGNER)).toString(), trust) }
        refuse("host_not_allowed") { UpdatePolicy.parse(copy().put("url", "https://example.invalid/app.apk")
            .put("futureMetadata", JSONObject().put("url", valid.url)).toString(), trust) }
        refuse("feed_invalid") { UpdatePolicy.parse(copy().put("versionCode", "656").toString(), trust) }
        refuse("feed_invalid") { UpdatePolicy.parse(copy().put("minSdk", 25.5).toString(), trust) }
        refuse("feed_invalid") { UpdatePolicy.parse(value.toString().replace("\"schema\":1", "\"schema\":1,\"schema\":1"), trust) }
        refuse("too_large") { UpdatePolicy.parse(copy().put("size", UpdatePolicy.MAX_APK + 1).toString(), trust) }
        refuse("downgrade") { UpdatePolicy.upgrade(valid.copy(code = 655), previous, Build.VERSION.SDK_INT) }
        refuse("downgrade") { UpdatePolicy.upgrade(valid.copy(versionName = "6.0.54"), previous, Build.VERSION.SDK_INT) }
        refuse("sdk_unsupported") { UpdatePolicy.upgrade(valid.copy(minSdk = Build.VERSION.SDK_INT + 1), previous, Build.VERSION.SDK_INT) }
        for (url in listOf(
            "http://github.com/jeep-jim/OSMINOG-Releases/releases/download/x/app.apk",
            "https://github.com/jeep-jim/AvtoCena/releases/download/x/app.apk",
            "https://github.com./jeep-jim/OSMINOG-Releases/releases/download/x/app.apk",
            "https://github.com@other.example/app.apk",
            valid.url + "?other=1"
        )) refuse("host_not_allowed") { UpdatePolicy.parse(copy().put("url", url).toString(), trust) }
        UpdatePolicy.redirect("https://release-assets.githubusercontent.com/github-production-release-asset/123/fixture?token=public-fixture", valid, trust)
        for (url in listOf(
            "https://release-assets.githubusercontent.com.evil.example/github-production-release-asset/app.apk",
            "http://release-assets.githubusercontent.com/github-production-release-asset/app.apk",
            "https://name@release-assets.githubusercontent.com/github-production-release-asset/app.apk",
            "https://objects.githubusercontent.com./github-production-release-asset/app.apk"
        )) refuse("host_not_allowed") { UpdatePolicy.redirect(url, valid, trust) }
        refuse("host_not_allowed") { UpdatePolicy.feed("https://example.com/feed.json", trust) }
        refuse("host_not_allowed") { UpdatePolicy.debugOrigin("http://127.0.0.1.evil.example:8181/feed.json") }
        refuse("host_not_allowed") { UpdatePolicy.debugOrigin("http://127.0.0.1:8181/feed.json?asset=https://other.example") }
        File(evidence, "home-update-policy-feed.json").writeText(JSONObject().put("fixture", true)
            .put("productionSchemaAccepted", true).put("refusedInputs", rejected)
            .put("wrongSignerRefused", true).put("downgradeRefused", true).put("repositoryAndRedirectHostsBound", true).toString())
    }

    @Test fun realInstalledArchiveMustMatchBytesVersionPackageAndActualSigner() {
        val actual = UpdateVerifier.installed(context)
        assertEquals(1, actual.signers.size)
        val apk = File(context.applicationInfo.sourceDir)
        assertTrue(apk.isFile)
        val digest = UpdateVerifier.hash(apk)
        val version = actual.versionName.split('.').map(String::toInt)
        assertTrue("This fixture uses the real 655+ app and a hypothetical previous code only for archive rejection checks", version.size == 3 && version[2] > 0)
        val previous = actual.copy(code = actual.code - 1, versionName = "${version[0]}.${version[1]}.${version[2] - 1}")
        val trust = UpdateTrust(context.packageName, actual.signers.single(), "http://127.0.0.1:18081/feed.json", "http://127.0.0.1:18081")
        val candidate = UpdatePolicy.parse(feed(trust, actual.versionName, actual.code, apk.length(), digest,
            "http://127.0.0.1:18081/app.apk", context.applicationInfo.minSdkVersion, context.applicationInfo.targetSdkVersion).toString(), trust)
        UpdateVerifier.verify(context, apk, candidate, previous)
        expect("size_mismatch") { UpdateVerifier.verify(context, apk, candidate.copy(size = candidate.size - 1), previous) }
        expect("hash_mismatch") { UpdateVerifier.verify(context, apk, candidate.copy(sha256 = "0".repeat(64)), previous) }
        expect("version_mismatch") { UpdateVerifier.verify(context, apk, candidate.copy(code = candidate.code + 1), previous) }
        // Both the feed and hypothetical installed identity claim another key;
        // the real archive certificate must independently defeat that claim.
        val wrongKey = "f".repeat(64)
        expect("wrong_signer") { UpdateVerifier.verify(context, apk, candidate.copy(signerSha256 = wrongKey), previous.copy(signers = setOf(wrongKey))) }
        expect("downgrade") { UpdateVerifier.verify(context, apk, candidate, actual) }
        File(evidence, "home-update-policy-archive.json").writeText(JSONObject().put("fixture", true)
            .put("actualPackageArchive", true).put("actualInstalledPackage", actual.applicationId)
            .put("actualInstalledCode", actual.code).put("bytes", apk.length()).put("sha256", digest)
            .put("actualSignerSha256", actual.signers.single()).put("wrongDigestRefused", true)
            .put("archiveVersionMismatchRefused", true).put("archiveSignerMismatchRefused", true)
            .put("sameVersionInstallRefused", true).put("hypotheticalPreviousIdentity", true)
            .put("actualSystemUpdate", false).toString())
    }

    @Test fun streamingDownloadIsBoundedCancellableCookieFreeAndProviderIsConfined() {
        val payload = ByteArray(256 * 1024 + 13) { (it * 31 + 7).toByte() }
        val requests = ConcurrentLinkedQueue<String>()
        val slowStarted = CountDownLatch(1)
        val releaseSlow = CountDownLatch(1)
        Fixture { path, headers, peer ->
            requests.add(headers)
            when (path) {
                "/redirect.apk" -> peer.getOutputStream().apply {
                    write("HTTP/1.1 302 Found\r\nLocation: /good.apk\r\nSet-Cookie: updater_fixture=must_not_be_sent; Path=/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); flush()
                }
                "/foreign.apk" -> peer.getOutputStream().apply {
                    write("HTTP/1.1 302 Found\r\nLocation: https://example.invalid/app.apk\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()); flush()
                }
                "/slow.apk" -> peer.getOutputStream().apply {
                    write("HTTP/1.1 200 OK\r\nContent-Length: ${payload.size}\r\nConnection: close\r\n\r\n".toByteArray())
                    write(payload, 0, 4096); flush(); slowStarted.countDown(); releaseSlow.await(15, TimeUnit.SECONDS)
                    write(payload, 4096, payload.size - 4096); flush()
                }
                "/oversized.apk" -> peer.getOutputStream().apply {
                    write("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n".toByteArray())
                    write("${payload.size.toString(16)}\r\n".toByteArray()); write(payload); write("\r\n0\r\n\r\n".toByteArray()); flush()
                }
                else -> peer.getOutputStream().apply {
                    write("HTTP/1.1 200 OK\r\nContent-Length: ${payload.size}\r\nSet-Cookie: updater_fixture=ignored\r\nConnection: close\r\n\r\n".toByteArray())
                    write(payload); flush()
                }
            }
        }.use { server ->
            val actual = UpdateVerifier.installed(context)
            val trust = UpdateTrust(context.packageName, actual.signers.single(), "${server.origin}/feed.json", server.origin)
            val candidate = UpdatePolicy.parse(feed(trust, "6.0.99", 699, payload.size.toLong(), UpdateVerifier.hash(payload), "${server.origin}/redirect.apk").toString(), trust)
            val directory = File(context.cacheDir, "update-policy-${UUID.randomUUID()}").apply { mkdirs() }
            try {
                val target = File(directory, "download.part")
                val client = UpdateHttp(trust)
                var confirmed = 0L
                try { client.download(candidate, target, {}, { confirmed = it }) } finally { client.cancel() }
                assertArrayEquals(payload, target.readBytes()); assertEquals(candidate.size, confirmed)
                expect("size_mismatch") {
                    val next = UpdateHttp(trust)
                    try { next.download(candidate.copy(url = "${server.origin}/oversized.apk", size = 1024), target, {}, {}) } finally { next.cancel() }
                }
                assertTrue("Observed bytes must be bounded before any overflowing chunk reaches disk", target.length() <= 1024)
                expect("host_not_allowed") {
                    val next = UpdateHttp(trust)
                    try { next.download(candidate.copy(url = "${server.origin}/foreign.apk"), target, {}, {}) } finally { next.cancel() }
                }
                val slow = UpdateHttp(trust)
                val failure = AtomicReference<Throwable?>()
                val worker = thread(isDaemon = true, name = "update-cancel-test") {
                    try { slow.download(candidate.copy(url = "${server.origin}/slow.apk"), target, {}, {}); failure.set(AssertionError("Cancelled stream unexpectedly finished")) }
                    catch (error: Exception) { failure.set(error) }
                }
                assertTrue(slowStarted.await(10, TimeUnit.SECONDS))
                slow.cancel(); worker.join(5000)
                assertFalse("Cancel must unblock the actual socket read without waiting for the three-minute timeout", worker.isAlive)
                assertNotNull(failure.get()); assertFalse(failure.get() is AssertionError)
                assertTrue(requests.size >= 5)
                for (headers in requests) {
                    assertFalse("Neither initial nor redirected requests may carry cookies", headers.contains("\ncookie:", ignoreCase = true))
                    assertFalse("The updater may never send account authorization", headers.contains("\nauthorization:", ignoreCase = true))
                }

                val ordinary = File(context.filesDir, "update-scope-fixture-${UUID.randomUUID()}.txt").apply { writeText("private fixture") }
                val staging = File(context.filesDir, "updates/staging/scope-fixture.part").apply { parentFile?.mkdirs(); writeText("not verified") }
                val shared = File(context.filesDir, "updates/apk/scope-fixture.apk").apply { parentFile?.mkdirs(); writeBytes(payload) }
                try {
                    for (outside in listOf(ordinary, staging)) assertTrue(runCatching {
                        FileProvider.getUriForFile(context, "${context.packageName}.updates", outside)
                    }.isFailure)
                    val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", shared)
                    assertEquals("content", uri.scheme)
                    assertArrayEquals(payload, requireNotNull(context.contentResolver.openInputStream(uri)).use { it.readBytes() })
                } finally { ordinary.delete(); staging.delete(); shared.delete() }
                File(evidence, "home-update-policy-stream.json").writeText(JSONObject().put("fixture", true)
                    .put("realHttpRequests", requests.size).put("verifiedBytes", payload.size)
                    .put("sha256", UpdateVerifier.hash(payload)).put("oversizedObservedBytesRefused", true)
                    .put("foreignRedirectRefused", true).put("realSocketCancellation", true)
                    .put("cookiesAndAuthorizationAbsent", true).put("fileProviderConfined", true).toString())
            } finally { releaseSlow.countDown(); directory.deleteRecursively() }
        }
    }

    private fun expect(code: String, action: () -> Unit) {
        try { action(); fail("Expected rejection: $code") }
        catch (error: UpdateFailure) { assertEquals(code, error.code) }
    }
    private fun feed(trust: UpdateTrust, version: String, code: Long, size: Long, digest: String, url: String,
                     minSdk: Int = 26, targetSdk: Int = 35): JSONObject = JSONObject()
        .put("schema", 1).put("platform", "android").put("arch", "universal").put("applicationId", trust.applicationId)
        .put("version", version).put("versionCode", code).put("size", size).put("digest", "sha256:$digest")
        .put("signerSha256", trust.signerSha256).put("minSdk", minSdk).put("targetSdk", targetSdk).put("url", url).put("notes", "Native update fixture")

    private class Fixture(private val reply: (String, String, Socket) -> Unit) : AutoCloseable {
        private val server = ServerSocket(0)
        private val workers = Executors.newCachedThreadPool { task -> Thread(task, "update-http-fixture").apply { isDaemon = true } }
        val origin = "http://127.0.0.1:${server.localPort}"
        init { workers.execute {
            while (!server.isClosed) try {
                val socket = server.accept()
                workers.execute { runCatching { socket.use { peer ->
                    peer.soTimeout = 5000
                    val input = peer.getInputStream().bufferedReader(Charsets.US_ASCII)
                    val first = input.readLine() ?: return@use
                    val path = first.split(' ').getOrNull(1) ?: return@use
                    val headers = StringBuilder(first).append('\n')
                    while (headers.length < 16000) { val line = input.readLine() ?: break; if (line.isEmpty()) break; headers.append(line).append('\n') }
                    reply(path, headers.toString(), peer)
                } } }
            } catch (_: java.io.IOException) { break }
        } }
        override fun close() { server.close(); workers.shutdownNow() }
    }
}
