package black.mouse.home.flash

import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.HomeCrypto
import black.mouse.home.identity.keySet
import org.json.JSONArray
import org.json.JSONObject

/** Purpose-bound request transcripts, byte-compatible with mouse-flash-request-crypto.cjs. */
internal object FlashConnectionProof {
    const val TTL = 300000L
    const val SKEW = 60000L
    private val REQUEST = Regex("[A-Za-z0-9_-]{43}")
    private val DEVICE = Regex("[a-f0-9]{32}")
    private val requestKeys = setOf("v", "requestId", "purpose", "intent", "fromCertificate", "toAccountId", "toDeviceId", "issuedAt", "expiresAt", "invite")
    fun requestId(value: String): String = value.also { require(REQUEST.matches(it)) }
    fun deviceId(value: String): String = value.also { require(DEVICE.matches(it)) }
    fun canonical(value: Any?, depth: Int = 0): String {
        require(depth <= 16)
        return when (value) {
            null, JSONObject.NULL -> "null"
            is String -> quote(value)
            is Boolean -> value.toString()
            is Number -> AccountProof.number(value, -9007199254740991L).toString()
            is JSONObject -> value.keySet().sorted().joinToString(",", "{", "}") { quote(it) + ":" + canonical(value.get(it), depth + 1) }
            is JSONArray -> (0 until value.length()).joinToString(",", "[", "]") { canonical(value.get(it), depth + 1) }
            else -> error("Invalid connection JSON")
        }
    }
    private fun quote(value: String): String = buildString {
        append('"')
        var index = 0
        while (index < value.length) {
            val char = value[index]
            when (char) {
                '"' -> append("\\\""); '\\' -> append("\\\\"); '\b' -> append("\\b"); '\u000c' -> append("\\f")
                '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
                else -> when {
                    char.code < 32 -> append("\\u%04x".format(char.code))
                    Character.isHighSurrogate(char) && index + 1 < value.length && Character.isLowSurrogate(value[index + 1]) -> { append(char); append(value[++index]) }
                    Character.isSurrogate(char) -> append("\\u%04x".format(char.code))
                    else -> append(char)
                }
            }
            index++
        }
        append('"')
    }
    fun unsigned(value: JSONObject, response: Boolean = false): JSONObject {
        val expected = requestKeys + if (response) setOf("requestHash") else emptySet()
        require(value.keySet() == expected || value.keySet() == expected + "signature")
        return JSONObject().also { result -> expected.forEach { result.put(it, value.get(it)) } }
    }
    fun transcript(value: JSONObject, response: Boolean = false): String = HomeCrypto.hash(
        (if (response) "MouseConnectionResponse:v1:" else "MouseConnectionRequest:v1:") + canonical(unsigned(value, response)))
    fun validate(value: JSONObject, response: Boolean = false, now: Long = System.currentTimeMillis()): JSONObject {
        val payload = unsigned(value, response)
        require(AccountProof.number(payload.get("v")) == 1L)
        requestId(payload.getString("requestId")); deviceId(payload.getString("toDeviceId"))
        val purpose = payload.getString("purpose"); val intent = payload.getString("intent")
        require(purpose in setOf("files", "screen") && intent in setOf("send", "receive") && !(purpose == "screen" && intent == "receive"))
        AccountProof.number(payload.get("toAccountId"), 1)
        val issued = AccountProof.number(payload.get("issuedAt")); val expires = AccountProof.number(payload.get("expiresAt"))
        require(issued <= now + SKEW && expires > now && expires > issued && expires - issued <= TTL)
        require(payload.get("fromCertificate") is JSONObject && value.get("signature") is String)
        if (response) require(payload.getString("requestHash").matches(Regex("[a-f0-9]{64}")))
        val hasInvite = if (response) intent == "receive" else intent == "send"
        require(if (hasInvite) payload.get("invite") is String && payload.getString("invite").length in 1..8192 else payload.isNull("invite"))
        require(canonical(payload).toByteArray(Charsets.UTF_8).size <= 12000)
        return payload
    }
    fun policy(value: JSONObject): JSONObject = JSONObject()
        .put("codeOnlyUntil", AccountProof.number(value.get("codeOnlyUntil")))
        .put("declinedTargetCount", AccountProof.number(value.get("declinedTargetCount")))
    fun row(value: JSONObject): JSONObject {
        requestId(value.getString("requestId")); deviceId(value.getString("fromDeviceId")); deviceId(value.getString("recipientDeviceId"))
        require(value.getString("purpose") in setOf("files", "screen") && value.getString("status") in setOf("pending", "accepted", "declined", "cancelled", "expired"))
        AccountProof.number(value.get("fromAccountId"), 1); AccountProof.number(value.get("recipientAccountId"), 1)
        val created = AccountProof.number(value.get("createdAt")); val expires = AccountProof.number(value.get("expiresAt")); val updated = AccountProof.number(value.get("updatedAt"))
        require(expires > created && expires - created <= TTL && updated >= created)
        return value
    }
    fun rowMetadata(value: JSONObject): JSONObject = JSONObject().also { result ->
        listOf("requestId", "purpose", "status", "fromAccountId", "fromDeviceId", "recipientAccountId", "recipientDeviceId", "createdAt", "expiresAt", "updatedAt").forEach { result.put(it, value.get(it)) }
    }
    fun peer(claims: JSONObject): JSONObject = JSONObject().put("accountId", claims.getLong("accountId"))
        .put("deviceId", claims.getString("deviceId")).put("name", claims.getString("name")).put("avatar", JSONObject.NULL)
}
