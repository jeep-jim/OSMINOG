package black.mouse.home.identity

import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters
import org.bouncycastle.crypto.params.X25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** The exact public wire primitives shared with desktop/mouse-account-proof.cjs. */
object HomeCrypto {
    private val random = SecureRandom()
    private val edPrefix = hexBytes("302a300506032b6570032100")
    private val xPrefix = hexBytes("302a300506032b656e032100")
    fun randomBytes(size: Int) = ByteArray(size).also(random::nextBytes)
    fun b64(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)
    fun b64url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    fun un64(value: String, exact: Int? = null, max: Int = 3 * 1024 * 1024): ByteArray {
        require(value.length <= ((max + 2) / 3) * 4) { "Некорректная длина данных" }
        val bytes = Base64.getDecoder().decode(value)
        require(bytes.size <= max && (exact == null || bytes.size == exact) && b64(bytes) == value)
        return bytes
    }
    fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)
    fun hash(value: String): String = hex(sha256(value.toByteArray(Charsets.UTF_8)))
    fun hex(value: ByteArray): String = value.joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun hexBytes(value: String) = value.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    fun publicEd(seed: ByteArray): String = b64(edPrefix + Ed25519PrivateKeyParameters(seed, 0).generatePublicKey().encoded)
    fun publicX(seed: ByteArray): String = b64(xPrefix + X25519PrivateKeyParameters(seed, 0).generatePublicKey().encoded)
    fun rawPublic(value: String, x: Boolean = false): ByteArray {
        val der = un64(value, 44)
        require(der.copyOfRange(0, 12).contentEquals(if (x) xPrefix else edPrefix)) { "Неподдерживаемый ключ" }
        return der.copyOfRange(12, 44)
    }
    fun sign(seed: ByteArray, message: ByteArray): String = Ed25519Signer().run {
        init(true, Ed25519PrivateKeyParameters(seed, 0)); update(message, 0, message.size); b64(generateSignature())
    }
    fun verify(key: String, message: ByteArray, signature: String): Boolean = try {
        Ed25519Signer().run {
            init(false, Ed25519PublicKeyParameters(rawPublic(key), 0)); update(message, 0, message.size)
            verifySignature(un64(signature, 64))
        }
    } catch (_: Exception) { false }
    fun sharedX(seed: ByteArray, publicKey: String): ByteArray = ByteArray(32).also {
        X25519PrivateKeyParameters(seed, 0).generateSecret(X25519PublicKeyParameters(rawPublic(publicKey, true), 0), it, 0)
        require(it.any { b -> b.toInt() != 0 }) { "Неверный ключ устройства" }
    }
    fun hkdf(secret: ByteArray, salt: ByteArray, info: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(salt, "HmacSHA256")); val prk = mac.doFinal(secret)
        try { mac.init(SecretKeySpec(prk, "HmacSHA256")); return mac.doFinal(info + byteArrayOf(1)) }
        finally { prk.fill(0) }
    }
    fun seal(key: ByteArray, plain: ByteArray, aad: String): JSONObject {
        val nonce = randomBytes(12)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
        return JSONObject().put("nonce", b64(nonce)).put("ciphertext", b64(cipher.doFinal(plain)))
    }
    fun open(key: ByteArray, box: JSONObject, aad: String, limit: Int = 3 * 1024 * 1024): ByteArray {
        require(box.keySet() == setOf("nonce", "ciphertext"))
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, un64(box.getString("nonce"), 12)))
        cipher.updateAAD(aad.toByteArray(Charsets.UTF_8))
        return cipher.doFinal(un64(box.getString("ciphertext"), max = limit + 16)).also { require(it.size <= limit) }
    }

    // Android's JSONObject serializer may escape '/', unlike JSON.stringify.
    // Signature transcripts therefore use this explicit interoperable encoder.
    fun json(value: Any?): String = when (value) {
        null, JSONObject.NULL -> "null"
        is String -> quote(value)
        is Boolean -> value.toString()
        is Number -> { require(value.toDouble().isFinite()); if (value.toDouble() == value.toLong().toDouble()) value.toLong().toString() else value.toString() }
        is Map<*, *> -> value.entries.joinToString(",", "{", "}") { require(it.key is String); quote(it.key as String) + ":" + json(it.value) }
        is JSONObject -> value.keys().asSequence().joinToString(",", "{", "}") { quote(it) + ":" + json(value.get(it)) }
        is JSONArray -> (0 until value.length()).joinToString(",", "[", "]") { json(value.get(it)) }
        else -> error("Unsupported JSON value")
    }
    fun ordered(vararg fields: Pair<String, Any?>): String = fields.joinToString(",", "{", "}") { quote(it.first) + ":" + json(it.second) }
    fun quote(value: String): String = buildString {
        append('"')
        for (c in value) when (c) {
            '"' -> append("\\\""); '\\' -> append("\\\\"); '\b' -> append("\\b"); '\u000c' -> append("\\f")
            '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
            else -> if (c.code < 32) append("\\u%04x".format(c.code)) else append(c)
        }
        append('"')
    }
}

fun JSONObject.keySet(): Set<String> = keys().asSequence().toSet()
