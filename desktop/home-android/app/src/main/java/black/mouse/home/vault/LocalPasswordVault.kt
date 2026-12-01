package black.mouse.home.vault

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import black.mouse.home.identity.HomeCrypto
import black.mouse.home.identity.SecureLocalStore
import black.mouse.home.identity.keySet
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.security.KeyStore
import java.text.Normalizer
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class VaultState(val configured: Boolean = false, val unlocked: Boolean = false, val count: Int = 0, val biometricEnabled: Boolean = false, val expiresAt: Long = 0, val passwordBased: Boolean = true)
/** Never log or place this record in saved-state, sync, history, or clipboard. */
class SiteLogin(val id: String = UUID.randomUUID().toString(), val origin: String, val formActionOrigin: String? = null,
                val httpRealm: String? = null, val username: String, val password: String) {
    override fun toString(): String = "SiteLogin(redacted)"
    fun metadata() = SiteLogin(id, origin, formActionOrigin, httpRealm, username, "")
}

/** Local per-Mouse-ID encrypted logins; password is the existing account password. */
class LocalPasswordVault(context: Context, val profileKey: String) {
    private val app = context.applicationContext
    private val store = SecureLocalStore(app, "site-passwords-v1:$profileKey")
    private val mutex = Mutex()
    private val mutable = MutableStateFlow(VaultState())
    val state: StateFlow<VaultState> = mutable
    private var document: JSONObject? = null
    private var dataKey: ByteArray? = null
    private var expiresMonotonic = 0L
    private var loaded = false
    @Volatile private var generation = 0L
    private val biometricAlias = "black.mouse.home.passwords.bio." + HomeCrypto.hash(profileKey).take(32)
    private val aad = "MouseHomePasswords:v1:$profileKey"
    init { require(profileKey.matches(Regex("(?:account-[1-9][0-9]{0,15}|guest-[A-Za-z0-9-]{1,80})"))) }
    private fun load() {
        if (loaded) return
        val value = store.readJson("vault.json", 32 * 1024 * 1024)
        if (value != null) {
            require(value.keySet() == setOf("v", "profile", "password", "biometric", "payload") && value.getInt("v") == 1 && value.getString("profile") == profileKey)
            require(!value.isNull("password") || !value.isNull("biometric"))
            if (!value.isNull("password")) {
                val p = value.getJSONObject("password")
                require(p.keySet() == setOf("kdf", "iterations", "salt", "box") && p.getString("kdf") == "pbkdf2-sha256" && p.getInt("iterations") == ITERATIONS)
                HomeCrypto.un64(p.getString("salt"), 32).fill(0)
            }
            document = value
        }
        loaded = true; updateState()
    }
    private fun updateState(count: Int = mutable.value.count) {
        val d = document
        mutable.value = VaultState(d != null, dataKey != null, if (dataKey != null) count else 0, d != null && !d.isNull("biometric"), if (dataKey == null) 0 else mutable.value.expiresAt, d == null || !d.isNull("password"))
    }
    suspend fun initialize(): VaultState = withContext(Dispatchers.IO) { mutex.withLock { load(); expire(); mutable.value } }
    private fun expire() { if (dataKey != null && SystemClock.elapsedRealtime() >= expiresMonotonic) lock() }
    @Synchronized fun lock() { generation++; dataKey?.fill(0); dataKey = null; expiresMonotonic = 0L; mutable.value = mutable.value.copy(unlocked = false, count = 0, expiresAt = 0) }
    private fun check(ticket: Long = generation): ByteArray {
        expire(); check(generation == ticket && dataKey != null) { "Разблокируйте пароли с помощью пароля Mouse ID или отпечатка" }
        return requireNotNull(dataKey)
    }
    @Synchronized private fun installKey(key: ByteArray, count: Int, ticket: Long) {
        if (ticket != generation) { key.fill(0); error("Действие с паролями отменено") }
        dataKey?.fill(0); dataKey = key
        expiresMonotonic = SystemClock.elapsedRealtime() + 5 * 60 * 1000
        mutable.value = mutable.value.copy(expiresAt = System.currentTimeMillis() + 5 * 60 * 1000, count = count)
        updateState(count)
    }
    private fun derive(password: CharArray, salt: ByteArray): ByteArray {
        val normalized = Normalizer.normalize(String(password), Normalizer.Form.NFC).toCharArray()
        require(normalized.size in 15..256)
        val spec = PBEKeySpec(normalized, salt, ITERATIONS, 256)
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded }
        finally { spec.clearPassword(); normalized.fill('\u0000'); salt.fill(0) }
    }
    /** Call only immediately after this profile's successful Mouse ID password authentication. */
    suspend fun initializeFromVerifiedAccountPassword(password: CharArray) = withContext(Dispatchers.IO) {
        mutex.withLock {
            require(profileKey.startsWith("account-")); load(); val ticket = generation
            if (document != null) {
                // Existing data is never replaced on wrong/changed account password.
                unlockLocked(password, ticket); return@withLock
            }
            val key = HomeCrypto.randomBytes(32); val salt = HomeCrypto.randomBytes(32)
            val derived = derive(password, salt.copyOf())
            try {
                val value = JSONObject().put("v", 1).put("profile", profileKey)
                    .put("password", JSONObject().put("kdf", "pbkdf2-sha256").put("iterations", ITERATIONS).put("salt", HomeCrypto.b64(salt)).put("box", HomeCrypto.seal(derived, key, "$aad:password")))
                    .put("biometric", JSONObject.NULL).put("payload", HomeCrypto.seal(key, "[]".toByteArray(), "$aad:payload"))
                check(ticket == generation); store.writeJson("vault.json", value); document = value; installKey(key.copyOf(), 0, ticket)
            } finally { key.fill(0); derived.fill(0); salt.fill(0) }
        }
    }
    suspend fun unlock(password: CharArray) = withContext(Dispatchers.IO) { mutex.withLock { load(); unlockLocked(password, generation) } }
    private fun unlockLocked(password: CharArray, ticket: Long) {
        val d = document ?: error("Войдите в Mouse ID, чтобы использовать его пароль для сохранённых входов")
        check(!d.isNull("password")) { "Этот гостевой профиль открывается системным отпечатком" }
        val p = d.getJSONObject("password"); val derived = derive(password, HomeCrypto.un64(p.getString("salt"), 32))
        var key: ByteArray? = null
        try {
            key = HomeCrypto.open(derived, p.getJSONObject("box"), "$aad:password", 32); require(key.size == 32)
            val rows = readRows(d, key); check(ticket == generation); installKey(key, rows.size, ticket); key = null
        } catch (_: Exception) { throw IllegalArgumentException("Пароль Mouse ID не подходит к сохранённым входам. Данные не изменены.") }
        finally { derived.fill(0); key?.fill(0) }
    }
    suspend fun changeAccountPassword(oldPassword: CharArray, newPassword: CharArray) = withContext(Dispatchers.IO) {
        mutex.withLock {
            load(); val ticket = generation; unlockLocked(oldPassword, ticket); val key = check(ticket)
            val salt = HomeCrypto.randomBytes(32); val derived = derive(newPassword, salt.copyOf())
            try {
                val d = JSONObject(requireNotNull(document).toString())
                d.put("password", JSONObject().put("kdf", "pbkdf2-sha256").put("iterations", ITERATIONS).put("salt", HomeCrypto.b64(salt)).put("box", HomeCrypto.seal(derived, key, "$aad:password")))
                check(ticket); store.writeJson("vault.json", d); document = d; updateState()
            } finally { salt.fill(0); derived.fill(0) }
        }
    }
    private fun readRows(d: JSONObject, key: ByteArray): List<SiteLogin> {
        val bytes = HomeCrypto.open(key, d.getJSONObject("payload"), "$aad:payload", 24 * 1024 * 1024)
        try {
            val array = JSONArray(bytes.toString(Charsets.UTF_8)); require(array.length() <= 10000)
            val ids = HashSet<String>()
            return (0 until array.length()).map { i ->
                val row = array.getJSONObject(i); require(row.keySet() == setOf("id", "origin", "formActionOrigin", "httpRealm", "username", "password"))
                val login = SiteLogin(row.getString("id"), row.getString("origin"), if (row.isNull("formActionOrigin")) null else row.getString("formActionOrigin"), if (row.isNull("httpRealm")) null else row.getString("httpRealm"), row.getString("username"), row.getString("password"))
                validate(login); require(ids.add(login.id)); login
            }
        } finally { bytes.fill(0) }
    }
    private fun writeRows(rows: List<SiteLogin>, key: ByteArray, ticket: Long) {
        require(rows.size <= 10000)
        val array = JSONArray(); rows.forEach { r -> validate(r); array.put(JSONObject().put("id", r.id).put("origin", r.origin).put("formActionOrigin", r.formActionOrigin ?: JSONObject.NULL).put("httpRealm", r.httpRealm ?: JSONObject.NULL).put("username", r.username).put("password", r.password)) }
        val bytes = array.toString().toByteArray(Charsets.UTF_8)
        try { val d = JSONObject(requireNotNull(document).toString()); d.put("payload", HomeCrypto.seal(key, bytes, "$aad:payload")); check(ticket); store.writeJson("vault.json", d); document = d; writeIndex(rows); updateState(rows.size) }
        finally { bytes.fill(0) }
    }
    suspend fun list(origin: String? = null): List<SiteLogin> = withContext(Dispatchers.IO) { mutex.withLock { load(); val key = check(); readRows(requireNotNull(document), key).filter { origin == null || it.origin == canonicalOrigin(origin) }.map { it.metadata() } } }
    private fun writeIndex(rows: List<SiteLogin>) {
        // Usernames/origins are OS-encrypted native metadata, never passwords.
        // This permits a manual Fill affordance while the password key is locked.
        val items = JSONArray(); rows.forEach { r -> items.put(JSONObject().put("id", r.id).put("origin", r.origin).put("username", r.username)
            .put("formActionOrigin", r.formActionOrigin ?: JSONObject.NULL).put("httpRealm", r.httpRealm ?: JSONObject.NULL)) }
        store.writeJson("index.json", JSONObject().put("v", 1).put("items", items))
    }
    suspend fun metadataForOrigin(origin: String): List<SiteLogin> = withContext(Dispatchers.IO) { mutex.withLock {
        load(); val target = canonicalOrigin(origin); val index = store.readJson("index.json", 8 * 1024 * 1024) ?: return@withLock emptyList()
        require(index.keySet() == setOf("v", "items") && index.getInt("v") == 1)
        val rows = index.getJSONArray("items"); require(rows.length() <= 10000)
        (0 until rows.length()).mapNotNull { i -> val r = rows.getJSONObject(i)
            require(r.keySet() == setOf("id", "origin", "username", "formActionOrigin", "httpRealm"))
            if (r.getString("origin") != target) null else SiteLogin(r.getString("id"), target, if (r.isNull("formActionOrigin")) null else r.getString("formActionOrigin"), if (r.isNull("httpRealm")) null else r.getString("httpRealm"), r.getString("username"), "")
        }
    } }
    suspend fun readForOrigin(id: String, origin: String): SiteLogin = withContext(Dispatchers.IO) { mutex.withLock { load(); val key = check(); readRows(requireNotNull(document), key).single { it.id == id && it.origin == canonicalOrigin(origin) } } }
    suspend fun save(login: SiteLogin) = withContext(Dispatchers.IO) {
        mutex.withLock {
            load(); validate(login); val ticket = generation; val key = check(ticket); val rows = readRows(requireNotNull(document), key).toMutableList()
            val index = rows.indexOfFirst { it.origin == login.origin && it.username == login.username && it.formActionOrigin == login.formActionOrigin && it.httpRealm == login.httpRealm }
            if (index >= 0) rows[index] = SiteLogin(rows[index].id, login.origin, login.formActionOrigin, login.httpRealm, login.username, login.password) else rows.add(login)
            writeRows(rows, key, ticket)
        }
    }
    suspend fun remove(id: String) = withContext(Dispatchers.IO) { mutex.withLock { load(); val ticket = generation; val key = check(ticket); writeRows(readRows(requireNotNull(document), key).filterNot { it.id == id }, key, ticket) } }

    fun biometricAvailable(): Boolean = BiometricManager.from(app).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
    private fun biometricKey(create: Boolean): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (!ks.containsAlias(biometricAlias)) {
            check(create) { "Системный ключ изменился. Разблокируйте паролем Mouse ID и включите отпечаток снова." }
            val builder = KeyGenParameterSpec.Builder(biometricAlias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true)
            if (Build.VERSION.SDK_INT >= 30) builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            else builder.setUserAuthenticationValidityDurationSeconds(-1)
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(builder.build()) }.generateKey()
        }
        return ks.getKey(biometricAlias, null) as SecretKey
    }
    private suspend fun authenticateCipher(activity: FragmentActivity, cipher: Cipher): Cipher = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { continuation ->
            val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authorized = result.cryptoObject?.cipher
                    if (continuation.isActive) if (authorized != null) continuation.resume(authorized) else continuation.resumeWithException(IllegalStateException("Система не предоставила доступ к ключу"))
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) { if (continuation.isActive) continuation.resumeWithException(IllegalStateException("Подтверждение отпечатком отменено или недоступно")) }
            })
            continuation.invokeOnCancellation { prompt.cancelAuthentication() }
            prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("Пароли Mouse")
                .setSubtitle("Открыть сохранённые входы на этом устройстве")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG).setNegativeButtonText("Отмена").build(), BiometricPrompt.CryptoObject(cipher))
        }
    }
    suspend fun enableBiometrics(activity: FragmentActivity) {
        val ticket = generation
        val pair = withContext(Dispatchers.IO) { mutex.withLock { load(); check(biometricAvailable()); val key = check(ticket).copyOf();
            val cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, biometricKey(true)); cipher.updateAAD("$aad:biometric".toByteArray()); key to cipher } }
        try {
            val authorized = authenticateCipher(activity, pair.second)
            withContext(Dispatchers.IO) { mutex.withLock {
                check(ticket); val d = JSONObject(requireNotNull(document).toString())
                d.put("biometric", JSONObject().put("nonce", HomeCrypto.b64(authorized.iv)).put("ciphertext", HomeCrypto.b64(authorized.doFinal(pair.first))))
                store.writeJson("vault.json", d); document = d; updateState()
            } }
        } finally { pair.first.fill(0) }
    }
    suspend fun initializeGuestWithBiometrics(activity: FragmentActivity) {
        require(profileKey.startsWith("guest-")); val ticket = generation
        withContext(Dispatchers.IO) { mutex.withLock { load(); check(document == null); check(biometricAvailable()) { "Сначала настройте отпечаток устройства или войдите в Mouse ID" } } }
        val key = HomeCrypto.randomBytes(32)
        try {
            val cipher = withContext(Dispatchers.IO) { Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, biometricKey(true)); updateAAD("$aad:biometric".toByteArray()) } }
            val authorized = authenticateCipher(activity, cipher)
            withContext(Dispatchers.IO) { mutex.withLock {
                check(ticket == generation && document == null)
                val d = JSONObject().put("v", 1).put("profile", profileKey).put("password", JSONObject.NULL)
                    .put("biometric", JSONObject().put("nonce", HomeCrypto.b64(authorized.iv)).put("ciphertext", HomeCrypto.b64(authorized.doFinal(key))))
                    .put("payload", HomeCrypto.seal(key, "[]".toByteArray(), "$aad:payload"))
                store.writeJson("vault.json", d); document = d; installKey(key.copyOf(), 0, ticket)
            } }
        } finally { key.fill(0) }
    }
    suspend fun unlockWithBiometrics(activity: FragmentActivity) {
        val ticket = generation
        val pair = withContext(Dispatchers.IO) { mutex.withLock {
            load(); val b = requireNotNull(document).getJSONObject("biometric")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, biometricKey(false), GCMParameterSpec(128, HomeCrypto.un64(b.getString("nonce"), 12))); updateAAD("$aad:biometric".toByteArray()) }
            cipher to HomeCrypto.un64(b.getString("ciphertext"), 48)
        } }
        try {
            val authorized = authenticateCipher(activity, pair.first)
            withContext(Dispatchers.IO) { mutex.withLock {
                val key = authorized.doFinal(pair.second)
                try { require(key.size == 32); val rows = readRows(requireNotNull(document), key); check(ticket == generation); installKey(key.copyOf(), rows.size, ticket) } finally { key.fill(0) }
            } }
        } finally { pair.second.fill(0) }
    }
    companion object {
        private const val ITERATIONS = 600000
        fun canonicalOrigin(value: String): String {
            val uri = URI(value); val scheme = uri.scheme?.lowercase(); require(scheme in setOf("https", "http") && uri.rawUserInfo == null)
            val host = uri.host?.lowercase() ?: error("Недопустимый сайт")
            require(host.isNotBlank())
            val port = uri.port; require(port == -1 || port in 1..65535)
            val default = port == -1 || scheme == "https" && port == 443 || scheme == "http" && port == 80
            return "$scheme://$host" + if (default) "" else ":$port"
        }
        fun validate(login: SiteLogin) {
            require(login.id.matches(Regex("[a-f0-9-]{36}")))
            require(login.origin == canonicalOrigin(login.origin) && login.origin.startsWith("https://")) { "Сохранение доступно только для HTTPS-сайтов" }
            require(login.formActionOrigin == null || login.formActionOrigin == canonicalOrigin(login.formActionOrigin))
            require(login.formActionOrigin == null || login.formActionOrigin.startsWith("https://"))
            require(login.httpRealm == null || login.httpRealm.length <= 2048)
            require(login.username.length <= 1024 && login.password.length in 1..16384)
            require(!Regex("[\\u0000-\\u001f\\u007f]").containsMatchIn(login.username) && !login.password.contains('\u0000'))
        }
    }
}
