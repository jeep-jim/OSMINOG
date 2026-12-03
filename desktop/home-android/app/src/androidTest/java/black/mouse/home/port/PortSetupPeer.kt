package black.mouse.home.port

import android.os.SystemClock
import org.junit.Assert.assertEquals
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** An explicitly labelled local fixture using the real encrypted, owner-approved LAN protocol. */
internal class PortSetupPeer : AutoCloseable {
    private val address = Collections.list(NetworkInterface.getNetworkInterfaces())
        .flatMap { Collections.list(it.inetAddresses) }
        .filterIsInstance<Inet4Address>().first { LanEndpoint.privateIPv4(it.hostAddress) }
    private val server = ServerSocket(0, 1, address)
    private val executor = Executors.newSingleThreadExecutor()
    private val closed = AtomicBoolean(false)
    private val failure = AtomicReference<Throwable?>()
    private val sas = CompletableFuture<String>()
    private val received = LinkedBlockingQueue<Map<String, Any>>()
    @Volatile private var socket: Socket? = null
    private val token = "cd".repeat(32) // Public synthetic fixture token, never a production invitation.
    val link = "mouse-port://connect?host=${address.hostAddress}&port=${server.localPort}&token=$token"

    init {
        executor.execute {
            try {
                server.accept().use { client ->
                    socket = client
                    client.soTimeout = 120000
                    val input = BufferedInputStream(client.getInputStream())
                    val output = BufferedOutputStream(client.getOutputStream())
                    fun raw(value: Map<String, Any>) {
                        output.write(Wire.bytes(Wire.json(value))); output.write(10); output.flush()
                    }
                    val join = Wire.parse(requireNotNull(Wire.line(input, Wire.MAX_HELLO)), Wire.MAX_HELLO)
                    assertEquals(setOf("v", "type", "token"), join.keys)
                    assertEquals(1L, Wire.integer(join["v"]))
                    assertEquals("join", join["type"]); assertEquals(token, join["token"])
                    SecurePeer(false).use { peer ->
                        raw(peer.hello())
                        peer.acceptHello(Wire.parse(requireNotNull(Wire.line(input, Wire.MAX_HELLO)), Wire.MAX_HELLO))
                        sas.complete(peer.sas())
                        var approved = false
                        while (!closed.get()) {
                            val line = Wire.line(input, Wire.MAX_LINE) ?: break
                            val value = peer.open(Wire.parse(line, Wire.MAX_LINE))
                            if (!approved) {
                                assertEquals("The phone must visibly approve before becoming ready", "approve", value["type"])
                                approved = true
                                raw(peer.seal(Wire.obj("type", "approve")))
                            }
                            received.put(value)
                        }
                    }
                }
            } catch (error: Throwable) {
                if (!closed.get()) { failure.set(error); sas.completeExceptionally(error) }
            }
        }
    }

    fun verificationCode(): String = sas.get(20, TimeUnit.SECONDS)

    fun await(type: String): Map<String, Any> {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (SystemClock.elapsedRealtime() < deadline) {
            failure.get()?.let { throw AssertionError("The local Port peer failed", it) }
            val value = received.poll(100, TimeUnit.MILLISECONDS) ?: continue
            if (value["type"] == type) return value
        }
        throw AssertionError("The actual encrypted peer did not receive $type")
    }

    override fun close() {
        closed.set(true)
        runCatching { socket?.close() }; runCatching { server.close() }
        executor.shutdownNow()
    }
}
