package black.mouse.home.update

import black.mouse.home.flash.Wire
import okhttp3.Authenticator
import okhttp3.Call
import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Dedicated unauthenticated client. Browser/Mouse ID cookies and credentials never enter this client. */
internal class UpdateHttp(private val trust: UpdateTrust) {
    private val request = AtomicReference<Call?>()
    private val deadline = System.nanoTime() + TimeUnit.MINUTES.toNanos(15)
    private val client = OkHttpClient.Builder()
        .cookieJar(CookieJar.NO_COOKIES).authenticator(Authenticator.NONE).proxyAuthenticator(Authenticator.NONE)
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).cache(null)
        .connectTimeout(30, TimeUnit.SECONDS).readTimeout(3, TimeUnit.MINUTES)
        .callTimeout(15, TimeUnit.MINUTES).build()
    @Volatile private var cancelled = false

    fun cancel() { cancelled = true; request.getAndSet(null)?.cancel() }
    private fun open(address: String, candidate: UpdateCandidate?, alive: () -> Unit): Response {
        var current = address
        for (hop in 0..4) {
            alive(); updateRequire(!cancelled, "cancelled")
            if (candidate == null) UpdatePolicy.feed(current, trust)
            else if (hop == 0) UpdatePolicy.initialAsset(current, candidate.versionName, trust)
            else UpdatePolicy.redirect(current, candidate, trust)
            val call = client.newCall(Request.Builder().url(current).get()
                .header("Accept", if (candidate == null) "application/json" else "application/vnd.android.package-archive")
                .header("Accept-Encoding", "identity").header("Cache-Control", "no-cache")
                .header("User-Agent", "Mouse-Home-Updater/1").build())
            call.timeout().deadlineNanoTime(deadline)
            request.set(call)
            if (cancelled) { call.cancel(); throw UpdateFailure("cancelled") }
            val response = call.execute()
            if (response.code in setOf(301, 302, 303, 307, 308)) {
                val target = response.header("Location")
                response.close()
                updateRequire(candidate != null && hop < 4 && target != null, "host_not_allowed")
                val next = try { java.net.URI(current).resolve(target).toString() } catch (_: Exception) { throw UpdateFailure("host_not_allowed") }
                UpdatePolicy.redirect(next, requireNotNull(candidate), trust)
                current = next
                continue
            }
            if (response.code != 200) { response.close(); throw UpdateFailure("http_status") }
            if (response.header("Content-Encoding")?.lowercase() !in setOf(null, "identity")) {
                response.close(); throw UpdateFailure("size_mismatch")
            }
            return response
        }
        throw UpdateFailure("host_not_allowed")
    }
    fun feed(alive: () -> Unit): String = open(trust.feedUrl, null, alive).use { response ->
        val body = response.body ?: throw UpdateFailure("feed_invalid")
        updateRequire(body.contentLength() <= UpdatePolicy.MAX_FEED, "feed_invalid")
        body.byteStream().use { input ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                alive(); updateRequire(!cancelled, "cancelled")
                val count = input.read(buffer)
                if (count < 0) break
                updateRequire(output.size() + count <= UpdatePolicy.MAX_FEED, "feed_invalid")
                output.write(buffer, 0, count)
            }
            Wire.utf8(output.toByteArray())
        }
    }
    fun download(candidate: UpdateCandidate, target: File, alive: () -> Unit, progress: (Long) -> Unit) {
        open(candidate.url, candidate, alive).use { response ->
            val body = response.body ?: throw UpdateFailure("size_mismatch")
            updateRequire(body.contentLength() < 0 || body.contentLength() == candidate.size, "size_mismatch")
            val digest = MessageDigest.getInstance("SHA-256")
            var total = 0L
            target.outputStream().use { output ->
                body.byteStream().use { input ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        alive(); updateRequire(!cancelled, "cancelled")
                        val count = input.read(buffer)
                        if (count < 0) break
                        updateRequire(total + count <= candidate.size && total + count <= UpdatePolicy.MAX_APK, "size_mismatch")
                        output.write(buffer, 0, count); digest.update(buffer, 0, count); total += count
                        progress(total)
                    }
                }
                alive(); updateRequire(total == candidate.size, "size_mismatch")
                updateRequire(digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) } == candidate.sha256, "hash_mismatch")
                output.fd.sync()
            }
        }
    }
}
