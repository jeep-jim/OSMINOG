package black.mouse.home.search

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import okhttp3.Authenticator
import okhttp3.CookieJar
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class SearchSuggestionsTest {
    private class HeldCall(val url: String) : SearchSuggestionCall {
        val reply = CompletableDeferred<String?>()
        var cancelled = false
        override suspend fun execute(): String? = withContext(NonCancellable) { reply.await() }
        override fun cancel() { cancelled = true }
        fun finish(query: String, suggestion: String) {
            reply.complete(JSONArray().put(query).put(JSONArray().put(suggestion)).toString())
        }
    }
    private class HeldTransport : SearchSuggestionTransport {
        val calls = ArrayList<HeldCall>()
        override fun newCall(url: String) = HeldCall(url).also(calls::add)
    }
    private val context = SearchSuggestionContext("google", privateMode = false, available = true,
        ownerToken = "owned-profile\u0000private-history-is-local-only")

    @Test fun privateUnavailableUnownedAndSensitiveInputNeverReachTheTransport() {
        val transport = HeldTransport()
        SearchSuggestions.withTransportForTest(transport) {
            runBlocking {
                for (blocked in listOf(context.copy(privateMode = true), context.copy(available = false), context.copy(ownerToken = ""))) {
                    val service = SearchSuggestions { blocked }
                    assertTrue(service.request("mouse browser", "google", "en").isEmpty()); service.close()
                }
                val service = SearchSuggestions { context }
                for (query in listOf("", "x", "https://private.example/", "name@example.com", "api_key=secret"))
                    assertTrue(service.request(query, "google", "en").isEmpty())
                assertTrue(service.request("mouse browser", "yahoo", "en").isEmpty())
                service.close()
                assertTrue(service.request("mouse browser", "google", "en").isEmpty())
                assertTrue(transport.calls.isEmpty())
            }
        }
    }

    @Test fun newerTypingCancelsItsPredecessorAndLateDataCannotReplaceIt() {
        val transport = HeldTransport()
        SearchSuggestions.withTransportForTest(transport) {
            runBlocking {
                val service = SearchSuggestions { context }
                val first = async(start = CoroutineStart.UNDISPATCHED) { service.request("mouse browser", "google", "en") }
                val second = async(start = CoroutineStart.UNDISPATCHED) { service.request("mouse tabs", "google", "en") }
                assertEquals(2, transport.calls.size)
                assertTrue(transport.calls[0].cancelled)
                assertFalse(transport.calls[1].cancelled)
                assertFalse(transport.calls[1].url.contains("private-history"))
                transport.calls[1].finish("mouse tabs", "mouse tabs tips")
                assertEquals(listOf("mouse tabs tips"), second.await())
                transport.calls[0].finish("mouse browser", "late old suggestion")
                assertTrue(first.await().isEmpty())
            }
        }
    }

    @Test fun providerOwnerPrivacyAndAvailabilityChangesRejectAnOtherwiseValidReply() {
        val changed = listOf(context.copy(engine = "bing"), context.copy(ownerToken = "different-window"),
            context.copy(privateMode = true), context.copy(available = false))
        for (after in changed) {
            val transport = HeldTransport()
            SearchSuggestions.withTransportForTest(transport) {
                runBlocking {
                    var current = context
                    val service = SearchSuggestions { current }
                    val result = async(start = CoroutineStart.UNDISPATCHED) { service.request("mouse browser", "google", "en") }
                    current = after
                    transport.calls.single().finish("mouse browser", "late provider result")
                    assertTrue(result.await().isEmpty())
                }
            }
        }
    }

    @Test fun explicitCancelAndDisposeRejectLateTransportData() {
        for (dispose in listOf(false, true)) {
            val transport = HeldTransport()
            SearchSuggestions.withTransportForTest(transport) {
                runBlocking {
                    val service = SearchSuggestions { context }
                    val result = async(start = CoroutineStart.UNDISPATCHED) { service.request("mouse browser", "google", "en") }
                    if (dispose) service.close() else service.cancel()
                    assertTrue(transport.calls.single().cancelled)
                    transport.calls.single().finish("mouse browser", "late cancelled result")
                    assertTrue(result.await().isEmpty())
                }
            }
        }
    }

    @Test fun cancellationOfTheCallerCancelsTheActualCall() {
        val transport = HeldTransport()
        SearchSuggestions.withTransportForTest(transport) {
            runBlocking {
                val service = SearchSuggestions { context }
                val result = async(start = CoroutineStart.UNDISPATCHED) { service.request("mouse browser", "google", "en") }
                result.cancel()
                transport.calls.single().finish("mouse browser", "late cancelled result")
                result.join()
                assertTrue(result.isCancelled)
                assertTrue(transport.calls.single().cancelled)
            }
        }
    }

    @Test fun errorsHaveNoFallbackAndScopedFixtureDisposalAlwaysClosesServices() {
        var requests = 0
        val failing = SearchSuggestionTransport { _ ->
            requests++
            object : SearchSuggestionCall {
                override suspend fun execute(): String? = throw IOException("private failure detail")
                override fun cancel() = Unit
            }
        }
        lateinit var service: SearchSuggestions
        try {
            SearchSuggestions.withTransportForTest(failing) {
                service = SearchSuggestions { context }
                runBlocking { assertTrue(service.request("mouse browser", "google", "en").isEmpty()) }
                error("Owned fixture stopped")
            }
        } catch (_: IllegalStateException) { }
        runBlocking { assertTrue(service.request("mouse browser", "google", "en").isEmpty()) }
        assertEquals(1, requests)
        SearchSuggestions.withTransportForTest(HeldTransport()) { SearchSuggestions { context }.close() }
    }

    @Test fun unsupportedYahooJapanNeverFallsBackToGlobalYahooOrAnotherProvider() {
        val transport = HeldTransport()
        SearchSuggestions.withTransportForTest(transport) {
            runBlocking {
                val service = SearchSuggestions { context.copy(engine = "yahoo-jp") }
                assertTrue(service.request("日本 検索", "yahoo-jp", "en").isEmpty())
                assertTrue(transport.calls.isEmpty())
            }
        }
    }

    @Test fun realHttpClientDisablesCookiesAuthenticationCacheRedirectsAndRetries() {
        val client = DirectSuggestionTransport.client
        assertSame(CookieJar.NO_COOKIES, client.cookieJar)
        assertSame(Authenticator.NONE, client.authenticator)
        assertSame(Authenticator.NONE, client.proxyAuthenticator)
        assertNull(client.cache)
        assertFalse(client.followRedirects); assertFalse(client.followSslRedirects)
        assertFalse(client.retryOnConnectionFailure)
        assertEquals(3000, client.callTimeoutMillis)
        assertEquals(3000, client.connectTimeoutMillis)
        assertEquals(3000, client.readTimeoutMillis)
        assertTrue(client.interceptors.isEmpty() && client.networkInterceptors.isEmpty())
        val request = DirectSuggestionTransport.request(requireNotNull(SearchSuggestionPolicy.requestUrl("google", "mouse browser", "en")))
        assertEquals("GET", request.method)
        assertEquals(setOf("Accept", "Accept-Encoding", "Cache-Control"), request.headers.names())
        assertEquals("identity", request.header("Accept-Encoding"))
        assertEquals("no-store", request.header("Cache-Control"))
        assertNull(request.body)
    }
}
