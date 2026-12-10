package black.mouse.home.engine

import androidx.compose.runtime.mutableStateMapOf
import org.json.JSONObject
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.WebExtension

/** Session-owned appearance state. No URL, page text, image or color is written to disk. */
internal class HomePageAppearance {
    internal data class Colors(val top: Int, val bottom: Int)
    private class Entry(val extension: WebExtension, var port: WebExtension.Port? = null)
    private val entries = mutableMapOf<GeckoSession, Entry>()
    private val colors = mutableStateMapOf<GeckoSession, Colors>()
    private var dark = false
    private var revision = 0L
    private var closed = false
    fun colors(session: GeckoSession?): Colors? = session?.let { colors[it] }

    fun setDark(value: Boolean) {
        if (dark == value) return
        dark = value; revision++
        colors.clear()
        entries.values.forEach { it.port?.let(::configure) }
    }

    fun bind(session: GeckoSession, extension: WebExtension) {
        if (closed || entries.containsKey(session)) return
        val entry = Entry(extension)
        entries[session] = entry
        session.webExtensionController.setMessageDelegate(extension, object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                val sender = port.sender
                if (closed || entries[session] !== entry || sender.session !== session ||
                    sender.webExtension.id != EXTENSION || !sender.isTopLevel ||
                    sender.environmentType != WebExtension.MessageSender.ENV_TYPE_CONTENT_SCRIPT) {
                    retire(port); return
                }
                entry.port?.let(::retire)
                colors.remove(session)
                entry.port = port
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onPortMessage(value: Any, source: WebExtension.Port) {
                        if (closed || entries[session] !== entry || entry.port !== source || value !is JSONObject ||
                            value.length() != 4 || value.opt("type") != "page-appearance" ||
                            (value.opt("revision") as? Number)?.toDouble() != revision.toDouble()) return
                        val top = SiteChromeColor.parse(value.opt("top") as? String) ?: return
                        val bottom = SiteChromeColor.parse(value.opt("bottom") as? String) ?: return
                        colors[session] = Colors(top, bottom)
                    }
                    override fun onDisconnect(source: WebExtension.Port) {
                        if (entries[session] === entry && entry.port === source) {
                            entry.port = null; colors.remove(session)
                        }
                    }
                })
                configure(port)
            }
        }, APP)
    }

    fun documentStarted(session: GeckoSession) {
        colors.remove(session)
        val entry = entries[session] ?: return
        val previous = entry.port; entry.port = null
        previous?.let(::retire)
    }
    fun forget(session: GeckoSession) {
        colors.remove(session)
        val entry = entries.remove(session) ?: return
        session.webExtensionController.setMessageDelegate(entry.extension, null, APP)
        entry.port?.let(::retire)
    }
    fun close() { closed = true; entries.keys.toList().forEach(::forget); colors.clear() }

    private fun configure(port: WebExtension.Port) {
        runCatching { port.postMessage(JSONObject().put("type", "page-appearance-config").put("dark", dark).put("revision", revision)) }
    }
    private fun retire(port: WebExtension.Port) {
        // Gecko 161 can deliver a queued disconnect after native dispatcher
        // shutdown. Revoke ownership first and let the isolated script close.
        port.setDelegate(RETIRED)
        runCatching { port.postMessage(JSONObject().put("type", "close-page-appearance")) }
    }
    companion object {
        private val RETIRED = object : WebExtension.PortDelegate {}
        private const val EXTENSION = "mouse-filter@mouse.black"
        private const val APP = "mouse_page_appearance"
    }
}
