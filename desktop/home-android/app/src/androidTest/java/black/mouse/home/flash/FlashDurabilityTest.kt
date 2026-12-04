package black.mouse.home.flash

import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.UUID

/** Real private files, fsync checkpoints and Android SAF provider publication. */
@RunWith(AndroidJUnit4::class)
class FlashDurabilityTest {
    private val target = InstrumentationRegistry.getInstrumentation().targetContext
    private val stores = mutableListOf<FlashFiles>()
    private val directories = mutableSetOf<File>()
    private lateinit var fixture: File
    private lateinit var sourceFolder: File
    private lateinit var destinationFolder: File
    private lateinit var sourceTree: Uri
    private lateinit var destinationTree: Uri
    private val peer = "b".repeat(32)
    private fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun store(profile: String): FlashFiles = FlashFiles(target, profile).also { stores.add(it); directories.add(it.root); directories.add(it.downloads.root) }
    private fun profile() = "guest-${UUID.randomUUID()}"

    @Before fun prepare() {
        val name = "durability-${UUID.randomUUID()}"
        fixture = File(target.filesDir, "flash-saf-fixture/$name").apply { mkdirs() }
        sourceFolder = File(fixture, "source").apply { mkdirs() }
        destinationFolder = File(fixture, "receive").apply { mkdirs() }
        sourceTree = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "$name/source")
        destinationTree = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "$name/receive")
        for (uri in listOf(sourceTree, destinationTree)) target.grantUriPermission(target.packageName, uri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
    }
    @After fun clean() {
        stores.forEach { it.close() }
        directories.forEach { it.deleteRecursively() }
        fixture.deleteRecursively()
    }

    private fun expectFailure(block: () -> Unit) {
        var rejected = false
        try { block() } catch (_: Exception) { rejected = true }
        assertTrue("The unauthorized or changed capability must be rejected", rejected)
    }

    @Test fun sourceReopensWithNewCapabilityAndRetainsPeerAndProfileBinding() {
        val payload = ByteArray(1048576 + 71) { (it % 251).toByte() }
        File(sourceFolder, "payload.bin").writeBytes(payload)
        val partition = profile()
        val first = store(partition)
        val selected = first.selectFolder(sourceTree)
        val manifest = Wire.`object`(selected["manifest"])
        val transfer = manifest["transferId"] as String
        val file = Wire.`object`(Wire.array(manifest["files"]).single())
        first.approvePeer(peer)
        first.call("bind-peer", Wire.obj("sourceId", selected["sourceId"], "peerDeviceId", peer))
        first.close()
        val reopened = store(partition)
        val restored = reopened.resumeSource(transfer)
        assertNotEquals("Live grants are not reused after restart", selected["sourceId"], restored["sourceId"])
        assertEquals(selected["manifestHash"], restored["manifestHash"])
        assertEquals(1, Wire.array(reopened.resumable()["send"]).size)
        expectFailure { reopened.call("read-block", Wire.obj("sourceId", selected["sourceId"], "fileId", file["id"], "offset", 0, "length", 71)) }
        reopened.approvePeer("c".repeat(32))
        expectFailure { reopened.call("bind-peer", Wire.obj("sourceId", restored["sourceId"], "peerDeviceId", "c".repeat(32))) }
        reopened.approvePeer(peer)
        reopened.call("bind-peer", Wire.obj("sourceId", restored["sourceId"], "peerDeviceId", peer))
        val block = reopened.call("read-block", Wire.obj("sourceId", restored["sourceId"], "fileId", file["id"], "offset", 0, "length", 71))
        assertArrayEquals(payload.copyOf(71), Wire.un64(block["data"], 1, FlashFiles.BLOCK))
        val stranger = store(profile())
        assertTrue(Wire.array(stranger.resumable()["send"]).isEmpty())
        expectFailure { stranger.resumeSource(transfer) }
        reopened.forget(transfer, "send")
        assertTrue(Wire.array(reopened.resumable()["send"]).isEmpty())
        assertArrayEquals("Discarding private staging never changes the selected source", payload, File(sourceFolder, "payload.bin").readBytes())
    }

    @Test fun durableBlockReopensTruncatesUnacknowledgedTailAndReplaysFinalReceiptWithoutPayload() {
        val payload = ByteArray(2 * FlashFiles.BLOCK + 37) { ((it * 13 + 5) % 251).toByte() }
        val transfer = "d".repeat(32); val fileId = "e".repeat(32)
        val manifest = Wire.obj("v", 1, "transferId", transfer,
            "files", listOf(Wire.obj("id", fileId, "path", "payload.bin", "size", payload.size)),
            "directories", listOf("empty"), "totalBytes", payload.size)
        val checksum = hash(Wire.bytes(Wire.json(manifest)))
        val input = Wire.obj("manifest", manifest, "manifestHash", checksum, "peerDeviceId", peer, "resume", false)
        val partition = profile()
        val first = store(partition); first.approvePeer(peer)
        val history = FlashDownloads(target, partition)
        val selected = first.destination(input, destinationTree)
        val block = payload.copyOfRange(0, FlashFiles.BLOCK)
        first.call("write-block", Wire.obj("receiveId", selected["receiveId"], "fileId", fileId, "offset", 0, "data", Wire.b64(block), "sha256", hash(block)))
        assertTrue("A partial transfer is not a saved download", history.refresh().isEmpty())
        expectFailure { history.folderIntent(transfer, null) }
        first.close()
        val staging = File(first.root, "$transfer/$fileId.part")
        RandomAccessFile(staging, "rw").use { it.seek(it.length()); it.write(ByteArray(13) { 99 }); it.fd.sync() }
        val reopened = store(partition); reopened.approvePeer(peer)
        val resumedInput = LinkedHashMap(input).apply { put("resume", true) }
        val resumed = reopened.destination(resumedInput, destinationTree)
        assertNotEquals(selected["receiveId"], resumed["receiveId"])
        assertEquals(FlashFiles.BLOCK.toLong(), Wire.integer(Wire.`object`(Wire.array(resumed["offsets"]).single())["offset"]))
        assertEquals("Only the durable checkpoint survives", FlashFiles.BLOCK.toLong(), staging.length())
        var offset = FlashFiles.BLOCK
        while (offset < payload.size) {
            val next = payload.copyOfRange(offset, minOf(payload.size, offset + FlashFiles.BLOCK))
            reopened.call("write-block", Wire.obj("receiveId", resumed["receiveId"], "fileId", fileId, "offset", offset, "data", Wire.b64(next), "sha256", hash(next)))
            offset += next.size
        }
        reopened.call("complete-file", Wire.obj("receiveId", resumed["receiveId"], "fileId", fileId, "sha256", hash(payload)))
        assertTrue("The durable transfer completion precedes the Downloads receipt", history.list().isEmpty())
        reopened.call("finish", Wire.obj("receiveId", resumed["receiveId"]))
        reopened.close()
        assertArrayEquals(payload, File(destinationFolder, "payload.bin").readBytes())
        assertTrue(File(destinationFolder, "empty").isDirectory)
        assertFalse(staging.exists())
        assertEquals(1, history.list().size)
        // Recover an older complete journal / interrupted history write only
        // after checking the provider's actual bytes, not just its saved flags.
        assertTrue(File(history.root, "$transfer.json").delete())
        File(destinationFolder, "payload.bin").writeBytes(payload.copyOf().apply { this[0] = (this[0].toInt() xor 1).toByte() })
        assertTrue("Changed old completion bytes never become a download receipt", history.refresh().isEmpty())
        File(destinationFolder, "payload.bin").writeBytes(payload)
        val saved = FlashDownloads(target, partition).refresh().single()
        assertEquals(transfer, saved.transferId); assertEquals(fileId, saved.fileId)
        assertEquals("payload.bin", saved.name); assertEquals(payload.size.toLong(), saved.size); assertEquals(hash(payload), saved.sha256)
        target.contentResolver.openInputStream(saved.uri).use { assertArrayEquals(payload, requireNotNull(it).readBytes()) }
        val open = history.fileIntent(transfer, fileId)
        assertEquals(Intent.ACTION_VIEW, open.action); assertEquals(saved.uri, open.data)
        assertEquals(Intent.FLAG_GRANT_READ_URI_PERMISSION, open.flags)
        val folder = history.folderIntent(transfer, fileId)
        assertEquals(DocumentsContract.buildDocumentUriUsingTree(destinationTree, DocumentsContract.getTreeDocumentId(destinationTree)), folder.data)
        assertEquals(DocumentsContract.Document.MIME_TYPE_DIR, folder.type)
        assertEquals(folder.data, FlashDownloads.folderNavigator(folder).getParcelableExtra<Uri>(DocumentsContract.EXTRA_INITIAL_URI))
        val stranger = FlashDownloads(target, profile())
        assertTrue(stranger.list().isEmpty()); expectFailure { stranger.fileIntent(transfer, fileId) }
        expectFailure { history.fileIntent(transfer, "9".repeat(32)) }
        val completed = store(partition); completed.approvePeer(peer)
        assertEquals(1, completed.completed().size)
        val replay = completed.destination(resumedInput, destinationTree)
        assertEquals(payload.size.toLong(), Wire.integer(Wire.`object`(Wire.array(replay["offsets"]).single())["offset"]))
        // Simulate a lost wire finish-ok: no write-block and no copying occurs.
        completed.call("complete-file", Wire.obj("receiveId", replay["receiveId"], "fileId", fileId, "sha256", hash(payload)))
        completed.call("finish", Wire.obj("receiveId", replay["receiveId"]))
        assertArrayEquals(payload, File(destinationFolder, "payload.bin").readBytes())
        assertEquals(1, completed.completed().size)
        assertEquals("Replaying final ACK does not duplicate a download", 1, history.list().size)
        assertEquals(saved.receivedAt, history.list().single().receivedAt)
        completed.forget(transfer, "complete")
        assertTrue(completed.completed().isEmpty())
        assertEquals("Removing transfer staging does not erase Downloads history", saved.uri, FlashDownloads(target, partition).refresh().single().uri)
        assertArrayEquals("Removing a receipt never deletes a published file", payload, File(destinationFolder, "payload.bin").readBytes())
        assertTrue(File(destinationFolder, "payload.bin").delete())
        assertEquals("History persists even if its external file is later removed", 1, history.list().size)
        expectFailure { history.fileIntent(transfer, fileId) }
    }

    @Test fun corruptedAcknowledgedBlockAndChangedPeerCannotBecomeAResumeGrant() {
        val transfer = "7".repeat(32); val fileId = "8".repeat(32)
        val manifest = Wire.obj("v", 1, "transferId", transfer, "files", listOf(Wire.obj("id", fileId, "path", "partial.bin", "size", FlashFiles.BLOCK + 1)), "directories", emptyList<Any>(), "totalBytes", FlashFiles.BLOCK + 1)
        val input = Wire.obj("manifest", manifest, "manifestHash", hash(Wire.bytes(Wire.json(manifest))), "peerDeviceId", peer, "resume", false)
        val partition = profile(); val first = store(partition); first.approvePeer(peer)
        val selected = first.destination(input, destinationTree); val block = ByteArray(FlashFiles.BLOCK) { 42 }
        first.call("write-block", Wire.obj("receiveId", selected["receiveId"], "fileId", fileId, "offset", 0, "data", Wire.b64(block), "sha256", hash(block))); first.close()
        val reopened = store(partition); reopened.approvePeer("c".repeat(32))
        val wrong = LinkedHashMap(input).apply { put("resume", true); put("peerDeviceId", "c".repeat(32)) }
        expectFailure { reopened.destination(wrong, destinationTree) }
        RandomAccessFile(File(first.root, "$transfer/$fileId.part"), "rw").use { it.seek(17); it.write(99); it.fd.sync() }
        reopened.approvePeer(peer)
        val resume = LinkedHashMap(input).apply { put("resume", true) }
        expectFailure { reopened.destination(resume, destinationTree) }
        assertFalse("An invalid durable block is never published", File(destinationFolder, "partial.bin").exists())
    }

    companion object { private const val AUTHORITY = "black.mouse.home.test.flash.files" }
}
