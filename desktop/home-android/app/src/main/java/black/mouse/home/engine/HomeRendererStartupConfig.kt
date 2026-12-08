package black.mouse.home.engine

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.nio.file.attribute.PosixFilePermission
import java.security.MessageDigest

/** Fixed startup input for the software-rendered Android emulator compatibility path.
 * It requests Gecko's software rasterizer with native-window presentation.
 * The metadata describes the input passed to Gecko, never proof of the active backend.
 */
internal object HomeRendererStartupConfig {
    const val DEFAULT_MODE = "default"
    const val SOFTWARE_MODE = "software-webrender-native-window"
    private const val FILE_NAME = "mouse-gecko-swgl-v1.yaml"
    private val CONTENT = "prefs:\n  gfx.webrender.software: true\n  gfx.webrender.software.opengl: false\n".toByteArray(Charsets.UTF_8)
    private val OWNER_READ = setOf(PosixFilePermission.OWNER_READ)
    private val OWNER_READ_WRITE = OWNER_READ + PosixFilePermission.OWNER_WRITE

    internal data class Metadata(
        val hardware: String,
        val requestedMode: String,
        val configuredMode: String,
        val configurationAvailable: Boolean,
        val configSha256: String? = null,
        val configBytes: Int? = null,
        val errorClass: String? = null,
        val activeBackend: String = "unknown"
    )

    internal data class Prepared(val configFilePath: String?, val metadata: Metadata)

    fun prepare(hardware: String, noBackupDirectory: () -> File): Prepared {
        // This is the same policy in release and debug; it is not an instrumentation switch.
        if (hardware != "ranchu" && hardware != "goldfish") {
            return Prepared(null, Metadata(hardware, DEFAULT_MODE, DEFAULT_MODE, false))
        }
        var temporary: Path? = null
        return try {
            val directory = noBackupDirectory().toPath()
            Files.createDirectories(directory)
            if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
                throw IOException("Configuration directory is not a regular directory")
            }
            val target = directory.resolve(FILE_NAME)
            val existingMatches = if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                if (!Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS)) {
                    throw IOException("Configuration is not a regular file")
                }
                matchesFixedContent(target)
            } else false
            if (!existingMatches) {
                val pending = Files.createTempFile(directory, "mouse-gecko-swgl-", ".tmp")
                temporary = pending
                Files.setPosixFilePermissions(pending, OWNER_READ_WRITE)
                FileOutputStream(pending.toFile()).use { output ->
                    output.write(CONTENT)
                    output.fd.sync()
                }
                Files.setPosixFilePermissions(pending, OWNER_READ)
                // No non-atomic fallback: a filesystem failure leaves normal startup available.
                Files.move(pending, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
                temporary = null
            }
            Files.setPosixFilePermissions(target, OWNER_READ)
            if (!matchesFixedContent(target)) throw IOException("Configuration verification failed")
            val sha256 = MessageDigest.getInstance("SHA-256").digest(CONTENT)
                .joinToString("") { "%02x".format(it) }
            Prepared(target.toAbsolutePath().toString(), Metadata(
                hardware, SOFTWARE_MODE, SOFTWARE_MODE, true,
                configSha256 = sha256, configBytes = CONTENT.size
            ))
        } catch (error: Exception) {
            // Do not edit a Gecko profile or retry engine creation when input preparation fails.
            Prepared(null, Metadata(hardware, SOFTWARE_MODE, DEFAULT_MODE, false,
                errorClass = error.javaClass.name))
        } finally {
            temporary?.let { runCatching { Files.deleteIfExists(it) } }
        }
    }

    private fun matchesFixedContent(path: Path): Boolean = Files.newInputStream(
        path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS
    ).use(::matchesFixedContent)

    /** Consume at most the fixed length plus one byte, even for a stale oversized file.
     * This bounds bytes and allocation, not the time a filesystem read may block.
     */
    internal fun matchesFixedContent(input: InputStream): Boolean {
        val bytes = ByteArray(CONTENT.size + 1)
        var count = 0
        while (count < bytes.size) {
            val read = input.read(bytes, count, bytes.size - count)
            if (read < 0) break
            if (read == 0) throw IOException("Configuration read made no progress")
            count += read
        }
        return count == CONTENT.size && CONTENT.indices.all { bytes[it] == CONTENT[it] }
    }
}
