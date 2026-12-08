package black.mouse.home.engine

import android.content.Context
import android.net.Uri
import android.os.CancellationSignal
import android.provider.OpenableColumns
import android.system.Os
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.mozilla.geckoview.GeckoSession
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.IdentityHashMap
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference

/** Gecko161's file prompt needs real paths; arbitrary SAF providers only expose streams.
 * Copies are private to this app and stay alive for the owning page/session, including
 * delayed form submissions and back/forward cache. Originals are never modified.
 */
class HomeUploadStore(private val context: Context) {
    class PreparedFiles internal constructor(internal val directory: File, val uris: Array<Uri>)
    class SelectionTooLarge : IOException("Selected files exceed the temporary upload limit")
    class Preparation {
        internal val signal = CancellationSignal()
        private val input = AtomicReference<InputStream?>()
        @Volatile private var cancelled = false
        fun cancel() {
            cancelled = true
            runCatching { signal.cancel() }
            runCatching { input.getAndSet(null)?.close() }
        }
        internal fun hold(stream: InputStream) {
            input.set(stream)
            if (cancelled) {
                runCatching { input.getAndSet(null)?.close() }
                throw CancellationException("Upload selection changed")
            }
        }
        internal fun release(stream: InputStream) { input.compareAndSet(stream, null) }
    }
    private val root = File(context.cacheDir, "web-uploads")
    private val retained = IdentityHashMap<GeckoSession, MutableList<PreparedFiles>>()

    init {
        // This store is lazy and process-wide in HomeApplication, used only by MainActivity.
        // No live upload survives a process death; remove its abandoned temporary copies.
        if (root.exists()) root.deleteRecursively()
    }

    suspend fun prepare(selected: List<Uri>, privateMode: Boolean, preparation: Preparation): PreparedFiles {
        var createdBatch: File? = null
        try {
            return withContext(Dispatchers.IO) {
                require(selected.isNotEmpty() && selected.size <= 256) { "Too many selected files" }
                require(selected.all { it.scheme == "content" }) { "Only SAF content URIs are accepted" }
                val parent = File(root, if (privateMode) "private" else "normal")
                if (!parent.mkdirs() && !parent.isDirectory) throw IOException("Cannot prepare upload storage")
                Os.chmod(root.absolutePath, 448) // 0700
                Os.chmod(parent.absolutePath, 448)
                val batch = File(parent, UUID.randomUUID().toString())
                if (!batch.mkdir()) throw IOException("Cannot prepare selected files")
                createdBatch = batch
                Os.chmod(batch.absolutePath, 448)
                val budget = minOf(2L * 1024 * 1024 * 1024, (parent.usableSpace - 64L * 1024 * 1024).coerceAtLeast(0))
                var total = 0L
                val files = selected.mapIndexed { index, source ->
                    currentCoroutineContext().ensureActive()
                    var displayName: String? = null
                    var reportedSize = -1L
                    context.contentResolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null, preparation.signal)?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (nameIndex >= 0 && !cursor.isNull(nameIndex)) displayName = cursor.getString(nameIndex)
                            if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) reportedSize = cursor.getLong(sizeIndex)
                        }
                    }
                    if (reportedSize > budget - total) throw SelectionTooLarge()
                    val name = displayName.orEmpty().replace(Regex("[\\\\/\\u0000-\\u001f\\u007f]"), "_").let {
                        if (it.isBlank() || it == "." || it == "..") "file" else it
                    }
                    // Preserve valid Unicode filenames rather than converting them to ASCII.
                    if (name.toByteArray(Charsets.UTF_8).size > 255) throw IOException("File name is too long")
                    val directory = File(batch, index.toString())
                    if (!directory.mkdir()) throw IOException("Cannot prepare selected file")
                    Os.chmod(directory.absolutePath, 448)
                    val destination = File(directory, name)
                    check(destination.canonicalFile.parentFile == directory.canonicalFile)
                    if (!destination.createNewFile()) throw IOException("Cannot create temporary file")
                    Os.chmod(destination.absolutePath, 384) // 0600
                    val descriptor = context.contentResolver.openAssetFileDescriptor(source, "r", preparation.signal)
                        ?: throw IOException("Selected file is unavailable")
                    descriptor.use { asset ->
                        val stream = asset.createInputStream()
                        preparation.hold(stream)
                        try {
                            stream.use { input ->
                                destination.outputStream().use { output ->
                                    val bytes = ByteArray(64 * 1024)
                                    while (true) {
                                        currentCoroutineContext().ensureActive()
                                        val count = input.read(bytes)
                                        if (count < 0) break
                                        if (count == 0) continue
                                        if (count.toLong() > budget - total) throw SelectionTooLarge()
                                        output.write(bytes, 0, count)
                                        total += count
                                    }
                                    output.flush()
                                }
                            }
                        } finally { preparation.release(stream) }
                    }
                    Uri.fromFile(destination)
                }.toTypedArray()
                PreparedFiles(batch, files)
            }
        } catch (failure: Throwable) {
            // Also covers cancellation between IO completion and delivery to the UI thread.
            withContext(NonCancellable + Dispatchers.IO) { createdBatch?.deleteRecursively() }
            throw failure
        }
    }

    fun retain(session: GeckoSession, files: PreparedFiles) {
        retained.getOrPut(session) { mutableListOf() }.add(files)
    }
    fun discard(files: PreparedFiles) { files.directory.deleteRecursively() }
    fun release(session: GeckoSession) { retained.remove(session)?.forEach(::discard) }
}
