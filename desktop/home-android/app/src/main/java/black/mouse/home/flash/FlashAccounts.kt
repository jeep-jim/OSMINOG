package black.mouse.home.flash

import android.content.Context
import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.identity.HomeCrypto
import black.mouse.home.identity.keySet
import org.json.JSONArray
import org.json.JSONObject

/** The existing certificate-bound mailbox introduces peers; it never carries files. */
internal class FlashAccounts(private val context: Context, private val repo: HomeAccountRepository, private val signal: SignalClient) {
    private val choices = mutableMapOf<String, JSONObject>()
    private val seen = mutableMapOf<String, Long>()
    private val rates = mutableMapOf<String, Long>()
    private val connections = FlashConnections(context, repo, signal, { snapshot() }, { id, device ->
        val selected = checkNotNull(synchronized(choices) { choices[device]?.let { JSONObject(it.toString()) } }) { "Найдите устройство ещё раз." }
        check(selected.getLong("accountId") == id && selected.getLong("expiresAt") > now()) { "Найдите устройство ещё раз." }
        selected
    }, ::parseInvite)
    private fun now() = System.currentTimeMillis()
    private fun rate(name: String, duration: Long): Boolean = synchronized(rates) {
        if ((rates[name] ?: 0) > now()) false else { rates[name] = now() + duration; true }
    }
    suspend fun snapshot(): JSONObject? {
        repo.initialize()
        val certificate = repo.certificate() ?: return null
        val claims = AccountProof.verifyCertificate(certificate, repo.identity.deviceId)
        require(claims.getString("publicKey") == repo.identity.publicKey && claims.getString("encryptionKey") == repo.identity.encryptionKey)
        return JSONObject().put("accountId", claims.getLong("accountId")).put("deviceId", claims.getString("deviceId"))
            .put("name", claims.getString("name")).put("avatar", JSONObject.NULL).put("certificate", certificate)
    }
    suspend fun lookup(id: Long): JSONObject {
        require(id in 1..9007199254740991L)
        check(snapshot() != null) { "Войдите в Mouse ID, чтобы найти устройство." }
        check(rate("lookup", 2000)) { "Подождите немного перед повторным поиском." }
        val result = repo.request("GET", "/flash/devices/$id")
        val entries = result.getJSONArray("devices"); require(entries.length() <= 32)
        val output = JSONArray(); synchronized(choices) { choices.clear() }
        for (i in 0 until entries.length()) try {
            val entry = entries.getJSONObject(i)
            val certificate = entry.getJSONObject("certificate")
            val c = AccountProof.verifyCertificate(certificate, entry.getString("deviceId"))
            require(c.getLong("accountId") == id)
            if (c.getString("deviceId") == repo.identity.deviceId) continue
            val name = entry.optString("name", "Устройство Mouse").take(100).filter { !it.isISOControl() }
            val capabilities = entry.optJSONArray("capabilities") ?: JSONArray().put("files")
            require(capabilities.length() in 1..2)
            val supported = (0 until capabilities.length()).map { capabilities.getString(it) }
            require(supported.toSet().size == supported.size && supported.all { it in setOf("files", "screen") })
            val record = JSONObject().put("accountId", id).put("deviceId", c.getString("deviceId"))
                .put("name", c.getString("name")).put("deviceName", name).put("avatar", verifiedPhoto(c, result.optJSONObject("account")?.optString("avatar"))).put("certificate", certificate).put("capabilities", JSONArray(supported))
            synchronized(choices) { choices[c.getString("deviceId")] = JSONObject(record.toString()).put("expiresAt", minOf(now() + 90000, c.getLong("expiresAt"))).put("encryptionKey", c.getString("encryptionKey")) }
            output.put(record)
        } catch (_: Exception) { /* Invalid/unpinned device entries never become recipients. */ }
        return JSONObject().put("accountId", id).put("devices", output)
    }
    suspend fun send(input: JSONObject): JSONObject {
        val own = checkNotNull(snapshot()) { "Войдите в Mouse ID." }
        val id = input.getLong("accountId"); val device = input.getString("deviceId")
        check(rate("send", 3000)) { "Приглашение уже отправляется." }
        val target = checkNotNull(synchronized(choices) { choices[device] }) { "Найдите устройство ещё раз." }
        require(target.getLong("accountId") == id && target.getLong("expiresAt") > now())
        val inviteText = input.getString("invite"); val invite = parseInvite(inviteText)
        require(invite.getString("roomId") == signal.hostRoom())
        val issued = now(); val expires = minOf(issued + TTL, invite.getLong("expiresAt"), own.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"), target.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"))
        require(expires > issued)
        val body = JSONObject(HomeCrypto.ordered("v" to 1, "invite" to inviteText, "fromCertificate" to own.getJSONObject("certificate"), "toDeviceId" to device, "issuedAt" to issued, "expiresAt" to expires))
        body.put("signature", repo.identity.sign(invitationHash(body)))
        val envelope = repo.identity.sealInvitation(device, target.getString("encryptionKey"), body)
        return repo.request("POST", "/flash/invitations", JSONObject().put("recipientAccountId", id).put("recipientDeviceId", device).put("envelope", envelope))
            .put("peer", JSONObject().put("accountId", id).put("deviceId", device).put("name", target.getString("name")).put("avatar", JSONObject.NULL))
    }
    suspend fun presence(): JSONObject {
        if (!rate("presence", 30000) || snapshot() == null) return JSONObject().put("ok", true).put("listening", false)
        return repo.request("PUT", "/flash/presence", JSONObject().put("capabilities", JSONArray().put("files")))
    }
    suspend fun requestCreate(input: JSONObject) = connections.create(input)
    suspend fun requests() = connections.list()
    suspend fun requestDecision(input: JSONObject, purpose: String? = null) = connections.decision(input, purpose)
    suspend fun requestCancel(input: JSONObject) = connections.cancel(input)
    suspend fun requestPolicy() = connections.policy()
    suspend fun requestBind(input: JSONObject, room: String, peer: JSONObject, purpose: String) = connections.bindSession(input, room, peer, purpose)
    suspend fun incoming(): JSONObject {
        val output = JSONArray()
        if (!rate("incoming", 3000) || snapshot() == null) return JSONObject().put("invitations", output)
        val messages = repo.request("GET", "/flash/invitations").getJSONArray("invitations"); require(messages.length() <= 10)
        synchronized(seen) { seen.entries.removeAll { it.value <= now() } }
        for (i in 0 until messages.length()) try {
            val entry = messages.getJSONObject(i); val envelope = entry.getJSONObject("envelope")
            require(entry.getLong("expiresAt") in (now() + 1)..(now() + TTL + 60000))
            val hash = HomeCrypto.hash(HomeCrypto.json(envelope))
            require(envelope.toString().toByteArray().size <= 16384 && synchronized(seen) { !seen.containsKey(hash) && seen.size < 128 })
            val payload = repo.identity.openInvitation(envelope)
            require(payload.keySet() == setOf("v", "invite", "fromCertificate", "toDeviceId", "issuedAt", "expiresAt", "signature") && payload.getInt("v") == 1)
            val issued = payload.getLong("issuedAt"); val expires = payload.getLong("expiresAt")
            require(payload.getString("toDeviceId") == repo.identity.deviceId && issued <= now() + 60000 && expires > now() && expires > issued && expires - issued <= TTL)
            val c = AccountProof.verifyCertificate(payload.getJSONObject("fromCertificate"), entry.getString("fromDeviceId"))
            require(c.getLong("accountId") == entry.getLong("fromAccountId") && c.getString("deviceId") != repo.identity.deviceId)
            repo.identity.verify(JSONObject().put("deviceId", c.getString("deviceId")).put("name", "Mouse").put("publicKey", c.getString("publicKey")), invitationHash(payload), payload.getString("signature"))
            parseInvite(payload.getString("invite"))
            synchronized(seen) { seen[hash] = expires }
            output.put(JSONObject().put("invitationId", entry.getString("invitationId")).put("invite", payload.getString("invite")).put("expiresAt", expires)
                .put("peer", JSONObject().put("accountId", c.getLong("accountId")).put("deviceId", c.getString("deviceId")).put("name", c.getString("name")).put("avatar", JSONObject.NULL)))
        } catch (_: Exception) { /* Consumed malformed or expired mail grants no capability. */ }
        return JSONObject().put("invitations", output)
    }
    private fun verifiedPhoto(c: JSONObject, value: String?): Any {
        if (value == null || c.isNull("avatarHash") || !value.startsWith("data:image/png;base64,")) return JSONObject.NULL
        return try {
            val bytes = HomeCrypto.un64(value.substringAfter(','), max = 512 * 1024)
            val header = java.nio.ByteBuffer.wrap(bytes)
            require(bytes.size >= 33 && header.getLong(0) == -8552249625308161526L)
            require(header.getInt(8) == 13 && header.getInt(12) == 0x49484452)
            require(header.getInt(16) in 1..256 && header.getInt(20) in 1..256)
            require(HomeCrypto.hex(HomeCrypto.sha256(bytes)) == c.getString("avatarHash"))
            value
        } catch (_: Exception) { JSONObject.NULL }
    }
    suspend fun verifyPeer(certificate: JSONObject, identity: JSONObject): JSONObject {
        val device = AccountProof.identityJson(identity)
        val c = AccountProof.verifyCertificate(certificate, device.getString("deviceId"))
        require(c.getString("publicKey") == device.getString("publicKey"))
        val id = c.getLong("accountId")
        val photo = when {
            c.isNull("avatarHash") || repo.state.value.accountId == null -> null
            id == repo.state.value.accountId -> repo.state.value.avatar
            else -> try {
                kotlinx.coroutines.withTimeoutOrNull(3000L) {
                    repo.request("GET", "/flash/devices/$id").optJSONObject("account")?.optString("avatar")
                }
            } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null }
        }
        return JSONObject().put("accountId", c.getLong("accountId")).put("deviceId", c.getString("deviceId")).put("name", c.getString("name")).put("avatar", verifiedPhoto(c, photo))
    }
    private fun contactPrefs() = context.getSharedPreferences("flash-contacts-" + (repo.state.value.accountId ?: "guest"), Context.MODE_PRIVATE)
    fun contacts(): JSONArray = try { JSONArray(contactPrefs().getString("contacts", "[]")) } catch (_: Exception) { JSONArray() }
    @Synchronized
    fun removeContact(id: Long, deviceId: String? = null): JSONObject {
        val old = contacts()
        val next = JSONArray()
        for (i in 0 until old.length()) {
            val row = old.getJSONObject(i)
            if (row.optLong("accountId") != id || (deviceId != null && row.optString("deviceId") != deviceId)) next.put(row)
        }
        check(contactPrefs().edit().putString("contacts", next.toString()).commit())
        return JSONObject().put("ok", true)
    }
    @Synchronized
    fun remember(peer: JSONObject) {
        if (repo.state.value.accountId == null) return
        val old = contacts()
        val next = JSONArray().put(peer)
        for (i in 0 until old.length()) {
            if (next.length() >= 100) break
            val row = old.getJSONObject(i)
            if (row.optLong("accountId") != peer.getLong("accountId") ||
                row.optString("deviceId") != peer.getString("deviceId")) next.put(row)
        }
        check(contactPrefs().edit().putString("contacts", next.toString()).commit())
    }
    private fun invitationHash(value: JSONObject): String = HomeCrypto.hash("MouseFlashAccountInvite:v1:" + HomeCrypto.ordered("v" to 1, "invite" to value.getString("invite"), "fromCertificate" to value.getJSONObject("fromCertificate"), "toDeviceId" to value.getString("toDeviceId"), "issuedAt" to value.getLong("issuedAt"), "expiresAt" to value.getLong("expiresAt")))
    fun parseInvite(text: String): JSONObject {
        require(text.length <= 8192 && text.startsWith("mouse-flash://join#"))
        val bytes = Wire.un64(text.substringAfter('#'), 1, 6144)
        val map = Wire.parse(Wire.utf8(bytes), 6144); Wire.keys(map, "v", "broker", "roomId", "joinToken", "expiresAt", "secret", "attemptId")
        require(Wire.integer(map["v"]) == 1L && map["broker"] == signal.origin())
        for (key in listOf("roomId", "attemptId")) Wire.un64(map[key], 16, 16)
        for (key in listOf("joinToken", "secret")) Wire.un64(map[key], 32, 32)
        require(Wire.integer(map["expiresAt"]) in (now() + 1)..(now() + 1800000 + 60000))
        return JSONObject(Wire.json(map))
    }
    companion object {
        private const val TTL = 300000L
        fun invalidateRequests() = FlashConnections.invalidate()
    }
}
