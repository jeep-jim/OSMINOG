package black.mouse.home.search

import black.mouse.home.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Authenticator
import okhttp3.Call
import okhttp3.Callback
import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

internal interface SearchSuggestionCall {
    suspend fun execute(): String?
    fun cancel()
}

internal fun interface SearchSuggestionTransport {
    fun newCall(url: String): SearchSuggestionCall
}

/** One editor owns one pending request. Stale contexts cannot publish a result. */
internal class SearchSuggestions(private val currentContext: () -> SearchSuggestionContext) : AutoCloseable {
    private val lock = Any()
    private var closed = false
    private var pending: Pending? = null
    private val transport = synchronized(fixtureLock) {
        if (BuildConfig.DEBUG && fixture != null) {
            val scope = requireNotNull(fixture)
            scope.services.removeAll { it.isClosed() }
            check(scope.services.size < 16)
            scope.services.add(this)
            scope.transport
        } else DirectSuggestionTransport
    }
    private class Pending(val call: SearchSuggestionCall) {
        val cancelled = AtomicBoolean(false)
        fun cancel() { cancelled.set(true); call.cancel() }
    }

    suspend fun request(query: String, engine: String, locale: String): List<String> {
        cancel()
        if (synchronized(lock) { closed }) return emptyList()
        val before = currentContext()
        if (before.privateMode || !before.available || before.engine != engine || before.ownerToken.isEmpty()) return emptyList()
        val url = SearchSuggestionPolicy.requestUrl(engine, query, locale) ?: return emptyList()
        val request = try { Pending(transport.newCall(url)) } catch (_: Exception) { return emptyList() }
        val previous = synchronized(lock) {
            if (closed) { request.cancel(); return emptyList() }
            pending.also { pending = request }
        }
        previous?.cancel()
        try {
            if (!owns(request) || currentContext() != before) return emptyList()
            val raw = request.call.execute() ?: return emptyList()
            if (!owns(request) || currentContext() != before) return emptyList()
            return SearchSuggestionPolicy.parse(engine, raw, query)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return emptyList()
        } finally {
            synchronized(lock) { if (pending === request) pending = null }
            request.cancel()
        }
    }

    private fun owns(request: Pending) = synchronized(lock) { !closed && pending === request && !request.cancelled.get() }
    private fun isClosed() = synchronized(lock) { closed }

    fun cancel() {
        val previous = synchronized(lock) { pending.also { pending = null } }
        previous?.cancel()
    }

    override fun close() {
        val previous = synchronized(lock) { closed = true; pending.also { pending = null } }
        previous?.cancel()
    }

    companion object {
        private val fixtureLock = Any()
        private class Fixture(val transport: SearchSuggestionTransport, val services: MutableList<SearchSuggestions> = ArrayList())
        private var fixture: Fixture? = null

        /** Install before creating the owned Activity/editor. Release builds
         * cannot install a transport. No IPC or URL enables this fixture. */
        fun <T> withTransportForTest(transport: SearchSuggestionTransport, block: () -> T): T {
            check(BuildConfig.DEBUG) { "Suggestion transport fixtures require a debug build" }
            val scope = Fixture(transport)
            synchronized(fixtureLock) { check(fixture == null); fixture = scope }
            return try { block() } finally {
                val services = synchronized(fixtureLock) {
                    check(fixture === scope); fixture = null; scope.services.toList()
                }
                services.forEach(SearchSuggestions::close)
            }
        }
    }
}

/** A separate client has no account/browser interceptors, credentials or cache. */
internal object DirectSuggestionTransport : SearchSuggestionTransport {
    internal val client = OkHttpClient.Builder()
        .cookieJar(CookieJar.NO_COOKIES)
        .authenticator(Authenticator.NONE).proxyAuthenticator(Authenticator.NONE)
        .cache(null).followRedirects(false).followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .connectTimeout(SearchSuggestionPolicy.TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
        .readTimeout(SearchSuggestionPolicy.TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
        .callTimeout(SearchSuggestionPolicy.TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
        .build()

    internal fun request(url: String): Request = Request.Builder().url(url).get()
        .header("Accept", "application/json, application/x-suggestions+json")
        .header("Accept-Encoding", "identity").header("Cache-Control", "no-store").build()

    override fun newCall(url: String): SearchSuggestionCall {
        val call = client.newCall(request(url))
        return object : SearchSuggestionCall {
            override fun cancel() { call.cancel() }
            override suspend fun execute(): String? = suspendCancellableCoroutine { continuation ->
                val delivered = AtomicBoolean(false)
                fun finish(value: String?) {
                    if (delivered.compareAndSet(false, true) && continuation.isActive) continuation.resume(value)
                }
                continuation.invokeOnCancellation { call.cancel() }
                call.enqueue(object : Callback {
                    override fun onFailure(call: Call, error: IOException) { finish(null) }
                    override fun onResponse(call: Call, response: Response) {
                        val value = try { response.use {
                            val body = it.body
                            if (it.code != 200 || body == null || body.contentLength() > SearchSuggestionPolicy.MAX_BYTES ||
                                it.header("Content-Encoding").orEmpty().lowercase() !in setOf("", "identity")) null
                            else body.byteStream().use { stream ->
                                val output = ByteArrayOutputStream()
                                val buffer = ByteArray(4096)
                                while (true) {
                                    val read = stream.read(buffer)
                                    if (read == -1) break
                                    if (output.size() + read > SearchSuggestionPolicy.MAX_BYTES) throw IOException("Suggestion response limit")
                                    output.write(buffer, 0, read)
                                }
                                Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(output.toByteArray())).toString()
                            }
                        } } catch (_: Exception) { null }
                        finish(value)
                    }
                })
            }
        }
    }
}
