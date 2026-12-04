package black.mouse.home.flash

import android.content.Intent
import android.os.Process
import android.provider.DocumentsContract
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest

/** Run these two methods in separate instrumentations with am force-stop between. */
@RunWith(AndroidJUnit4::class)
class FlashProcessRestartTest {
    private val target = InstrumentationRegistry.getInstrumentation().targetContext
    private val fixture get() = File(target.filesDir, "flash-saf-fixture/process-restart55")
    private val record get() = File(target.filesDir, "flash-process-restart55.json")
    private val evidence get() = File(target.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val sourceTree get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "process-restart55/source")
    private val receiveTree get() = DocumentsContract.buildTreeDocumentUri(AUTHORITY, "process-restart55/receive")
    private fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it.toInt() and 255) }
    private fun payload() = ByteArray(2 * FlashFiles.BLOCK + 91) { ((it * 19 + 7) % 251).toByte() }
    private fun grant() {
        for (uri in listOf(sourceTree, receiveTree)) target.grantUriPermission(target.packageName, uri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
    }

    @Test fun prepareTransferCheckpoint() {
        for (profile in listOf(SENDER_PROFILE, RECEIVER_PROFILE)) {
            val old = FlashFiles(target, profile)
            old.close()
            old.root.deleteRecursively()
            old.downloads.root.deleteRecursively()
        }
        fixture.deleteRecursively()
        File(fixture, "source").mkdirs()
        File(fixture, "receive").mkdirs()
        val bytes = payload()
        File(fixture, "source/payload.bin").writeBytes(bytes)
        grant()
        val savedBytes = "Verified Flash download before process death.\n".toByteArray()
        val savedTransfer = "f".repeat(32); val savedFile = "a".repeat(32)
        val completed = FlashFiles(target, RECEIVER_PROFILE)
        try {
            completed.approvePeer(SENDER)
            val manifest = Wire.obj("v", 1, "transferId", savedTransfer,
                "files", listOf(Wire.obj("id", savedFile, "path", "finished-before-restart.txt", "size", savedBytes.size)),
                "directories", emptyList<Any>(), "totalBytes", savedBytes.size)
            val dest = completed.destination(Wire.obj("manifest", manifest, "manifestHash", hash(Wire.bytes(Wire.json(manifest))), "peerDeviceId", SENDER, "resume", false), receiveTree)
            completed.call("write-block", Wire.obj("receiveId", dest["receiveId"], "fileId", savedFile, "offset", 0, "data", Wire.b64(savedBytes), "sha256", hash(savedBytes)))
            completed.call("complete-file", Wire.obj("receiveId", dest["receiveId"], "fileId", savedFile, "sha256", hash(savedBytes)))
            completed.call("finish", Wire.obj("receiveId", dest["receiveId"]))
        } finally { completed.close() }
        val savedDownload = FlashDownloads(target, RECEIVER_PROFILE).list().single()
        val sender = FlashFiles(target, SENDER_PROFILE)
        val receiver = FlashFiles(target, RECEIVER_PROFILE)
        try {
            val selected = sender.selectFolder(sourceTree)
            val manifest = Wire.`object`(selected["manifest"])
            val file = Wire.`object`(Wire.array(manifest["files"]).single())
            sender.approvePeer(RECEIVER)
            sender.call("bind-peer", Wire.obj("sourceId", selected["sourceId"], "peerDeviceId", RECEIVER))
            receiver.approvePeer(SENDER)
            val dest = receiver.destination(Wire.obj("manifest", manifest, "manifestHash", selected["manifestHash"], "peerDeviceId", SENDER, "resume", false), receiveTree)
            val first = sender.call("read-block", Wire.obj("sourceId", selected["sourceId"], "fileId", file["id"], "offset", 0, "length", FlashFiles.BLOCK))
            val ack = receiver.call("write-block", Wire.obj("receiveId", dest["receiveId"], "fileId", file["id"], "offset", 0, "data", first["data"], "sha256", first["sha256"]))
            assertEquals(FlashFiles.BLOCK.toLong(), Wire.integer(ack["offset"]))
            assertFalse(File(fixture, "receive/payload.bin").exists())
            val metadata = JSONObject(Wire.json(Wire.obj("fixture", true, "pid", Process.myPid(), "transferId", manifest["transferId"],
                "manifestHash", selected["manifestHash"], "oldSourceId", selected["sourceId"], "oldReceiveId", dest["receiveId"],
                "offset", ack["offset"], "bytes", bytes.size, "sha256", hash(bytes),
                "completedTransferId", savedTransfer, "completedFileId", savedFile, "completedUri", savedDownload.uri.toString(),
                "completedSha256", savedDownload.sha256, "completedReceivedAt", savedDownload.receivedAt)))
            record.outputStream().use { it.write(metadata.toString().toByteArray()); it.fd.sync() }
            File(evidence, "flash-process-prepare.json").writeText(JSONObject().put("fixture", true).put("pid", Process.myPid())
                .put("checkpointBytes", FlashFiles.BLOCK).put("totalBytes", bytes.size).put("sha256", hash(bytes))
                .put("completedDownloadCount", 1).toString(2))
        } finally { sender.close(); receiver.close() }
    }

    @Test fun resumeAfterProcessDeath() {
        check(record.isFile) { "Run prepareTransferCheckpoint, force-stop the app, then run resumeAfterProcessDeath" }
        val metadata = JSONObject(record.readText())
        assertTrue(metadata.getBoolean("fixture"))
        assertNotEquals("Runner must have killed the original app process", metadata.getInt("pid"), Process.myPid())
        val history = FlashDownloads(target, RECEIVER_PROFILE)
        val saved = history.list().single()
        assertEquals(metadata.getString("completedTransferId"), saved.transferId)
        assertEquals(metadata.getString("completedFileId"), saved.fileId)
        assertEquals(metadata.getString("completedUri"), saved.uri.toString())
        assertEquals(metadata.getString("completedSha256"), saved.sha256)
        assertEquals(metadata.getLong("completedReceivedAt"), saved.receivedAt)
        assertTrue("A different profile never sees received files", FlashDownloads(target, SENDER_PROFILE).list().isEmpty())
        grant()
        assertEquals(saved.uri, history.fileIntent(saved.transferId, saved.fileId).data)
        target.contentResolver.openInputStream(saved.uri).use { assertEquals(saved.sha256, hash(requireNotNull(it).readBytes())) }
        val sender = FlashFiles(target, SENDER_PROFILE)
        val receiver = FlashFiles(target, RECEIVER_PROFILE)
        try {
            val selected = sender.resumeSource(metadata.getString("transferId"))
            assertNotEquals(metadata.getString("oldSourceId"), selected["sourceId"])
            assertEquals(metadata.getString("manifestHash"), selected["manifestHash"])
            sender.approvePeer(RECEIVER)
            sender.call("bind-peer", Wire.obj("sourceId", selected["sourceId"], "peerDeviceId", RECEIVER))
            receiver.approvePeer(SENDER)
            val manifest = Wire.`object`(selected["manifest"])
            val dest = receiver.destination(Wire.obj("manifest", manifest, "manifestHash", selected["manifestHash"], "peerDeviceId", SENDER, "resume", true), receiveTree)
            assertNotEquals(metadata.getString("oldReceiveId"), dest["receiveId"])
            val file = Wire.`object`(Wire.array(manifest["files"]).single())
            var offset = Wire.integer(Wire.`object`(Wire.array(dest["offsets"]).single())["offset"])
            val resumedOffset = offset
            assertEquals(metadata.getLong("offset"), offset)
            val size = Wire.integer(file["size"])
            while (offset < size) {
                val next = sender.call("read-block", Wire.obj("sourceId", selected["sourceId"], "fileId", file["id"], "offset", offset, "length", minOf(FlashFiles.BLOCK.toLong(), size - offset)))
                val receipt = receiver.call("write-block", Wire.obj("receiveId", dest["receiveId"], "fileId", file["id"], "offset", offset, "data", next["data"], "sha256", next["sha256"]))
                offset = Wire.integer(receipt["offset"])
            }
            val final = sender.call("source-hash", Wire.obj("sourceId", selected["sourceId"], "fileId", file["id"]))
            receiver.call("complete-file", Wire.obj("receiveId", dest["receiveId"], "fileId", file["id"], "sha256", final["sha256"]))
            receiver.call("finish", Wire.obj("receiveId", dest["receiveId"]))
            sender.call("finish", Wire.obj("sourceId", selected["sourceId"]))
            val published = File(fixture, "receive/payload.bin").readBytes()
            assertEquals(metadata.getInt("bytes"), published.size)
            assertEquals(metadata.getString("sha256"), hash(published))
            assertArrayEquals(File(fixture, "source/payload.bin").readBytes(), published)
            assertEquals("Both finished receipts survive in unified download history", 2, FlashDownloads(target, RECEIVER_PROFILE).refresh().size)
            File(evidence, "flash-process-restart.json").writeText(JSONObject().put("fixture", true).put("processBefore", metadata.getInt("pid"))
                .put("processAfter", Process.myPid()).put("resumedOffset", resumedOffset).put("verifiedBytes", published.size)
                .put("sha256", hash(published)).put("freshSourceCapability", true).put("freshReceiveCapability", true)
                .put("newPeerApprovalRequired", true).put("automaticReconnect", false)
                .put("receivedDownloadsSurviveProcessDeath", true).put("receivedDownloadUrisVerified", true).put("receivedDownloadCount", 2).toString(2))
        } finally {
            sender.close(); receiver.close()
            sender.root.deleteRecursively(); receiver.root.deleteRecursively(); sender.downloads.root.deleteRecursively(); receiver.downloads.root.deleteRecursively(); fixture.deleteRecursively(); record.delete()
        }
    }

    companion object {
        private const val AUTHORITY = "black.mouse.home.test.flash.files"
        private const val SENDER_PROFILE = "guest-00000000-0000-0000-0000-000000006551"
        private const val RECEIVER_PROFILE = "guest-00000000-0000-0000-0000-000000006552"
        private const val SENDER = "11111111111111111111111111111111"
        private const val RECEIVER = "22222222222222222222222222222222"
    }
}
