package black.mouse.home.search

import black.mouse.home.model.SearchEngines
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import java.net.URI
import java.net.URLDecoder

class SearchSuggestionPolicyTest {
    private val expected = mapOf(
        "google" to Triple("www.google.com", "/complete/search", "q"),
        "bing" to Triple("www.bing.com", "/osjson.aspx", "query"),
        "duckduckgo" to Triple("ac.duckduckgo.com", "/ac/", "q"),
        "yandex" to Triple("suggest.yandex.ru", "/suggest-ff.cgi", "part"),
        "baidu" to Triple("www.baidu.com", "/su", "wd"),
        "naver" to Triple("ac.search.naver.com", "/nx/ac", "q"),
        "seznam" to Triple("suggest.seznam.cz", "/fulltext_ff", "phrase"),
        "coccoc" to Triple("coccoc.com", "/composer/autocomplete", "q"),
        "ecosia" to Triple("ac.ecosia.org", "/autocomplete", "q"),
        "brave" to Triple("search.brave.com", "/api/suggest", "q"),
        "yahoo" to Triple("search.yahoo.com", "/sugg/os", "command")
    )

    @Test fun everySupportedAdapterUsesOnlyItsOwnFixedHttpsEndpoint() {
        assertEquals(SearchEngines.ids - "yahoo-jp", SearchSuggestionPolicy.supportedEngines)
        val query = "сыр 東京 한글 Việt Nam & C++"
        for ((engine, target) in expected) {
            val uri = URI(requireNotNull(SearchSuggestionPolicy.requestUrl(engine, query, "en")))
            assertEquals(engine, "https", uri.scheme)
            assertEquals(engine, target.first, uri.host)
            assertEquals(engine, target.second, uri.path)
            assertNull(uri.userInfo); assertNull(uri.fragment)
            val parameters = uri.rawQuery.split('&').associate { pair ->
                val parts = pair.split('=', limit = 2)
                parts[0] to URLDecoder.decode(parts[1], "UTF-8")
            }
            assertEquals(engine, query, parameters[target.third])
            assertFalse(parameters.keys.any { it in setOf("cookie", "history", "owner", "profile", "url", "appid", "token") })
        }
    }

    @Test fun yahooJapanAndUnknownProvidersNeverUseAnotherProvidersSuggestions() {
        assertTrue("The local Yahoo Japan search choice remains available", "yahoo-jp" in SearchEngines.ids)
        for (engine in listOf("yahoo-jp", "unknown", "https://evil.invalid", "constructor")) {
            assertNull(SearchSuggestionPolicy.requestUrl(engine, "日本 検索", "en"))
            assertTrue(SearchSuggestionPolicy.parse(engine, "[\"日本 検索\",[\"日本 検索 結果\"]]", "日本 検索").isEmpty())
        }
    }

    @Test fun plainInternationalQueriesAreEligibleButAddressesAndSecretsAreNot() {
        for (query in listOf("mouse browser", "погода завтра", "c++ tutorial", "café near me", "東京 検索", "한국 검색", "Việt Nam"))
            assertTrue(query, SearchSuggestionPolicy.eligibleQuery(query))
        val blocked = listOf("", "x", "a".repeat(161), "https://private.example/a?token=secret", "look https://example.com",
            "example.com", "example.com/path", "localhost", "127.0.0.1", "file:///private/file", "/private/file", "C:\\Users\\owner",
            "name@example.com", "user:password", "api_key=abcdef", "Authorization Bearer secret", "access token abc",
            "sk-test-privatekey", "ghp_abcdefghijklmnopqrstuvwx1234", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
            "abc123abc123abc123abc123abc123abc123", "first\nsecond", "ab\u202ecd", "mouse\uD800", "mouse\uDC00")
        for (query in blocked) {
            assertFalse(query, SearchSuggestionPolicy.eligibleQuery(query))
            for (engine in expected.keys) assertNull(engine, SearchSuggestionPolicy.requestUrl(engine, query, "en"))
        }
    }

    @Test fun eachProviderParserRequiresExactQueryEchoAndSafeBoundedUniqueStrings() {
        val rows = JSONArray().put("mouse browser").put("Mouse Browser").put("mouse tabs")
            .put("https://private.example/").put("<img src=x>").put(42).put(JSONArray().put("nested"))
        for (engine in expected.keys) {
            assertEquals(engine, listOf("mouse browser", "mouse tabs"),
                SearchSuggestionPolicy.parse(engine, JSONArray().put("mouse").put(rows).toString(), "mouse"))
            assertTrue(SearchSuggestionPolicy.parse(engine, "[\"different\",[\"wrong query\"]]", "mouse").isEmpty())
            val many = JSONArray((0..20).map { "mouse result $it" })
            assertEquals(8, SearchSuggestionPolicy.parse(engine, JSONArray().put("mouse").put(many).toString(), "mouse").size)
        }
    }

    @Test fun malformedJsonJsonpHtmlAndDeepOrOversizedResponsesAreRefused() {
        val cases = listOf("callback([\"mouse\",[\"mouse browser\"]])", "<html>mouse</html>",
            "['mouse',['mouse browser']]", "[\"mouse\",[\"mouse browser\",]]", "[\"mouse\",[\"mouse browser\"]] trailing",
            "[\"mouse\",[NaN]]", "[\"mouse\",[\"bad\\x20escape\"]]", "[\"mouse\",[\"bad\nline\"]]",
            "[".repeat(30) + "0" + "]".repeat(30), " ".repeat(SearchSuggestionPolicy.MAX_BYTES + 1),
            "[\"mouse\",[\"" + "é".repeat(40000) + "\"]]")
        for (raw in cases) assertTrue(raw.take(40), SearchSuggestionPolicy.parse("google", raw, "mouse").isEmpty())
    }

    @Test fun retainedPublicProviderResponsesExerciseTheActualParser() {
        // Captured HTTP responses to the public synthetic query "mouse".
        // These fixtures preserve a past observation; no live availability claim.
        for (engine in expected.keys - "bing") {
            val raw = requireNotNull(javaClass.getResourceAsStream("/search-suggestions/$engine.json")).use {
                it.readBytes().toString(Charsets.UTF_8)
            }
            val suggestions = SearchSuggestionPolicy.parse(engine, raw, "mouse")
            assertTrue(engine, suggestions.isNotEmpty())
            assertTrue(engine, suggestions.size <= 8 && suggestions.all(SearchSuggestionPolicy::eligibleQuery))
        }
    }
}
