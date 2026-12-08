package black.mouse.home.engine

import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.WebExtension
import kotlin.math.abs
import kotlin.math.ceil

/** Ephemeral geometry from our isolated top-frame script. No page text or URL is retained. */
internal class HomePageBottomMenu(private val currentOwner: () -> Owner?) {
    internal data class Owner(val session: GeckoSession, val view: HomeGeckoView,
        val windowId: String, val profile: String, val privateMode: Boolean,
        val document: Long, val sessionDocument: Long, val binding: Long)
    internal data class Measurement(val owner: Owner, val width: Int, val height: Int,
        val extentFromBottomPx: Int)
    private data class Layout(val view: HomeGeckoView, val width: Int, val height: Int,
        val bottom: Int, val enabled: Boolean)
    private data class Observation(val owner: Owner, val layout: Layout, val port: WebExtension.Port)
    private class Entry(val extension: WebExtension, var port: WebExtension.Port? = null)
    private val entries = mutableMapOf<GeckoSession, Entry>()
    private var layout: Layout? = null
    private var observation: Observation? = null
    private var revision = 0L
    private var activeRevision = 0L
    private var closed = false
    private var measured by mutableStateOf<Measurement?>(null)

    fun current(): Measurement? = measured?.takeIf { value ->
        val owner = currentOwner() ?: return@takeIf false
        owner == value.owner && owner.view.width - owner.view.paddingLeft - owner.view.paddingRight == value.width &&
            owner.view.height == value.height
    }

    fun bind(session: GeckoSession, extension: WebExtension) {
        checkMain()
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
                val previous = entry.port
                entry.port = null
                previous?.let { if (observation?.port === it) invalidate(); retire(it) }
                entry.port = port
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onPortMessage(value: Any, source: WebExtension.Port) {
                        if (entries[session] === entry && entry.port === source) accept(value, source)
                    }
                    override fun onDisconnect(source: WebExtension.Port) {
                        if (entries[session] === entry && entry.port === source) {
                            entry.port = null
                            if (observation?.port === source) { observation = null; measured = null }
                        }
                    }
                })
                // A background session can hold a port, but receives no observation lease.
                send(port, false, null)
                refresh()
            }
        }, APP)
    }

    fun configure(view: HomeGeckoView, insets: BrowserViewportInsets, width: Int, enabled: Boolean) {
        checkMain()
        if (closed || width <= 0 || view.height <= 0) return
        layout = Layout(view, width, view.height, insets.bottom, enabled)
        refresh()
    }

    fun refresh() {
        checkMain()
        if (closed) return
        val owner = currentOwner()
        val geometry = layout
        val port = owner?.session?.let { entries[it]?.port }
        if (owner == null || geometry == null || !geometry.enabled || port == null ||
            owner.view !== geometry.view || owner.view.height != geometry.height ||
            owner.view.width - owner.view.paddingLeft - owner.view.paddingRight != geometry.width) {
            invalidate(); return
        }
        val next = Observation(owner, geometry, port)
        if (next == observation) return
        val previous = observation
        observation = next
        // A viewport-bottom change retains this same document's menu extent while
        // Gecko lays out the new viewport. Owner/size changes never reuse it.
        if (measured?.let { it.owner != owner || it.width != geometry.width || it.height != geometry.height } == true) measured = null
        if (previous != null && previous.port !== port) send(previous.port, false, null)
        send(port, true, geometry)
    }

    fun invalidate() {
        checkMain()
        val previous = observation
        observation = null
        measured = null
        if (previous != null) send(previous.port, false, null)
    }

    fun documentStarted(session: GeckoSession) {
        checkMain()
        val entry = entries[session] ?: return
        if (observation?.owner?.session === session) invalidate()
        val old = entry.port
        entry.port = null
        old?.let(::retire)
    }

    fun forget(session: GeckoSession) {
        checkMain()
        if (observation?.owner?.session === session) invalidate()
        val entry = entries.remove(session) ?: return
        session.webExtensionController.setMessageDelegate(entry.extension, null, APP)
        entry.port?.let(::retire)
    }

    fun close() {
        checkMain()
        if (closed) return
        invalidate(); closed = true
        entries.keys.toList().forEach(::forget)
        layout = null
    }

    private fun retire(port: WebExtension.Port) {
        // Gecko161 does not guard a queued extension disconnect after the app
        // has already shut the same dispatcher down. Revoke our lease first;
        // the isolated script owns transport closure, including pagehide.
        // Keep a no-op delegate for any callback already queued by Gecko.
        port.setDelegate(RETIRED)
        runCatching { port.postMessage(JSONObject().put("type", "close-bottom-menu")) }
    }

    private fun send(port: WebExtension.Port, enabled: Boolean, geometry: Layout?) {
        revision++
        if (enabled && observation?.port === port) activeRevision = revision
        try {
            port.postMessage(JSONObject().put("type", "observe-bottom-menu").put("revision", revision)
                .put("enabled", enabled).put("width", geometry?.width ?: 1)
                .put("height", geometry?.height ?: 1).put("bottom", geometry?.bottom ?: 0))
        } catch (_: Exception) {
            if (observation?.port === port) { observation = null; measured = null }
        }
    }

    private fun accept(value: Any, source: WebExtension.Port) {
        checkMain()
        val active = observation ?: return
        if (closed || source !== active.port || currentOwner() != active.owner || value !is JSONObject) return
        val keys = setOf("type", "revision", "found", "width", "height", "left", "top", "right", "bottom")
        if (value.length() != keys.size || value.keys().asSequence().any { it !in keys } ||
            value.opt("type") != "bottom-menu" || value.opt("found") !is Boolean) return
        val serial = value.opt("revision") as? Number ?: return
        if (serial.toDouble() != activeRevision.toDouble()) return
        fun number(key: String): Double? = (value.opt(key) as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 && it <= 32768 }
        val width = number("width")?.takeIf { it > 0 } ?: return
        val height = number("height")?.takeIf { it > 0 } ?: return
        val left = number("left") ?: return
        val top = number("top") ?: return
        val right = number("right") ?: return
        val bottom = number("bottom") ?: return
        val scale = active.layout.width / width
        // Refuse a report from a viewport that has not yet consumed its native
        // geometry (rotation, toolbar or IME). Its resize event will report again.
        if (abs(height * scale - (active.layout.height - active.layout.bottom)) > 4.0) return
        if (value.getBoolean("found")) {
            if (right <= left || bottom <= top || right > width + 1 || bottom > height + 1 ||
                right - left < width * .6 || bottom - top > height / 3 || height - bottom > 32 ||
                top < height * .5) return
            val extent = ceil((height - top) * scale).toInt()
            if (extent <= 0 || extent > active.layout.height / 3) return
            measured = Measurement(active.owner, active.layout.width, active.layout.height, extent)
        } else {
            if (left != 0.0 || top != 0.0 || right != 0.0 || bottom != 0.0) return
            measured = null
        }
    }

    private fun checkMain() = check(Looper.myLooper() == Looper.getMainLooper())
    companion object {
        private val RETIRED = object : WebExtension.PortDelegate {}
        private const val EXTENSION = "mouse-filter@mouse.black"
        private const val APP = "mouse_page_geometry"
    }
}
