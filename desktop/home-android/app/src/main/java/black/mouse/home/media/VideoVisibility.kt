package black.mouse.home.media

import org.json.JSONObject
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.WebExtension

/**
 * Actual window presentation is independent of Gecko's active flag. That flag
 * deliberately stays true during music playback even after the display goes away.
 */
internal class VideoPresentation<T : Any>(private val changed: (T, Boolean) -> Unit) {
    private var foreground = false
    private var page: T? = null

    fun hidden(session: T) = !foreground || page !== session

    fun foreground(visible: Boolean) {
        if (foreground == visible) return
        foreground = visible
        page?.let { changed(it, !visible) }
    }

    fun show(session: T?) {
        if (page === session) return
        val old = page
        page = session
        if (!foreground) return
        old?.let { changed(it, true) }
        session?.let { changed(it, false) }
    }

    fun forget(session: T) {
        if (page === session) page = null
    }
}

/** One-way signal to our isolated video script. Each frame pauses only its
 * own video elements. No page data or playback commands enter the app. */
internal class VideoVisibility {
    private class Binding(val extension: WebExtension) {
        val ports = mutableSetOf<WebExtension.Port>()
    }
    private val bindings = mutableMapOf<GeckoSession, Binding>()
    val presentation = VideoPresentation<GeckoSession> { session, hidden ->
        bindings[session]?.let { binding ->
            binding.ports.toList().forEach { send(binding, it, hidden) }
        }
    }

    fun bind(session: GeckoSession, extension: WebExtension) {
        if (bindings.containsKey(session)) return
        val binding = Binding(extension)
        bindings[session] = binding
        session.webExtensionController.setMessageDelegate(extension, object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                val sender = port.sender
                // Embedded players have their own frame port, always scoped to
                // the same owned GeckoSession. A background port cannot join.
                if (bindings[session] !== binding || sender.session !== session ||
                    sender.webExtension.id != "mouse-filter@mouse.black" ||
                    sender.environmentType != WebExtension.MessageSender.ENV_TYPE_CONTENT_SCRIPT ||
                    binding.ports.size >= 64) {
                    port.setDelegate(RETIRED)
                    return
                }
                binding.ports.add(port)
                port.setDelegate(object : WebExtension.PortDelegate {
                    override fun onDisconnect(source: WebExtension.Port) { binding.ports.remove(source) }
                })
                // A play event may race a switch to Home or an Activity stop.
                send(binding, port, presentation.hidden(session))
            }
        }, APP)
    }

    private fun send(binding: Binding, port: WebExtension.Port, hidden: Boolean) {
        try {
            port.postMessage(JSONObject().put("type", "mouse-video-visibility").put("hidden", hidden))
        } catch (_: RuntimeException) {
            binding.ports.remove(port)
        }
    }

    fun forget(session: GeckoSession) {
        presentation.forget(session)
        val binding = bindings.remove(session) ?: return
        session.webExtensionController.setMessageDelegate(binding.extension, null, APP)
        // Gecko owns port shutdown when a document or session goes away.
        binding.ports.forEach { it.setDelegate(RETIRED) }
        binding.ports.clear()
    }

    fun close() = bindings.keys.toList().forEach(::forget)

    private companion object {
        const val APP = "mouse_video_visibility"
        val RETIRED = object : WebExtension.PortDelegate {}
    }
}
