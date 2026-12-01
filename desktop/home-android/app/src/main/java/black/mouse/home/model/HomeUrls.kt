package black.mouse.home.model

import java.net.IDN
import java.net.URI
import java.net.URLEncoder
import java.util.Locale

object HomeUrls {
    const val START = "mouse://start"
    private val blocked = Regex("(?i)^(javascript|data|file|content|chrome|resource|moz-extension|intent|about):")
    private val credential = Regex("(?i)^(access[_-]?token|refresh[_-]?token|id[_-]?token|token|bearer|password|passwd|secret|client[_-]?secret|authorization|auth[_-]?token|session[_-]?token|api[_-]?key|code[_-]?verifier|device[_-]?code|user[_-]?code|oauth[_-]?(token|verifier)|samlresponse|samlart|assertion|signature|sig|awsaccesskeyid|googleaccessid|x-amz-(credential|signature|security-token)|x-goog-(credential|signature))$")
    fun address(input: String, engine: String = "google"): String? {
        val value = input.trim().take(8192)
        if (value.isBlank()) return START
        if (value == START || value == "about:blank") return START
        if (value.any { it.code < 32 } || blocked.containsMatchIn(value)) return null
        if (value.startsWith("https://", true) || value.startsWith("http://", true)) return normalize(value)
        if (!value.contains(' ') && (value.substringBefore('/').contains('.') || value.startsWith("localhost") || value.startsWith('['))) {
            normalize("https://$value")?.let { return it }
        }
        val q = URLEncoder.encode(value, "UTF-8")
        return when (engine) {
            "yandex" -> "https://yandex.ru/search/?text=$q"
            "bing" -> "https://www.bing.com/search?q=$q"
            "duckduckgo" -> "https://duckduckgo.com/?q=$q"
            else -> "https://www.google.com/search?q=$q"
        }
    }
    fun normalize(value: String): String? {
        return try {
            val u = URI(value); val scheme = u.scheme?.lowercase(Locale.ROOT)
            if (scheme !in setOf("https", "http") || u.rawUserInfo != null || u.rawAuthority.isNullOrBlank()) return null
            val authority = u.rawAuthority
            if (authority.contains('@') || authority.contains('\\')) return null
            val host: String; val suffix: String
            if (authority.startsWith('[')) {
                val close = authority.indexOf(']'); if (close < 0 || u.host == null) return null
                host = authority.substring(0, close + 1).lowercase(Locale.ROOT); suffix = authority.substring(close + 1)
            } else {
                if (authority.count { it == ':' } > 1) return null
                val rawHost = authority.substringBefore(':')
                host = IDN.toASCII(rawHost, IDN.USE_STD3_ASCII_RULES).lowercase(Locale.ROOT)
                suffix = authority.substring(rawHost.length)
            }
            if (host.isBlank()) return null
            if (suffix.isNotEmpty() && (!suffix.startsWith(':') || suffix.drop(1).toIntOrNull() !in 0..65535)) return null
            // Preserve raw percent escapes. URI's component constructor would encode '%' again.
            URI("$scheme://$host$suffix${u.rawPath.ifBlank { "/" }}" + (u.rawQuery?.let { "?$it" } ?: "") + (u.rawFragment?.let { "#$it" } ?: "")).toASCIIString()
        } catch (_: Exception) { null }
    }
    fun origin(value: String): String? {
        return try {
            val u = URI(normalize(value) ?: return null)
            val defaultPort = if (u.scheme == "https") 443 else 80
            "${u.scheme}://${u.host.lowercase(Locale.ROOT)}" + if (u.port >= 0 && u.port != defaultPort) ":${u.port}" else ""
        } catch (_: Exception) { null }
    }
    fun host(value: String): String = try { URI(value).host ?: value } catch (_: Exception) { value }
    /** Credential-bearing callbacks are not workspace metadata or history. */
    fun safeToRemember(value: String): Boolean {
        if (value == START) return true
        val u = try { URI(value) } catch (_: Exception) { return false }
        if (origin(value) == null) return false
        val all = listOfNotNull(u.rawQuery, u.rawFragment, u.rawFragment?.substringAfter('?', ""))
        val names = all.flatMap { part -> part.split('&').map { pair ->
            runCatching { java.net.URLDecoder.decode(pair.substringBefore('='), "UTF-8") }.getOrDefault(pair.substringBefore('=')).lowercase(Locale.ROOT)
        } }
        if (names.any { credential.matches(it) }) return false
        if ("code" in names && (names.any { it in setOf("state", "session_state", "iss", "client_id", "redirect_uri") } ||
                    Regex("(?i)/(oauth2?|oidc|auth|authorize|authorization|callback|cb|login|signin)(/|$)").containsMatchIn(u.path ?: ""))) return false
        return true
    }
}
