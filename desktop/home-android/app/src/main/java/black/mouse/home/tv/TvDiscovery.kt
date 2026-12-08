package black.mouse.home.tv

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import java.net.Inet4Address
import java.util.ArrayDeque

/** Discovery locates endpoints; only the encrypted pairing secret authorizes them. */
@Suppress("DEPRECATION")
internal class TvDiscovery(context: Context, private val onDevice: (Device) -> Unit, private val onFailure: () -> Unit) : AutoCloseable {
    data class Device(val id: String, val name: String, val host: String, val port: Int)
    private val manager = context.getSystemService(NsdManager::class.java)
    private val main = Handler(Looper.getMainLooper())
    private val pending = ArrayDeque<NsdServiceInfo>()
    private val seen = mutableSetOf<String>()
    private var active = false
    private var resolving = false
    private val listener = object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(type: String) {}
        override fun onDiscoveryStopped(type: String) {}
        override fun onStartDiscoveryFailed(type: String, code: Int) { main.post { if (active) onFailure(); close() } }
        override fun onStopDiscoveryFailed(type: String, code: Int) {}
        override fun onServiceLost(info: NsdServiceInfo) { main.post { seen.remove(info.serviceName) } }
        override fun onServiceFound(info: NsdServiceInfo) { main.post {
            if (active && info.serviceType.trimEnd('.') == "_mousetv._tcp" && seen.add(info.serviceName) && pending.size < 32) {
                pending.add(info); resolveNext()
            }
        } }
    }

    fun start() {
        if (active) return
        active = true
        try { manager.discoverServices("_mousetv._tcp.", NsdManager.PROTOCOL_DNS_SD, listener) }
        catch (_: Exception) { active = false; onFailure() }
    }

    private fun resolveNext() {
        if (!active || resolving || pending.isEmpty()) return
        resolving = true
        val info = pending.removeFirst()
        try { manager.resolveService(info, object : NsdManager.ResolveListener {
            override fun onResolveFailed(service: NsdServiceInfo, code: Int) { main.post { resolving = false; resolveNext() } }
            override fun onServiceResolved(service: NsdServiceInfo) { main.post {
                resolving = false
                if (active) {
                    val host = service.host
                    val id = service.attributes["id"]?.toString(Charsets.UTF_8).orEmpty()
                    val version = service.attributes["v"]?.toString(Charsets.UTF_8)
                    if (version == "1" && id.matches(Regex("[A-Za-z0-9_-]{1,128}")) && host is Inet4Address && host.isSiteLocalAddress && service.port in 1..65535) {
                        onDevice(Device(id, service.serviceName.take(128), requireNotNull(host.hostAddress), service.port))
                    }
                    resolveNext()
                }
            } }
        }) } catch (_: Exception) { resolving = false; resolveNext() }
    }

    override fun close() {
        if (!active) return
        active = false; pending.clear(); seen.clear()
        try { manager.stopServiceDiscovery(listener) } catch (_: Exception) {}
    }
}
