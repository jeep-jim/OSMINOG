package black.mouse.home.identity

import org.json.JSONObject
import java.text.Normalizer

object AccountProof {
    const val SERVER_ORIGIN = "https://mouse.black"
    const val SERVER_PUBLIC_KEY = "MCowBQYDK2VwAyEAO8rQW1FjIamh9U92KeX5nofRoxyyFtr8SgzUs9K4GxA="
    val issuerKeyId: String get() = HomeCrypto.hex(HomeCrypto.sha256(HomeCrypto.un64(SERVER_PUBLIC_KEY, 44)))
    private val tokenRegex = Regex("[A-Za-z0-9_-]{43}")
    fun token(value: String): String { require(tokenRegex.matches(value)); require(HomeCrypto.b64url(java.util.Base64.getUrlDecoder().decode(value)) == value); return value }
    fun number(value: Any, min: Long = 0): Long {
        require(value is Number && value.toDouble().isFinite() && value.toDouble() == value.toLong().toDouble() && value.toLong() in min..9007199254740991L)
        return value.toLong()
    }
    fun name(value: String): String = Normalizer.normalize(value.trim(), Normalizer.Form.NFC).also {
        require(it.isNotBlank() && it.codePointCount(0, it.length) <= 80 && it.toByteArray().size <= 320)
        require(!Regex("[\\u0000-\\u001f\\u007f-\\u009f\\u202a-\\u202e\\u2066-\\u2069]").containsMatchIn(it))
    }
    fun identityJson(value: JSONObject): JSONObject {
        require(value.keySet() == setOf("deviceId", "name", "publicKey"))
        val key = value.getString("publicKey"); HomeCrypto.rawPublic(key)
        val id = HomeCrypto.hex(HomeCrypto.sha256(HomeCrypto.un64(key, 44))).take(32)
        require(id == value.getString("deviceId"))
        val label = value.getString("name"); require(label.isNotBlank() && label.toByteArray().size <= 256 && !Regex("[\\p{Cntrl}]").containsMatchIn(label))
        return JSONObject().put("deviceId", id).put("name", label).put("publicKey", key)
    }
    fun challengeHash(value: JSONObject, action: String, device: DeviceIdentity, id: Long?, profile: JSONObject?, registrationId: String?, now: Long): String =
        challengeHash(value, action, device.identity(), device.encryptionKey, id, profile, registrationId, now)
    internal fun challengeHash(value: JSONObject, action: String, expectedIdentity: JSONObject, expectedEncryptionKey: String, id: Long?, profile: JSONObject?, registrationId: String?, now: Long): String {
        val required = setOf("v", "challengeId", "action", "registryId", "issuerKeyId", "identity", "encryptionKey", "accountId", "registrationId", "profile", "issuedAt", "expiresAt")
        require(value.keySet().containsAll(required) && (value.keySet() - required - "transcriptHash").isEmpty())
        require(number(value.get("v")) == 2L && value.getString("action") == action && value.getString("issuerKeyId") == issuerKeyId)
        val identity = identityJson(value.getJSONObject("identity")); val own = identityJson(expectedIdentity)
        require(identity.keySet().all { identity.getString(it) == own.getString(it) })
        require(value.getString("encryptionKey") == expectedEncryptionKey); HomeCrypto.rawPublic(expectedEncryptionKey, true)
        require(if (id == null) value.isNull("accountId") else number(value.get("accountId"), 1) == id)
        require(if (registrationId == null) value.isNull("registrationId") else value.getString("registrationId") == registrationId)
        require(if (profile == null) value.isNull("profile") else value.getJSONObject("profile").keySet() == setOf("name", "avatarHash") && value.getJSONObject("profile").getString("name") == profile.getString("name") && value.getJSONObject("profile").isNull("avatarHash"))
        val issued = number(value.get("issuedAt")); val expires = number(value.get("expiresAt"))
        require(expires > now && issued <= now + 60000 && expires > issued && expires - issued <= 300000)
        val canonical = HomeCrypto.ordered("v" to 2, "challengeId" to token(value.getString("challengeId")), "action" to action,
            "registryId" to token(value.getString("registryId")), "issuerKeyId" to issuerKeyId, "identity" to linkedMapOf("deviceId" to identity.getString("deviceId"), "name" to identity.getString("name"), "publicKey" to identity.getString("publicKey")),
            "encryptionKey" to expectedEncryptionKey, "accountId" to id, "registrationId" to registrationId,
            "profile" to profile?.let { linkedMapOf("name" to it.getString("name"), "avatarHash" to null) }, "issuedAt" to issued, "expiresAt" to expires)
        val hash = HomeCrypto.hash("MouseAccountChallenge:v2:" + canonical)
        require(!value.has("transcriptHash") || value.getString("transcriptHash") == hash)
        return hash
    }
    fun verifyCertificate(certificate: JSONObject, expectedDeviceId: String? = null, now: Long = System.currentTimeMillis(), allowExpired: Boolean = false): JSONObject {
        require(certificate.keySet() == setOf("claims", "signature"))
        val c = certificate.getJSONObject("claims")
        require(c.keySet() == setOf("v", "issuerKeyId", "registryId", "accountId", "deviceId", "publicKey", "encryptionKey", "name", "avatarHash", "issuedAt", "expiresAt"))
        require(number(c.get("v")) == 2L && c.getString("issuerKeyId") == issuerKeyId)
        val key = c.getString("publicKey"); HomeCrypto.rawPublic(key); HomeCrypto.rawPublic(c.getString("encryptionKey"), true)
        val deviceId = HomeCrypto.hex(HomeCrypto.sha256(HomeCrypto.un64(key, 44))).take(32)
        require(deviceId == c.getString("deviceId") && (expectedDeviceId == null || deviceId == expectedDeviceId))
        val accountId = number(c.get("accountId"), 1); val name = name(c.getString("name")); require(name == c.getString("name"))
        val avatarHash = if (c.isNull("avatarHash")) null else c.getString("avatarHash").also { require(it.matches(Regex("[a-f0-9]{64}"))) }
        val issued = number(c.get("issuedAt")); val expires = number(c.get("expiresAt"))
        require(issued <= now + 60000 && expires > issued && expires - issued <= 86400000 && (allowExpired || expires > now))
        val canonical = HomeCrypto.ordered("v" to 2, "issuerKeyId" to issuerKeyId, "registryId" to token(c.getString("registryId")),
            "accountId" to accountId, "deviceId" to deviceId, "publicKey" to key, "encryptionKey" to c.getString("encryptionKey"),
            "name" to name, "avatarHash" to avatarHash, "issuedAt" to issued, "expiresAt" to expires)
        require(HomeCrypto.verify(SERVER_PUBLIC_KEY, ("MouseAccountCertificate:v2:" + canonical).toByteArray(Charsets.UTF_8), certificate.getString("signature"))) { "Подпись Mouse ID не подтверждена" }
        return JSONObject(canonical)
    }
    fun verifyOwn(value: JSONObject, identity: DeviceIdentity, now: Long = System.currentTimeMillis(), allowExpired: Boolean = false): JSONObject {
        val c = verifyCertificate(value.getJSONObject("certificate"), identity.deviceId, now, allowExpired)
        val account = value.getJSONObject("account")
        require(account.keySet() == setOf("id", "name", "avatar"))
        require(c.getString("publicKey") == identity.publicKey && c.getString("encryptionKey") == identity.encryptionKey)
        require(number(account.get("id"), 1) == c.getLong("accountId") && account.getString("name") == c.getString("name"))
        val hash = if (account.isNull("avatar")) null else {
            val avatar = account.getString("avatar"); require(avatar.startsWith("data:image/png;base64,"))
            val bytes = HomeCrypto.un64(avatar.substringAfter(','), max = 512 * 1024)
            require(bytes.size >= 33 && bytes.take(8).toByteArray().contentEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10)))
            val header = java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.BIG_ENDIAN)
            require(header.getInt(8) == 13 && header.getInt(12) == 0x49484452 && header.getInt(16) in 1..256 && header.getInt(20) in 1..256)
            HomeCrypto.hex(HomeCrypto.sha256(bytes))
        }
        require(if (hash == null) c.isNull("avatarHash") else c.getString("avatarHash") == hash)
        return c
    }
}
