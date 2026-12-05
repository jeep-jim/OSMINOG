package black.mouse.home.search

import org.json.JSONArray
import org.json.JSONTokener
import java.net.URLEncoder
import java.util.Locale

/** Local ownership data is never included in a provider request. */
internal data class SearchSuggestionContext(
    val engine: String,
    val privateMode: Boolean,
    val available: Boolean,
    val ownerToken: String
)

internal object SearchSuggestionPolicy {
    const val LIMIT = 8
    const val MAX_QUERY = 160
    const val MAX_BYTES = 65536
    const val TIMEOUT_MILLIS = 3000L

    private data class Endpoint(val base: String, val query: String, val parameters: List<Pair<String, String>> = emptyList())
    // Browser OpenSearch descriptors and Mozilla's current search-config-v2;
    // fixed origins only. No renderer URL, cookies, history or account inputs.
    private val endpoints = mapOf(
        "google" to Endpoint("https://www.google.com/complete/search", "q", listOf("client" to "firefox")),
        "bing" to Endpoint("https://www.bing.com/osjson.aspx", "query"),
        "duckduckgo" to Endpoint("https://ac.duckduckgo.com/ac/", "q", listOf("type" to "list")),
        "yandex" to Endpoint("https://suggest.yandex.ru/suggest-ff.cgi", "part"),
        "baidu" to Endpoint("https://www.baidu.com/su", "wd", listOf("ie" to "utf-8", "action" to "opensearch")),
        "naver" to Endpoint("https://ac.search.naver.com/nx/ac", "q", listOf("of" to "os", "ie" to "utf-8", "oe" to "utf-8")),
        "seznam" to Endpoint("https://suggest.seznam.cz/fulltext_ff", "phrase"),
        "coccoc" to Endpoint("https://coccoc.com/composer/autocomplete", "q", listOf("of" to "b")),
        "ecosia" to Endpoint("https://ac.ecosia.org/autocomplete", "q", listOf("type" to "list")),
        "brave" to Endpoint("https://search.brave.com/api/suggest", "q"),
        "yahoo" to Endpoint("https://search.yahoo.com/sugg/os", "command", listOf("output" to "fxjson", "fr" to "opensearch"))
    )
    val supportedEngines: Set<String> get() = endpoints.keys

    private val forbiddenControls = Regex("[\\x00-\\x1f\\x7f-\\x9f\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f]")
    private val addresses = Regex("""[@\\/]|://|\b(?:localhost|127\.0\.0\.1)\b|(?:^|\s)[a-z][\w+.-]*:""", RegexOption.IGNORE_CASE)
    private val domains = Regex("""(?:^|\s|[('])[\p{L}\p{N}_-]+\.[\p{L}\p{N}_-]+|[?&][\w-]+=|[\w-]+=[^\s]+""")
    private val secrets = Regex("""\b(?:password|passwd|authorization|bearer|access[_ -]?token|refresh[_ -]?token|api[_ -]?key|client[_ -]?secret|secret[_ -]?key)\b""", RegexOption.IGNORE_CASE)
    private val keys = Regex("""(?:^|\s)(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]+|[\p{L}\p{N}_-]{32,}""")
    private val token = Regex("""\b[\p{L}\p{N}_-]{20,}\b""")
    private val letter = Regex("\\p{L}")
    private val digit = Regex("\\d")

    fun eligibleQuery(value: String): Boolean {
        val query = value.trim()
        if (query.length !in 2..MAX_QUERY || forbiddenControls.containsMatchIn(query)) return false
        var index = 0
        while (index < query.length) {
            val char = query[index++]
            if (Character.isHighSurrogate(char)) {
                if (index == query.length || !Character.isLowSurrogate(query[index++])) return false
            } else if (Character.isLowSurrogate(char)) return false
        }
        if (addresses.containsMatchIn(query) || domains.containsMatchIn(query) || secrets.containsMatchIn(query) || keys.containsMatchIn(query)) return false
        if (token.containsMatchIn(query) && letter.containsMatchIn(query) && digit.containsMatchIn(query)) return false
        return letter.containsMatchIn(query)
    }

    fun requestUrl(engine: String, value: String, locale: String): String? {
        val endpoint = endpoints[engine] ?: return null
        if (!eligibleQuery(value)) return null
        val parameters = endpoint.parameters + (endpoint.query to value.trim()) +
            if (engine == "google") listOf("hl" to if (locale == "en") "en" else "ru") else emptyList()
        return endpoint.base + "?" + parameters.joinToString("&") { (key, text) -> key + "=" + URLEncoder.encode(text, "UTF-8") }
    }

    fun clean(values: List<Any?>): List<String> {
        val seen = HashSet<String>()
        val result = ArrayList<String>(LIMIT)
        for (value in values) {
            val text = (value as? String)?.trim() ?: continue
            if (!eligibleQuery(text) || !seen.add(text.lowercase(Locale.ROOT))) continue
            result.add(text)
            if (result.size == LIMIT) break
        }
        return result
    }

    fun parse(engine: String, raw: String, query: String): List<String> {
        if (engine !in endpoints || !eligibleQuery(query) || raw.length > MAX_BYTES || raw.toByteArray(Charsets.UTF_8).size > MAX_BYTES) return emptyList()
        return try {
            // Android's JSONTokener is permissive. Validate strict JSON syntax
            // and depth first, without executing JSONP or accepting HTML.
            StrictJson(raw).validate()
            val value = JSONTokener(raw).nextValue() as? JSONArray ?: return emptyList()
            if (value.opt(0) !is String || value.opt(0) != query.trim()) return emptyList()
            val rows = value.opt(1) as? JSONArray ?: return emptyList()
            clean((0 until rows.length()).map(rows::opt))
        } catch (_: Exception) { emptyList() }
    }

    private class StrictJson(private val text: String) {
        private var at = 0
        fun validate() { value(0); space(); require(at == text.length) }
        private fun space() { while (at < text.length && text[at] in " \t\r\n") at++ }
        private fun take(char: Char): Boolean { space(); return if (at < text.length && text[at] == char) { at++; true } else false }
        private fun value(depth: Int) {
            require(depth <= 16); space(); require(at < text.length)
            when (text[at]) {
                '"' -> string()
                '[' -> { at++; if (!take(']')) { do { value(depth + 1) } while (take(',')); require(take(']')) } }
                '{' -> { at++; if (!take('}')) { do { space(); string(); require(take(':')); value(depth + 1) } while (take(',')); require(take('}')) } }
                't' -> literal("true")
                'f' -> literal("false")
                'n' -> literal("null")
                else -> {
                    val match = NUMBER.find(text, at)
                    require(match != null && match.range.first == at)
                    at = match.range.last + 1
                }
            }
        }
        private fun literal(value: String) { require(text.startsWith(value, at)); at += value.length }
        private fun string() {
            require(at < text.length && text[at++] == '"')
            while (at < text.length) {
                val char = text[at++]
                if (char == '"') return
                require(char.code >= 32)
                if (char == '\\') {
                    require(at < text.length)
                    when (text[at++]) {
                        '"', '\\', '/', 'b', 'f', 'n', 'r', 't' -> Unit
                        'u' -> { repeat(4) { require(at < text.length && text[at++].digitToIntOrNull(16) != null) } }
                        else -> error("Invalid JSON string escape")
                    }
                }
            }
            error("Unterminated JSON string")
        }
        companion object { private val NUMBER = Regex("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?") }
    }
}
