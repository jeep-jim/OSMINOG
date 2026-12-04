package black.mouse.home.flash

import android.content.Context
import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.identity.HomeCrypto
import black.mouse.home.identity.SecureLocalStore
import black.mouse.home.identity.keySet
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicLong

/** Authenticated requests introduce a peer; only the separately confirmed RTC session can share data. */
internal class FlashConnections(
    private val context: Context,
    private val repo: HomeAccountRepository,
    private val signal: SignalClient,
    private val snapshot: suspend () -> JSONObject?,
    private val choice: (Long, String) -> JSONObject,
    private val parseInvite: (String) -> JSONObject
) {
    private val operations = MUTATIONS
    private data class Verified(val payload: JSONObject, val claims: JSONObject)
    private fun now() = System.currentTimeMillis()
    private suspend fun own(): JSONObject = checkNotNull(snapshot()) { "Войдите в Mouse ID для подключения по ID." }.also(::live)
    private fun live(own: JSONObject) {
        check(context.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE).getString("profile", null) == "account-${own.getLong("accountId")}" &&
            repo.state.value.accountId == own.getLong("accountId") && repo.certificate() != null) { "Подключение закрыто после смены Дома." }
    }
    private fun namespace(own: JSONObject) = "connection-requests-v1-${own.getLong("accountId")}-${own.getString("deviceId")}"
    private fun readRecords(own: JSONObject): MutableMap<String, JSONObject> = synchronized(JOURNAL_LOCK) {
        val value = SecureLocalStore(context, namespace(own)).readJson("requests.json", JOURNAL_LIMIT) ?: return@synchronized linkedMapOf()
        require(value.keySet() == setOf("v", "accountId", "deviceId", "records") && value.getInt("v") == 1 &&
            value.getLong("accountId") == own.getLong("accountId") && value.getString("deviceId") == own.getString("deviceId"))
        val records = value.getJSONArray("records"); require(records.length() <= MAX_RECORDS)
        val result = linkedMapOf<String, JSONObject>()
        for (index in 0 until records.length()) {
            val record = records.getJSONObject(index); val request = record.getJSONObject("request")
            val id = FlashConnectionProof.requestId(request.getString("requestId"))
            require(record.getString("kind") in setOf("incoming", "outgoing"))
            if (AccountProof.number(request.get("expiresAt")) > now()) require(result.put(id, record) == null)
        }
        result
    }
    private fun put(own: JSONObject, record: JSONObject) = synchronized(JOURNAL_LOCK) {
        live(own)
        val records = readRecords(own)
        records[FlashConnectionProof.requestId(record.getJSONObject("request").getString("requestId"))] = JSONObject(record.toString())
        check(records.size <= MAX_RECORDS) { "Слишком много активных запросов. Дождитесь ответа или отмените прежний запрос." }
        val value = JSONObject().put("v", 1).put("accountId", own.getLong("accountId")).put("deviceId", own.getString("deviceId"))
            .put("records", JSONArray(records.values.toList()))
        require(value.toString().toByteArray(Charsets.UTF_8).size <= JOURNAL_LIMIT)
        // AndroidKeyStore AES-GCM and AtomicFile: no invitation secret is stored as plaintext.
        SecureLocalStore(context, namespace(own)).writeJson("requests.json", value)
    }
    private fun bind(row: JSONObject, request: JSONObject, own: JSONObject, incoming: Boolean) {
        FlashConnectionProof.row(row)
        require(row.getString("requestId") == request.getString("requestId") && row.getString("purpose") == request.getString("purpose"))
        require(row.getLong("createdAt") <= request.getLong("issuedAt") + FlashConnectionProof.SKEW && request.getLong("issuedAt") <= row.getLong("createdAt") + FlashConnectionProof.SKEW)
        val claims = request.getJSONObject("fromCertificate").getJSONObject("claims")
        require(row.getLong("fromAccountId") == claims.getLong("accountId") && row.getString("fromDeviceId") == claims.getString("deviceId") &&
            row.getLong("recipientAccountId") == request.getLong("toAccountId") && row.getString("recipientDeviceId") == request.getString("toDeviceId"))
        require(if (incoming) row.getLong("recipientAccountId") == own.getLong("accountId") && row.getString("recipientDeviceId") == own.getString("deviceId")
            else row.getLong("fromAccountId") == own.getLong("accountId") && row.getString("fromDeviceId") == own.getString("deviceId"))
    }
    private fun invitation(text: String, owned: Boolean = false, expiresAt: Long = 0): JSONObject {
        val invite = parseInvite(text)
        require(invite.getLong("expiresAt") >= expiresAt)
        if (owned) check(invite.getString("roomId") == signal.hostRoom()) { "Приглашение не относится к открытому подключению." }
        return invite
    }
    private fun verified(value: JSONObject, own: JSONObject, response: Boolean = false, original: JSONObject? = null, recipient: JSONObject = own): Verified {
        val payload = FlashConnectionProof.validate(value, response)
        val claims = AccountProof.verifyCertificate(payload.getJSONObject("fromCertificate"))
        live(own)
        require(payload.getLong("expiresAt") <= claims.getLong("expiresAt"))
        repo.identity.verify(JSONObject().put("deviceId", claims.getString("deviceId")).put("name", claims.getString("name")).put("publicKey", claims.getString("publicKey")),
            FlashConnectionProof.transcript(value, response), value.getString("signature"))
        require(payload.getLong("toAccountId") == recipient.getLong("accountId") && payload.getString("toDeviceId") == recipient.getString("deviceId") &&
            payload.getLong("expiresAt") <= recipient.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"))
        if (!payload.isNull("invite")) invitation(payload.getString("invite"), expiresAt = payload.getLong("expiresAt"))
        if (response) {
            val request = requireNotNull(original)
            require(payload.getString("requestId") == request.getString("requestId") && payload.getString("purpose") == request.getString("purpose") &&
                payload.getString("intent") == request.getString("intent") && payload.getString("requestHash") == FlashConnectionProof.transcript(request) &&
                claims.getLong("accountId") == request.getLong("toAccountId") && claims.getString("deviceId") == request.getString("toDeviceId") &&
                payload.getLong("expiresAt") <= request.getLong("expiresAt"))
        }
        return Verified(payload, claims)
    }
    private fun outgoing(record: JSONObject?, own: JSONObject): JSONObject {
        val saved = checkNotNull(record) { "Исходный запрос подключения не найден." }
        require(saved.getString("kind") == "outgoing")
        val request = saved.getJSONObject("request"); FlashConnectionProof.validate(request)
        val claims = AccountProof.verifyCertificate(request.getJSONObject("fromCertificate"), own.getString("deviceId"))
        require(claims.getLong("accountId") == own.getLong("accountId") && claims.getString("publicKey") == repo.identity.publicKey &&
            claims.getString("encryptionKey") == repo.identity.encryptionKey && request.getLong("expiresAt") <= claims.getLong("expiresAt"))
        repo.identity.verify(repo.identity.identity(), FlashConnectionProof.transcript(request), request.getString("signature"))
        return saved
    }
    private suspend fun fetch(own: JSONObject): JSONObject = FETCH_LOCK.withLock {
        val key = namespace(own)
        repeat(2) {
            live(own)
            val revision = REVISION.get(); val cached = CACHE[key]
            if (cached != null && cached.revision == revision && now() - cached.at in 0..2000) return@withLock JSONObject(cached.raw)
            val value = repo.request("GET", "/connections/requests")
            live(own)
            require(value.getJSONArray("incoming").length() <= 64 && value.getJSONArray("outgoing").length() <= 64)
            AccountProof.number(value.get("serverTime")); FlashConnectionProof.policy(value.getJSONObject("policy"))
            if (REVISION.get() == revision) {
                CACHE[key] = Cached(now(), revision, value.toString()); return@withLock value
            }
            // A concurrent decision or profile change invalidates the read as well as the cache.
        }
        error("Список запросов изменился. Обновите его ещё раз.")
    }
    suspend fun policy(): JSONObject { val own = own(); return FlashConnectionProof.policy(fetch(own).getJSONObject("policy")) }
    suspend fun list(): JSONObject {
        val own = own(); val value = fetch(own); val records = readRecords(own); val incoming = JSONArray(); val outgoingRows = JSONArray()
        val inbox = value.getJSONArray("incoming")
        for (index in 0 until inbox.length()) {
            var persisting = false
            try {
                val item = FlashConnectionProof.row(inbox.getJSONObject(index))
                if (item.getString("status") != "pending" || item.getLong("expiresAt") <= now()) continue
                val envelope = item.getJSONObject("envelope"); require(envelope.toString().toByteArray().size <= 16384)
                val request = repo.identity.openInvitation(envelope); val verified = verified(request, own); bind(item, request, own, incoming = true)
                val id = item.getString("requestId"); val previous = records[id]
                if (previous != null) require(previous.getString("kind") == "incoming" && FlashConnectionProof.transcript(previous.getJSONObject("request")) == FlashConnectionProof.transcript(request))
                val record = previous ?: JSONObject().put("kind", "incoming").put("request", request).put("row", FlashConnectionProof.rowMetadata(item))
                if (previous == null) { persisting = true; put(own, record); records[id] = record }
                incoming.put(JSONObject().put("requestId", id).put("purpose", request.getString("purpose")).put("intent", request.getString("intent"))
                    .put("expiresAt", minOf(request.getLong("expiresAt"), item.getLong("expiresAt"))).put("peer", FlashConnectionProof.peer(verified.claims))
                    .apply { if (!request.isNull("invite")) put("invite", request.getString("invite")) })
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (persisting) throw error /* Unverified mail is never exposed as an invitation. */ }
        }
        val sent = value.getJSONArray("outgoing")
        for (index in 0 until sent.length()) {
            var persisting = false
            try {
                val item = FlashConnectionProof.row(sent.getJSONObject(index)); val record = outgoing(records[item.getString("requestId")], own)
                val request = record.getJSONObject("request"); bind(item, request, own, incoming = false)
                val target = AccountProof.verifyCertificate(record.getJSONObject("targetCertificate"), request.getString("toDeviceId"))
                require(target.getLong("accountId") == request.getLong("toAccountId"))
                var responseInvite: String? = null
                var acceptedResponse: JSONObject? = null
                if (item.getString("status") == "accepted") {
                    val envelope = item.getJSONObject("responseEnvelope"); require(envelope.toString().toByteArray().size <= 16384)
                    acceptedResponse = repo.identity.openInvitation(envelope)
                    val response = verified(acceptedResponse, own, response = true, original = request)
                    if (!response.payload.isNull("invite")) responseInvite = response.payload.getString("invite")
                }
                if (record.optString("serverStatus") != item.getString("status") || (acceptedResponse != null && !record.has("acceptedResponse"))) {
                    persisting = true; record.put("serverStatus", item.getString("status"))
                    if (acceptedResponse != null) record.put("acceptedResponse", acceptedResponse)
                    put(own, record)
                }
                outgoingRows.put(JSONObject().put("requestId", item.getString("requestId")).put("status", item.getString("status"))
                    .put("purpose", request.getString("purpose")).put("intent", request.getString("intent"))
                    .put("expiresAt", minOf(request.getLong("expiresAt"), item.getLong("expiresAt"))).put("peer", FlashConnectionProof.peer(target))
                    .apply { if (responseInvite != null) put("responseInvite", responseInvite) })
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (persisting) throw error /* A server 'accepted' flag is not signed peer consent. */ }
        }
        live(own)
        return JSONObject().put("incoming", incoming).put("outgoing", outgoingRows).put("policy", FlashConnectionProof.policy(value.getJSONObject("policy")))
    }
    suspend fun create(input: JSONObject): JSONObject = operations.withLock {
        require(input.keySet().containsAll(setOf("accountId", "deviceId", "purpose", "intent")) && (input.keySet() - setOf("accountId", "deviceId", "purpose", "intent", "invite")).isEmpty())
        val id = AccountProof.number(input.get("accountId"), 1); val device = FlashConnectionProof.deviceId(input.getString("deviceId"))
        val purpose = input.getString("purpose"); val intent = input.getString("intent")
        require(purpose in setOf("files", "screen") && intent in setOf("send", "receive") && !(purpose == "screen" && intent == "receive"))
        val own = own(); val target = choice(id, device)
        require(target.getJSONArray("capabilities").let { values -> (0 until values.length()).any { values.getString(it) == purpose } })
        val invite = if (intent == "send") input.getString("invite") else null
        require(intent == "send" || !input.has("invite") || input.isNull("invite"))
        val parsed = invite?.let { invitation(it, owned = true) }; val issued = now()
        val expires = minOf(issued + FlashConnectionProof.TTL, own.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"),
            target.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"), parsed?.getLong("expiresAt") ?: Long.MAX_VALUE)
        require(expires > issued)
        var record = readRecords(own).values.firstOrNull { saved ->
            runCatching {
                val request = saved.getJSONObject("request")
                saved.getString("kind") == "outgoing" && saved.optString("serverStatus", "pending") == "pending" && request.getLong("toAccountId") == id &&
                    request.getString("toDeviceId") == device && request.getString("purpose") == purpose && request.getString("intent") == intent &&
                    (if (request.isNull("invite")) null else request.getString("invite")) == invite && outgoing(saved, own) === saved
            }.getOrDefault(false)
        }
        if (record == null) {
            val request = JSONObject().put("v", 1).put("requestId", HomeCrypto.b64url(HomeCrypto.randomBytes(32))).put("purpose", purpose).put("intent", intent)
                .put("fromCertificate", own.getJSONObject("certificate")).put("toAccountId", id).put("toDeviceId", device).put("issuedAt", issued).put("expiresAt", expires)
                .put("invite", invite ?: JSONObject.NULL)
            request.put("signature", repo.identity.sign(FlashConnectionProof.transcript(request)))
            record = JSONObject().put("kind", "outgoing").put("request", request).put("targetCertificate", target.getJSONObject("certificate"))
                .put("envelope", repo.identity.sealInvitation(device, target.getString("encryptionKey"), request))
            put(own, record); live(own)
        }
        val saved = requireNotNull(record); val request = saved.getJSONObject("request")
        invalidate()
        val value = repo.request("POST", "/connections/requests", JSONObject().put("requestId", request.getString("requestId"))
            .put("recipientAccountId", id).put("recipientDeviceId", device).put("purpose", purpose).put("envelope", saved.getJSONObject("envelope")))
        invalidate(); live(own); AccountProof.number(value.get("serverTime")); val row = value.getJSONObject("request"); bind(row, request, own, incoming = false)
        if (row.getString("status") == "accepted") {
            val response = repo.identity.openInvitation(row.getJSONObject("responseEnvelope"))
            verified(response, own, response = true, original = request); saved.put("acceptedResponse", response)
        }
        saved.put("serverStatus", row.getString("status")); put(own, saved)
        return@withLock JSONObject().put("requestId", request.getString("requestId")).put("status", row.getString("status"))
            .put("expiresAt", minOf(request.getLong("expiresAt"), row.getLong("expiresAt"))).put("peer", FlashConnectionProof.peer(target.getJSONObject("certificate").getJSONObject("claims")))
            .put("policy", FlashConnectionProof.policy(value.getJSONObject("policy")))
    }
    suspend fun decision(input: JSONObject, allowedPurpose: String? = null): JSONObject = operations.withLock {
        require(input.keySet().containsAll(setOf("requestId", "decision")) && (input.keySet() - setOf("requestId", "decision", "invite")).isEmpty())
        val id = FlashConnectionProof.requestId(input.getString("requestId")); val decision = input.getString("decision")
        require(decision == "accept" || decision == "decline")
        val own = own(); var record = readRecords(own)[id]
        if (record == null) { list(); record = readRecords(own)[id] }
        var saved = checkNotNull(record) { "Запрос истёк. Попросите новое приглашение." }
        require(saved.getString("kind") == "incoming")
        val request = saved.getJSONObject("request"); val verified = verified(request, own); bind(saved.getJSONObject("row"), request, own, incoming = true)
        if (decision == "accept" && allowedPurpose != null) check(request.getString("purpose") == allowedPurpose) { "Откройте нужное окно подключения." }
        if (saved.has("decision")) {
            require(saved.getString("decision") == decision)
            val previous = saved.getJSONObject("response")
            require((if (previous.isNull("invite")) null else previous.getString("invite")) == (if (input.isNull("invite")) null else input.getString("invite")))
        } else {
            saved = JSONObject(saved.toString()).put("decision", decision)
            if (decision == "accept") {
                val invite = if (request.getString("intent") == "receive") input.getString("invite") else null
                require(request.getString("intent") == "receive" || !input.has("invite") || input.isNull("invite"))
                val parsed = invite?.let { invitation(it, owned = true) }; val issued = now()
                val expires = minOf(request.getLong("expiresAt"), own.getJSONObject("certificate").getJSONObject("claims").getLong("expiresAt"), verified.claims.getLong("expiresAt"), parsed?.getLong("expiresAt") ?: Long.MAX_VALUE)
                require(expires > issued)
                val response = JSONObject().put("v", 1).put("requestId", id).put("purpose", request.getString("purpose")).put("intent", request.getString("intent"))
                    .put("fromCertificate", own.getJSONObject("certificate")).put("toAccountId", verified.claims.getLong("accountId")).put("toDeviceId", verified.claims.getString("deviceId"))
                    .put("requestHash", FlashConnectionProof.transcript(request)).put("issuedAt", issued).put("expiresAt", expires).put("invite", invite ?: JSONObject.NULL)
                response.put("signature", repo.identity.sign(FlashConnectionProof.transcript(response, true)))
                saved.put("response", response).put("responseEnvelope", repo.identity.sealInvitation(verified.claims.getString("deviceId"), verified.claims.getString("encryptionKey"), response))
            } else {
                require(!input.has("invite") || input.isNull("invite"))
                saved.put("response", JSONObject().put("invite", JSONObject.NULL))
            }
            put(own, saved); live(own)
        }
        invalidate()
        val value = repo.request("POST", "/connections/requests/$id/decision", JSONObject().put("decision", decision)
            .apply { if (saved.has("responseEnvelope")) put("responseEnvelope", saved.getJSONObject("responseEnvelope")) })
        invalidate(); live(own); AccountProof.number(value.get("serverTime")); bind(value.getJSONObject("request"), request, own, incoming = true)
        saved.put("serverStatus", value.getJSONObject("request").getString("status")); put(own, saved)
        return@withLock JSONObject().put("requestId", id).put("status", value.getJSONObject("request").getString("status")).put("policy", FlashConnectionProof.policy(value.getJSONObject("policy")))
    }
    suspend fun cancel(input: JSONObject): JSONObject = operations.withLock {
        require(input.keySet() == setOf("requestId")); val id = FlashConnectionProof.requestId(input.getString("requestId"))
        val own = own(); val record = outgoing(readRecords(own)[id], own)
        invalidate(); val value = repo.request("POST", "/connections/requests/$id/cancel", JSONObject()); invalidate(); live(own)
        AccountProof.number(value.get("serverTime")); bind(value.getJSONObject("request"), record.getJSONObject("request"), own, incoming = false)
        return@withLock JSONObject().put("requestId", id).put("status", value.getJSONObject("request").getString("status")).put("policy", FlashConnectionProof.policy(value.getJSONObject("policy")))
    }
    suspend fun bindSession(input: JSONObject, room: String, provenPeer: JSONObject, purpose: String): JSONObject = operations.withLock {
        require(input.keySet() == setOf("requestId", "peerDeviceId", "transcriptHash"))
        val id = FlashConnectionProof.requestId(input.getString("requestId"))
        val peerId = FlashConnectionProof.deviceId(input.getString("peerDeviceId")); Wire.hash(input.getString("transcriptHash"))
        val own = own(); var record = checkNotNull(readRecords(own)[id]) { "Исходный запрос подключения не найден." }
        val request = record.getJSONObject("request"); val peer: JSONObject; val invite: String
        if (record.getString("kind") == "outgoing") {
            outgoing(record, own)
            if (record.optString("serverStatus") != "accepted" || !record.has("acceptedResponse")) {
                val result = repo.request("GET", "/connections/requests/$id"); live(own)
                val row = result.getJSONObject("request"); bind(row, request, own, incoming = false)
                check(row.getString("status") == "accepted" && row.has("responseEnvelope")) { "Собеседник ещё не принял запрос." }
                val response = repo.identity.openInvitation(row.getJSONObject("responseEnvelope"))
                verified(response, own, response = true, original = request)
                record = JSONObject(record.toString()).put("serverStatus", "accepted").put("acceptedResponse", response); put(own, record)
            }
            val accepted = verified(record.getJSONObject("acceptedResponse"), own, response = true, original = request)
            peer = accepted.claims
            invite = if (request.getString("intent") == "receive") accepted.payload.getString("invite") else request.getString("invite")
        } else {
            check(record.getString("kind") == "incoming" && record.optString("decision") == "accept" && record.has("response")) { "Сначала примите запрос подключения." }
            val original = verified(request, own); peer = original.claims
            val recipient = JSONObject().put("accountId", peer.getLong("accountId")).put("deviceId", peer.getString("deviceId")).put("certificate", request.getJSONObject("fromCertificate"))
            verified(record.getJSONObject("response"), own, response = true, original = request, recipient = recipient)
            if (record.optString("serverStatus") != "accepted") {
                val result = repo.request("GET", "/connections/requests/$id"); live(own)
                val row = result.getJSONObject("request"); bind(row, request, own, incoming = true)
                check(row.getString("status") == "accepted") { "Подтверждение запроса ещё не сохранено." }
                record = JSONObject(record.toString()).put("serverStatus", "accepted"); put(own, record)
            }
            invite = if (request.getString("intent") == "receive") record.getJSONObject("response").getString("invite") else request.getString("invite")
        }
        require(request.getString("purpose") == purpose && peer.getString("deviceId") == peerId &&
            peer.getString("publicKey") == provenPeer.getString("publicKey") && peer.getLong("accountId") == provenPeer.getLong("accountId"))
        val expiry = minOf(request.getLong("expiresAt"), record.optJSONObject("response")?.optLong("expiresAt", Long.MAX_VALUE) ?: Long.MAX_VALUE,
            record.optJSONObject("acceptedResponse")?.getLong("expiresAt") ?: Long.MAX_VALUE)
        require(invitation(invite, expiresAt = expiry).getString("roomId") == room)
        live(own); JSONObject().put("ok", true)
    }

    companion object {
        private const val MAX_RECORDS = 64
        private const val JOURNAL_LIMIT = 2 * 1024 * 1024
        private val JOURNAL_LOCK = Any()
        private val MUTATIONS = Mutex()
        private val FETCH_LOCK = Mutex()
        private val REVISION = AtomicLong()
        private data class Cached(val at: Long, val revision: Long, val raw: String)
        private val CACHE = java.util.concurrent.ConcurrentHashMap<String, Cached>()
        fun invalidate() { REVISION.incrementAndGet(); CACHE.clear() }
    }
}
