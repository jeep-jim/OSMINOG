package black.mouse.home.identity

import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.ExtendedKeyUsage
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.asn1.x509.KeyPurposeId
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.x509.X509V3CertificateGenerator
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.math.BigInteger
import java.net.InetAddress
import java.net.URLDecoder
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.Date
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket
import javax.security.auth.x500.X500Principal

/** Ephemeral CA + TLS origin. No private key/certificate file is written or packaged. */
@Suppress("DEPRECATION")
internal class CredentialHttpsFixture(private val username: String, private val password: String) : AutoCloseable {
    private val random = SecureRandom()
    private fun pair(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private val caPair = pair()
    private val caName = X500Principal("CN=Mouse Home ephemeral CI CA ${UUID.randomUUID()}")
    val ca: X509Certificate = certificate(caPair, caName, caName, caPair.private, true)
    private val serverPair = pair()
    private val serverCertificate = certificate(serverPair, X500Principal("CN=localhost"), caName, caPair.private, false)
    private val workers = Executors.newCachedThreadPool { runnable -> Thread(runnable, "mouse-https-fixture").apply { isDaemon = true } }
    private val server: SSLServerSocket
    private val frameServer: SSLServerSocket
    val submissions = AtomicInteger()
    val probes = ConcurrentHashMap<String, Pair<Int, Int>>()
    @Volatile var lastSubmissionCorrect = false
    @Volatile private var closed = false
    val origin get() = "https://127.0.0.1:${server.localPort}"
    val frameOrigin get() = "https://127.0.0.1:${frameServer.localPort}"
    init {
        val keyStore = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
            load(null); setKeyEntry("fixture", serverPair.private, CharArray(0), arrayOf(serverCertificate, ca))
        }
        val managers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(keyStore, CharArray(0)) }
        val tls = SSLContext.getInstance("TLS").apply { init(managers.keyManagers, null, random) }
        server = tls.serverSocketFactory.createServerSocket(0, 20, InetAddress.getByName("127.0.0.1")) as SSLServerSocket
        frameServer = tls.serverSocketFactory.createServerSocket(0, 20, InetAddress.getByName("127.0.0.1")) as SSLServerSocket
        listOf(server, frameServer).forEach { socket -> workers.submit { while (!closed) try {
            val client = socket.accept() as SSLSocket; workers.submit { serve(client) }
        } catch (_: Exception) { if (!closed) throw IllegalStateException("HTTPS fixture accept failed") } } }
    }
    private fun certificate(pair: KeyPair, subject: X500Principal, issuer: X500Principal, signer: PrivateKey, root: Boolean): X509Certificate {
        val g = X509V3CertificateGenerator()
        g.setSerialNumber(BigInteger(128, random).add(BigInteger.ONE)); g.setIssuerDN(issuer); g.setSubjectDN(subject)
        g.setPublicKey(pair.public); g.setNotBefore(Date(System.currentTimeMillis() - 3600000)); g.setNotAfter(Date(System.currentTimeMillis() + 86400000))
        g.setSignatureAlgorithm("SHA256WithRSA")
        g.addExtension(Extension.basicConstraints, true, if (root) BasicConstraints(0) else BasicConstraints(false))
        g.addExtension(Extension.keyUsage, true, KeyUsage(if (root) KeyUsage.keyCertSign or KeyUsage.cRLSign else KeyUsage.digitalSignature or KeyUsage.keyEncipherment))
        if (!root) {
            g.addExtension(Extension.extendedKeyUsage, false, ExtendedKeyUsage(KeyPurposeId.id_kp_serverAuth))
            g.addExtension(Extension.subjectAlternativeName, false, GeneralNames(arrayOf(GeneralName(GeneralName.iPAddress, "127.0.0.1"), GeneralName(GeneralName.dNSName, "localhost"))))
        }
        return g.generate(signer).also { it.verify(if (root) pair.public else caPair.public) }
    }
    private fun line(input: InputStream): String {
        val bytes = ByteArrayOutputStream()
        while (true) { val c = input.read(); if (c < 0 || c == 10) break; require(bytes.size() < 8192); if (c != 13) bytes.write(c) }
        return bytes.toString("US-ASCII")
    }
    private fun serve(socket: SSLSocket) {
        socket.use { client -> try {
            client.soTimeout = 10000
            val input = client.inputStream; val request = line(input).split(' '); if (request.size < 2) return
            val method = request[0]; val target = request[1]; val path = target.substringBefore('?')
            val headers = mutableMapOf<String, String>(); var total = 0
            while (true) { val row = line(input); if (row.isEmpty()) break; total += row.length; require(total < 32768); headers[row.substringBefore(':').lowercase()] = row.substringAfter(':').trim() }
            val length = headers["content-length"]?.toInt() ?: 0; require(length in 0..32768)
            val body = ByteArray(length); var offset = 0
            while (offset < length) { val read = input.read(body, offset, length - offset); require(read > 0); offset += read }
            val html = when {
                method == "POST" && path == "/submitted" -> {
                    val fields = body.toString(Charsets.UTF_8).split('&').associate { URLDecoder.decode(it.substringBefore('='), "UTF-8") to URLDecoder.decode(it.substringAfter('=', ""), "UTF-8") }
                    lastSubmissionCorrect = fields["username"] == username && fields["password"] == password; submissions.incrementAndGet()
                    "<h1>Mouse fixture signed in</h1>"
                }
                method == "POST" && path == "/probe" -> {
                    val value = JSONObject(body.toString(Charsets.UTF_8)); probes[value.getString("tag")] = value.getInt("usernameLength") to value.getInt("passwordLength"); "ok"
                }
                path == "/frame" -> "<h1>Mouse iframe security fixture</h1><iframe title='Untrusted frame' src='$frameOrigin/login?tag=frame' style='width:100%;height:500px;border:0'></iframe>"
                path == "/login" -> {
                    val tag = target.substringAfter("tag=", "default").substringBefore('&').take(60).replace(Regex("[^a-zA-Z0-9_-]"), "")
                    """<h1>Mouse HTTPS credential fixture</h1><form action='/submitted' method='post'>
                    <label for='u'>Mouse fixture username</label><input id='u' name='username' aria-label='Mouse fixture username' autocomplete='username'>
                    <label for='p'>Mouse fixture password</label><input id='p' name='password' type='password' aria-label='Mouse fixture password' autocomplete='current-password'>
                    <button type='submit'>Submit fixture login</button></form>
                    <script>setInterval(()=>fetch('/probe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tag:'$tag',usernameLength:document.getElementById('u').value.length,passwordLength:document.getElementById('p').value.length})}).catch(()=>{}),250)</script>"""
                }
                else -> "<h1>Mouse HTTPS fixture</h1>"
            }
            body.fill(0)
            val bytes = ("<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>body{font:20px sans-serif;padding:12px}h1{font-size:22px}label{display:block;margin-top:8px}input,button{box-sizing:border-box;width:100%;min-height:54px;font:20px sans-serif;margin:5px 0}button{margin-top:16px}</style>" + html).toByteArray()
            val output = client.outputStream
            output.write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src https://127.0.0.1:*; connect-src 'self'; form-action 'self'\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n").toByteArray()); output.write(bytes); output.flush()
        } catch (_: Exception) { /* A test navigation may cancel an in-flight TLS connection. */ } }
    }
    override fun close() { closed = true; server.close(); frameServer.close(); workers.shutdownNow() }
}
