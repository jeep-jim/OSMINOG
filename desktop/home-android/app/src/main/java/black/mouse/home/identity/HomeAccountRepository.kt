package black.mouse.home.identity

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.Normalizer

data class AccountState(val accountId: Long? = null, val name: String = "", val phase: String = "guest", val error: String = "", val recoveryCode: String? = null, val busy: Boolean = false)
data class AccountResult(val accountId: Long, val name: String, val recoveryCode: String? = null)
class AccountException(val code: String, override val message: String, val status: Int = 0, val response: JSONObject? = null) : Exception(message)

/** Existing Mouse ID protocol. Account passwords are never persisted. */
class HomeAccountRepository(context: Context) {
    val identity = DeviceIdentity(context)
    private val store = SecureLocalStore(context, "mouse-account-control-v1")
    private val mutex = Mutex()
    private val mutable = MutableStateFlow(AccountState())
    val state: StateFlow<AccountState> = mutable
    @Volatile private var record: JSONObject? = null
    private var initialized = false
    @Volatile private var epoch = 0L
    @Volatile private var privateMode = false
    fun setPrivateMode(enabled: Boolean) { privateMode = enabled; if (enabled) epoch++ }
    private fun allowed(ticket: Long = epoch) { check(!privateMode && ticket == epoch) { "Действие недоступно в инкогнито или после смены аккаунта" } }
    suspend fun initialize(): AccountState = withContext(Dispatchers.IO) { mutex.withLock { restoreLocal(); mutable.value } }
    private fun restoreLocal() {
        if (initialized) return
        initialized = true
        try {
            if (store.readJson("signed-out.json") != null) return
            val saved = store.readJson("session.json") ?: return
            val c = AccountProof.verifyOwn(saved, identity, allowExpired = true)
            validateTokens(saved, allowExpired = true)
            record = saved
            val rejected = saved.optBoolean("rejected", false)
            val valid = !rejected && saved.getLong("accessExpiresAt") > System.currentTimeMillis() && c.getLong("expiresAt") > System.currentTimeMillis()
            mutable.value = AccountState(c.getLong("accountId"), c.getString("name"), if (valid) "authenticated" else "locked", recoveryCode = saved.optString("pendingRecoveryCode").ifBlank { null })
        } catch (_: Exception) {
            record = null; mutable.value = AccountState(phase = "locked", error = "Не удалось открыть сохранённый вход. Локальные данные сохранены.")
        }
    }
    private fun validateTokens(value: JSONObject, allowExpired: Boolean = false) {
        AccountProof.token(value.getString("accessToken")); AccountProof.token(value.getString("refreshToken"))
        AccountProof.number(value.get("accessExpiresAt")); val expires = AccountProof.number(value.get("refreshExpiresAt"))
        require(allowExpired || expires > System.currentTimeMillis()) { "Срок входа истёк" }
        if (value.has("pendingRecoveryCode")) AccountProof.token(value.getString("pendingRecoveryCode"))
    }
    fun certificate(): JSONObject? = try {
        if (privateMode || mutable.value.phase != "authenticated") null else record?.getJSONObject("certificate")?.let {
            AccountProof.verifyCertificate(it, identity.deviceId); JSONObject(it.toString())
        }
    } catch (_: Exception) { null }
    suspend fun signIn(id: Long, password: CharArray): AccountResult = authenticate("login", id, null, password)
    suspend fun register(name: String, password: CharArray): AccountResult = authenticate("register", null, AccountProof.name(name), password)
    private suspend fun authenticate(action: String, id: Long?, name: String?, password: CharArray): AccountResult = withContext(Dispatchers.IO) {
        mutex.withLock {
            restoreLocal(); allowed(); val ticket = epoch; val before = mutable.value
            mutable.value = before.copy(busy = true, error = "")
            try {
                val normalized = Normalizer.normalize(String(password), Normalizer.Form.NFC)
                require(normalized.codePointCount(0, normalized.length) in 15..128 && !normalized.contains('\u0000')) { "Нужен пароль Mouse ID от 15 до 128 символов" }
                val profile = name?.let { JSONObject().put("name", it).put("avatarHash", JSONObject.NULL) }
                val registrationId = if (action == "register") {
                    (store.readJson("registration.json")?.optString("registrationId")?.takeIf { it.isNotBlank() } ?: HomeCrypto.b64url(HomeCrypto.randomBytes(32)))
                        .also { store.writeJson("registration.json", JSONObject().put("registrationId", it)) }
                } else null
                val challenge = challenge(action, id, profile, registrationId); allowed(ticket)
                val body = JSONObject().put("challengeId", challenge.first).put("signature", challenge.second).put("password", normalized)
                if (action == "register") body.put("avatar", JSONObject.NULL)
                val value = try { raw("POST", "/$action", body) } finally { body.remove("password") }; allowed(ticket)
                val c = AccountProof.verifyOwn(value, identity); validateTokens(value)
                require(id == null || c.getLong("accountId") == id)
                if (action == "register") value.put("pendingRecoveryCode", AccountProof.token(value.getString("recoveryCode")))
                value.remove("recoveryCode"); value.remove("rejected")
                store.writeJson("session.json", value); store.delete("signed-out.json"); record = value
                mutable.value = AccountState(c.getLong("accountId"), c.getString("name"), "authenticated", recoveryCode = value.optString("pendingRecoveryCode").ifBlank { null })
                AccountResult(c.getLong("accountId"), c.getString("name"), mutable.value.recoveryCode)
            } catch (error: Exception) {
                mutable.value = before.copy(busy = false, error = userMessage(error)); throw error
            } finally { mutable.value = mutable.value.copy(busy = false) }
        }
    }
    private fun challenge(action: String, id: Long?, profile: JSONObject? = null, registrationId: String? = null): Pair<String, String> {
        val request = JSONObject().put("action", action).put("identity", identity.identity()).put("encryptionKey", identity.encryptionKey)
        if (id != null) request.put("accountId", id)
        if (profile != null) request.put("profile", profile)
        if (registrationId != null) request.put("registrationId", registrationId)
        val value = raw("POST", "/challenge", request)
        val transcript = AccountProof.challengeHash(value, action, identity, id, profile, registrationId, System.currentTimeMillis())
        return value.getString("challengeId") to identity.sign(transcript)
    }
    suspend fun refresh(): AccountState = withContext(Dispatchers.IO) { mutex.withLock { restoreLocal(); refreshLocked(); mutable.value } }
    private fun refreshLocked() {
        allowed(); val ticket = epoch; val old = record ?: throw AccountException("AUTH_REQUIRED", "Войдите в Mouse ID")
        if (old.optBoolean("rejected", false)) throw AccountException("AUTH_REQUIRED", "Войдите с паролем Mouse ID ещё раз")
        val id = old.getJSONObject("account").getLong("id")
        try {
            validateTokens(old); val signed = challenge("refresh", id); allowed(ticket)
            val next = raw("POST", "/refresh", JSONObject().put("challengeId", signed.first).put("signature", signed.second).put("refreshToken", old.getString("refreshToken")))
            allowed(ticket); val c = AccountProof.verifyOwn(next, identity); require(c.getLong("accountId") == id); validateTokens(next)
            if (old.has("pendingRecoveryCode")) next.put("pendingRecoveryCode", old.getString("pendingRecoveryCode"))
            store.writeJson("session.json", next); record = next
            mutable.value = AccountState(id, c.getString("name"), "authenticated", recoveryCode = next.optString("pendingRecoveryCode").ifBlank { null })
        } catch (error: Exception) {
            if (error is AccountException && error.status == 401) { old.put("rejected", true); store.writeJson("session.json", old); mutable.value = mutable.value.copy(phase = "locked") }
            mutable.value = mutable.value.copy(error = userMessage(error)); throw error
        }
    }
    suspend fun request(method: String, path: String, body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        mutex.withLock {
            restoreLocal(); allowed(); val ticket = epoch
            var current = record ?: throw AccountException("AUTH_REQUIRED", "Войдите в Mouse ID")
            if (current.optBoolean("rejected", false)) throw AccountException("AUTH_REQUIRED", "Войдите в Mouse ID ещё раз")
            if (current.getLong("accessExpiresAt") <= System.currentTimeMillis() + 30000 || certificate() == null) { refreshLocked(); current = requireNotNull(record) }
            allowed(ticket)
            try { raw(method, path, body, current.getString("accessToken")).also { allowed(ticket) } }
            catch (error: AccountException) {
                if (error.status == 401) { current.put("rejected", true); store.writeJson("session.json", current); mutable.value = mutable.value.copy(phase = "locked", error = userMessage(error)) }
                throw error
            }
        }
    }
    suspend fun acknowledgeRecovery() = withContext(Dispatchers.IO) {
        mutex.withLock { restoreLocal(); allowed(); record?.let { it.remove("pendingRecoveryCode"); store.writeJson("session.json", it); store.delete("registration.json") }; mutable.value = mutable.value.copy(recoveryCode = null) }
    }
    suspend fun logout() = withContext(Dispatchers.IO) {
        epoch++
        mutex.withLock {
            restoreLocal(); val token = record?.optString("accessToken")
            // Durable sign-out intent precedes deletion. A failed unlink can never restore this account.
            store.writeJson("signed-out.json", JSONObject().put("at", System.currentTimeMillis()))
            record = null; mutable.value = AccountState()
            store.delete("session.json"); store.delete("registration.json")
            if (!token.isNullOrBlank()) try { raw("POST", "/logout", JSONObject(), token, timeout = 2500) } catch (_: Exception) { }
        }
    }
    private fun raw(method: String, path: String, body: JSONObject? = null, bearer: String? = null, timeout: Int = 12000): JSONObject {
        require(method in setOf("GET", "POST", "PUT", "DELETE"))
        require(path.matches(Regex("/[a-zA-Z0-9/-]+")) && !path.contains("//") && !path.contains(".."))
        val url = URL(AccountProof.SERVER_ORIGIN + "/v1/accounts" + path)
        check(url.protocol == "https" && url.host == "mouse.black" && url.port in setOf(-1, 443))
        val connection = url.openConnection() as HttpURLConnection
        connection.instanceFollowRedirects = false; connection.connectTimeout = timeout; connection.readTimeout = timeout; connection.requestMethod = method
        connection.setRequestProperty("Accept", "application/json")
        if (bearer != null) connection.setRequestProperty("Authorization", "Bearer " + AccountProof.token(bearer))
        val bytes = body?.let { HomeCrypto.json(it).toByteArray(Charsets.UTF_8).also { value -> require(value.size <= 3 * 1024 * 1024) } }
        try {
            if (bytes != null) { connection.doOutput = true; connection.setRequestProperty("Content-Type", "application/json"); connection.setFixedLengthStreamingMode(bytes.size); connection.outputStream.use { it.write(bytes) } }
            val status = connection.responseCode
            if (status in 300..399) throw AccountException("ACCOUNT_REDIRECT", "Сервис Mouse ID вернул недопустимый переход", status)
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val responseBytes = stream?.use { it.readBytesBounded(3 * 1024 * 1024) } ?: ByteArray(0)
            val response = try { JSONObject(responseBytes.toString(Charsets.UTF_8)) } finally { responseBytes.fill(0) }
            if (status !in 200..299) { val code = response.optString("error", "ACCOUNT_REQUEST"); throw AccountException(code, messageForCode(code), status, response) }
            return response
        } finally { bytes?.fill(0); connection.disconnect() }
    }
    companion object {
        fun userMessage(error: Throwable): String = if (error is AccountException) error.message else when (error) {
            is java.io.IOException -> "Не удалось соединиться с Mouse ID. Локальные данные сохранены."
            is IllegalArgumentException -> error.message?.takeIf { it.any { c -> c in 'А'..'я' } } ?: "Не удалось проверить данные Mouse ID"
            else -> "Действие Mouse ID не завершено. Локальные данные сохранены."
        }
        fun messageForCode(code: String): String = when (code) {
            "AUTH_FAILED", "AUTH_REQUIRED", "SESSION_EXPIRED", "DEVICE_REVOKED" -> "Проверьте Mouse ID и пароль. При необходимости войдите снова."
            "PASSWORD_WEAK", "PASSWORD_POLICY", "PASSWORD_TOO_COMMON", "INVALID_PASSWORD" -> "Выберите личную фразу от 15 до 128 символов"
            "RATE_LIMITED", "AUTH_BUSY", "SERVICE_BUSY" -> "Слишком много попыток. Подождите и повторите вход."
            "DEVICE_LIMIT" -> "Достигнут лимит устройств Mouse ID"
            else -> "Сервис Mouse ID не выполнил запрос. Повторите позднее."
        }
    }
}
