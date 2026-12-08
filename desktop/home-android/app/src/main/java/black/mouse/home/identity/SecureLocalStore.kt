package black.mouse.home.identity

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Native, no-backup, authenticated encryption. There is no plaintext fallback. */
class SecureLocalStore(context: Context, private val namespace: String) {
    private val directory = File(context.noBackupFilesDir, "mouse-secure").apply { mkdirs() }
    private val alias = "black.mouse.home.os." + HomeCrypto.hash(namespace).take(32)
    private fun key(create: Boolean): SecretKey = synchronized(KEY_LOCK) {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (!store.containsAlias(alias)) {
            check(create) { "Системный ключ недоступен. Данные сохранены." }
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
                init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
            }.generateKey()
        }
        store.getKey(alias, null) as SecretKey
    }
    private fun file(name: String): AtomicFile {
        require(name.matches(Regex("[A-Za-z0-9_.-]{1,100}")))
        return AtomicFile(File(directory, HomeCrypto.hash(namespace).take(24) + "-" + name))
    }
    @Synchronized fun read(name: String, limit: Int = 3 * 1024 * 1024): ByteArray? {
        val atomic = file(name)
        if (!atomic.baseFile.exists() && !File(atomic.baseFile.path + ".bak").exists()) return null
        val bytes = atomic.openRead().use { input -> input.readBytesBounded(limit * 2 + 4096) }
        try {
            val value = JSONObject(bytes.toString(Charsets.UTF_8))
            require(value.keySet() == setOf("v", "nonce", "ciphertext") && value.getInt("v") == 1)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, HomeCrypto.un64(value.getString("nonce"), 12)))
            cipher.updateAAD((namespace + "\n" + name).toByteArray(Charsets.UTF_8))
            return cipher.doFinal(HomeCrypto.un64(value.getString("ciphertext"), max = limit + 16)).also { require(it.size <= limit) }
        } finally { bytes.fill(0) }
    }
    @Synchronized fun write(name: String, bytes: ByteArray) {
        require(bytes.size <= 48 * 1024 * 1024)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key(true)); cipher.updateAAD((namespace + "\n" + name).toByteArray(Charsets.UTF_8))
        val encoded = JSONObject().put("v", 1).put("nonce", HomeCrypto.b64(cipher.iv))
            .put("ciphertext", HomeCrypto.b64(cipher.doFinal(bytes))).toString().toByteArray(Charsets.UTF_8)
        val target = file(name); val output = target.startWrite()
        try { output.write(encoded); target.finishWrite(output) } catch (error: Throwable) { target.failWrite(output); throw error }
        finally { encoded.fill(0) }
    }
    fun readJson(name: String, limit: Int = 3 * 1024 * 1024): JSONObject? = read(name, limit)?.let { try { JSONObject(it.toString(Charsets.UTF_8)) } finally { it.fill(0) } }
    fun writeJson(name: String, value: JSONObject) { val bytes = value.toString().toByteArray(Charsets.UTF_8); try { write(name, bytes) } finally { bytes.fill(0) } }
    @Synchronized fun delete(name: String) { file(name).delete(); check(!file(name).baseFile.exists()) { "Не удалось сохранить выход" } }
    companion object { private val KEY_LOCK = Any() }
}

internal fun java.io.InputStream.readBytesBounded(limit: Int): ByteArray {
    val output = java.io.ByteArrayOutputStream(); val chunk = ByteArray(8192)
    while (true) { val n = read(chunk); if (n < 0) break; require(output.size() + n <= limit) { "Превышен лимит ответа" }; output.write(chunk, 0, n) }
    chunk.fill(0); return output.toByteArray()
}
