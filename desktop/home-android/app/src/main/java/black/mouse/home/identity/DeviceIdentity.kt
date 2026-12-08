package black.mouse.home.identity

import android.content.Context
import android.os.Build
import org.json.JSONObject

/** Immutable local Ed25519/X25519 identity; private seeds never enter web content. */
class DeviceIdentity(context: Context) {
    private val store = SecureLocalStore(context, "device-identity-v1")
    private val seeds: JSONObject by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        synchronized(LOCK) {
            store.readJson("keys.json", 8192) ?: JSONObject().put("v", 1)
                .put("ed", HomeCrypto.b64(HomeCrypto.randomBytes(32))).put("x", HomeCrypto.b64(HomeCrypto.randomBytes(32)))
                .also { store.writeJson("keys.json", it) }
        }
    }
    private fun seed(name: String): ByteArray {
        require(seeds.keySet() == setOf("v", "ed", "x") && seeds.getInt("v") == 1)
        return HomeCrypto.un64(seeds.getString(name), 32)
    }
    val publicKey: String get() = seed("ed").let { try { HomeCrypto.publicEd(it) } finally { it.fill(0) } }
    val encryptionKey: String get() = seed("x").let { try { HomeCrypto.publicX(it) } finally { it.fill(0) } }
    val deviceId: String get() = HomeCrypto.hex(HomeCrypto.sha256(HomeCrypto.un64(publicKey, 44))).take(32)
    fun identity(): JSONObject = JSONObject().put("deviceId", deviceId)
        .put("name", (Build.MODEL ?: "Android").replace(Regex("[\\p{Cntrl}]"), "").trim().take(80).ifBlank { "Android" })
        .put("publicKey", publicKey)
    fun sign(transcriptHash: String): String {
        require(transcriptHash.matches(Regex("[a-f0-9]{64}")))
        return seed("ed").let { try { HomeCrypto.sign(it, ("MouseFlashIdentity:v1:" + transcriptHash).toByteArray(Charsets.UTF_8)) } finally { it.fill(0) } }
    }
    fun verify(identity: JSONObject, transcriptHash: String, signature: String): JSONObject {
        require(transcriptHash.matches(Regex("[a-f0-9]{64}")))
        val canonical = AccountProof.identityJson(identity)
        require(HomeCrypto.verify(canonical.getString("publicKey"), ("MouseFlashIdentity:v1:" + transcriptHash).toByteArray(Charsets.UTF_8), signature)) { "Подпись устройства не подтверждена" }
        return JSONObject().put("ok", true).put("deviceId", canonical.getString("deviceId"))
    }
    fun sealInvitation(recipientDeviceId: String, recipientEncryptionKey: String, payload: JSONObject): JSONObject {
        val seed = HomeCrypto.randomBytes(32); val ephemeralKey = HomeCrypto.publicX(seed)
        val plain = HomeCrypto.json(payload).toByteArray(Charsets.UTF_8); require(plain.size <= 12000)
        val key = invitationKey(seed, recipientEncryptionKey, recipientDeviceId, recipientEncryptionKey)
        try { val box = HomeCrypto.seal(key, plain, context(recipientDeviceId, recipientEncryptionKey, ephemeralKey))
            return JSONObject().put("v", 1).put("ephemeralKey", ephemeralKey).put("nonce", box.getString("nonce")).put("ciphertext", box.getString("ciphertext"))
        } finally { seed.fill(0); key.fill(0); plain.fill(0) }
    }
    fun sealInvitation(request: JSONObject): JSONObject = sealInvitation(request.getString("recipientDeviceId"), request.getString("recipientEncryptionKey"), request.getJSONObject("payload"))
    fun openInvitation(envelope: JSONObject): JSONObject {
        require(envelope.keySet() == setOf("v", "ephemeralKey", "nonce", "ciphertext") && envelope.getInt("v") == 1)
        require(envelope.toString().toByteArray().size <= 16384)
        val ephemeral = envelope.getString("ephemeralKey")
        val key = seed("x").let { try { invitationKey(it, ephemeral, deviceId, encryptionKey) } finally { it.fill(0) } }
        try {
            val bytes = HomeCrypto.open(key, JSONObject().put("nonce", envelope.getString("nonce")).put("ciphertext", envelope.getString("ciphertext")), context(deviceId, encryptionKey, ephemeral), 12000)
            return try { JSONObject(bytes.toString(Charsets.UTF_8)) } finally { bytes.fill(0) }
        } finally { key.fill(0) }
    }
    private fun context(id: String, key: String, ephemeral: String): String {
        require(id.matches(Regex("[a-f0-9]{32}")))
        return HomeCrypto.ordered("v" to 1, "recipientDeviceId" to id, "recipientEncryptionKey" to key, "ephemeralKey" to ephemeral)
    }
    private fun invitationKey(seed: ByteArray, peer: String, id: String, recipientKey: String): ByteArray {
        val secret = HomeCrypto.sharedX(seed, peer)
        try { return HomeCrypto.hkdf(secret, HomeCrypto.sha256((id + "\n" + recipientKey).toByteArray()), "MouseFlashInvite:v1".toByteArray()) }
        finally { secret.fill(0) }
    }
    companion object { private val LOCK = Any() }
}
