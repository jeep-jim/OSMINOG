package black.mouse.home.media

import java.net.URI
import java.util.Locale

/** Only a display name and host cross into the player; never a navigable URL. */
internal data class MediaSourceIdentity(val title: String, val host: String) {
    val label: String get() = listOf(host, title).filter { it.isNotBlank() }.distinct().joinToString(" · ")
}

internal fun mediaSourceIdentity(privateMode: Boolean, pageTitle: String, pageUrl: String): MediaSourceIdentity {
    if (privateMode) return MediaSourceIdentity("Mouse · Инкогнито", "")
    val host = runCatching {
        val uri = URI(pageUrl)
        if (uri.scheme?.lowercase(Locale.ROOT) in setOf("http", "https"))
            uri.host.orEmpty().lowercase(Locale.ROOT).take(253) else ""
    }.getOrDefault("")
    return MediaSourceIdentity(mediaText(pageTitle).ifBlank { host.ifBlank { "Mouse" } }, host)
}
