package black.mouse.home.engine

import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.UUID

/** Local presentation data only. The key never enters HomeState or config sync. */
internal data class HomePreviewKey private constructor(
    val profile: String, val window: String, val url: String, val desktop: Boolean
) {
    val profileHash: String get() = previewSha(profile.toByteArray())
    val windowHash: String get() = previewSha(window.toByteArray())
    val digest: String get() = previewSha("$profile\u0000$window\u0000$url\u0000$desktop".toByteArray())
    companion object {
        fun of(profile: String, window: HomeWindow): HomePreviewKey? {
            if (!Regex("(?:guest-[A-Za-z0-9-]+|account-[0-9]+)").matches(profile) || profile.length > 100 ||
                window.privateMode || window.id.isEmpty() || window.id.length > 256 ||
                window.url.length > 8192 || window.url == HomeUrls.START ||
                !HomeUrls.safeToRemember(window.url)) return null
            return HomePreviewKey(profile, window.id, window.url, window.desktopMode)
        }
    }
}

internal fun previewSha(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256")
    .digest(bytes).joinToString("") { "%02x".format(it) }

/** Bounded, atomic, profile-partitioned cache under the application's no-backup directory.
 * A checksum rejects interrupted/corrupt files. No URL, account number or page text
 * is used as a path. A failed replacement leaves the previous good image intact.
 */
internal class HomePreviewStore(
    private val root: File,
    private val maxEntries: Int = 96,
    private val maxBytes: Long = 24L * 1024 * 1024
) {
    companion object { const val MAX_IMAGE_BYTES = 1536 * 1024; private const val MAGIC = "mouse-preview/1" }
    private fun file(key: HomePreviewKey) = File(File(root, key.profileHash), "${key.windowHash}-${key.digest}.mpv")

    @Synchronized fun read(key: HomePreviewKey): ByteArray? {
        val file = file(key)
        return try {
            if (!file.isFile || file.length() !in 1..(MAX_IMAGE_BYTES + 256).toLong()) return null
            val bytes = file.readBytes()
            val input = DataInputStream(ByteArrayInputStream(bytes))
            require(input.readUTF() == MAGIC && input.readUTF() == key.digest)
            val digest = input.readUTF()
            val size = input.readInt()
            require(size in 1..MAX_IMAGE_BYTES && input.available() == size)
            val image = ByteArray(size).also(input::readFully)
            require(previewSha(image) == digest)
            file.setLastModified(System.currentTimeMillis())
            image
        } catch (_: Exception) { file.delete(); null }
    }

    @Synchronized fun write(key: HomePreviewKey, image: ByteArray): Boolean {
        if (image.isEmpty() || image.size > MAX_IMAGE_BYTES) return false
        val file = file(key)
        val parent = file.parentFile ?: return false
        val temporary = File(parent, ".${UUID.randomUUID()}.tmp")
        return try {
            if (!parent.isDirectory && !parent.mkdirs()) return false
            val encoded = ByteArrayOutputStream().also { output ->
                DataOutputStream(output).use { data ->
                    data.writeUTF(MAGIC); data.writeUTF(key.digest); data.writeUTF(previewSha(image))
                    data.writeInt(image.size); data.write(image)
                }
            }.toByteArray()
            if (encoded.size > maxBytes || maxEntries < 1) return false
            FileOutputStream(temporary).use { it.write(encoded); it.fd.sync() }
            try { Files.move(temporary.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING) }
            catch (_: AtomicMoveNotSupportedException) { Files.move(temporary.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING) }
            // Keep one successful URL/version per window; a URL never reuses a
            // different page's pixels. Cross-profile entries remain independent.
            parent.listFiles()?.filter { it != file && it.name.startsWith(key.windowHash + "-") }?.forEach(File::delete)
            trim()
            true
        } catch (_: Exception) { false }
        finally { temporary.delete() }
    }

    @Synchronized fun remove(profile: String, window: String) {
        val directory = File(root, previewSha(profile.toByteArray()))
        val prefix = previewSha(window.toByteArray()) + "-"
        directory.listFiles()?.filter { it.isFile && it.name.startsWith(prefix) }?.forEach(File::delete)
        if (directory.listFiles()?.isEmpty() == true) directory.delete()
    }

    private fun trim() {
        val files = root.listFiles().orEmpty().filter { it.isDirectory && Regex("[a-f0-9]{64}").matches(it.name) }
            .flatMap { it.listFiles().orEmpty().filter { file -> file.isFile && file.name.endsWith(".mpv") } }
            .sortedWith(compareBy<File> { it.lastModified() }.thenBy { it.name })
        var bytes = files.sumOf(File::length)
        var count = files.size
        for (file in files) {
            if (count <= maxEntries && bytes <= maxBytes) break
            val size = file.length()
            if (file.delete()) { count--; bytes -= size }
        }
    }
}
