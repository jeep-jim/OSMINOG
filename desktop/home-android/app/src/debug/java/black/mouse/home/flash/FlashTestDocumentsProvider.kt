package black.mouse.home.flash

import android.database.Cursor
import android.database.MatrixCursor
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.DocumentsProvider
import java.io.File
import java.io.FileNotFoundException

/** Debug APK only: protected provider for actual SAF stream/fsync acceptance. */
class FlashTestDocumentsProvider : DocumentsProvider() {
    private val root get() = File(requireNotNull(context).filesDir, "flash-saf-fixture").apply { mkdirs() }
    override fun onCreate() = true
    private fun document(id: String): File {
        val file = File(root, id).canonicalFile
        if (id.isEmpty() || id.startsWith('/') || !file.path.startsWith(root.canonicalPath + File.separator)) throw FileNotFoundException()
        return file
    }
    private fun columns(requested: Array<out String>?) = requested ?: arrayOf(
        DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_FLAGS, DocumentsContract.Document.COLUMN_LAST_MODIFIED
    )
    private fun row(cursor: MatrixCursor, id: String, file: File) {
        val row = cursor.newRow()
        cursor.columnNames.forEach { column ->
            row.add(when (column) {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID -> id
                DocumentsContract.Document.COLUMN_DISPLAY_NAME -> file.name
                DocumentsContract.Document.COLUMN_MIME_TYPE -> if (file.isDirectory) DocumentsContract.Document.MIME_TYPE_DIR else "application/octet-stream"
                DocumentsContract.Document.COLUMN_SIZE -> file.length()
                DocumentsContract.Document.COLUMN_FLAGS -> if (file.isDirectory) DocumentsContract.Document.FLAG_DIR_SUPPORTS_CREATE else DocumentsContract.Document.FLAG_SUPPORTS_WRITE or DocumentsContract.Document.FLAG_SUPPORTS_DELETE or DocumentsContract.Document.FLAG_SUPPORTS_RENAME
                DocumentsContract.Document.COLUMN_LAST_MODIFIED -> file.lastModified()
                else -> null
            })
        }
    }
    override fun queryRoots(projection: Array<out String>?): Cursor = MatrixCursor(projection ?: arrayOf(DocumentsContract.Root.COLUMN_ROOT_ID))
    override fun queryDocument(documentId: String, projection: Array<out String>?): Cursor {
        val file = document(documentId)
        if (!file.exists()) throw FileNotFoundException()
        return MatrixCursor(columns(projection)).also { row(it, documentId, file) }
    }
    override fun queryChildDocuments(parentDocumentId: String, projection: Array<out String>?, sortOrder: String?): Cursor {
        val parent = document(parentDocumentId)
        if (!parent.isDirectory) throw FileNotFoundException()
        return MatrixCursor(columns(projection)).also { cursor ->
            parent.listFiles().orEmpty().sortedBy { it.name }.forEach { row(cursor, "$parentDocumentId/${it.name}", it) }
        }
    }
    override fun isChildDocument(parentDocumentId: String, documentId: String) = document(documentId).path.startsWith(document(parentDocumentId).path + File.separator)
    override fun openDocument(documentId: String, mode: String, signal: CancellationSignal?): ParcelFileDescriptor = ParcelFileDescriptor.open(document(documentId), ParcelFileDescriptor.parseMode(mode))
    override fun createDocument(parentDocumentId: String, mimeType: String, displayName: String): String {
        if (displayName.isEmpty() || displayName.contains('/') || displayName == "." || displayName == "..") throw FileNotFoundException()
        val id = "$parentDocumentId/$displayName"; val file = document(id)
        if (file.exists()) throw FileNotFoundException("Refusing overwrite")
        check(if (mimeType == DocumentsContract.Document.MIME_TYPE_DIR) file.mkdir() else file.createNewFile())
        return id
    }
    override fun deleteDocument(documentId: String) { if (!document(documentId).delete()) throw FileNotFoundException() }
    override fun renameDocument(documentId: String, displayName: String): String {
        if (displayName.isEmpty() || displayName.contains('/') || displayName == "." || displayName == "..") throw FileNotFoundException()
        val file = document(documentId); val id = documentId.substringBeforeLast('/') + "/" + displayName; val renamed = document(id)
        if (renamed.exists() || !file.renameTo(renamed)) throw FileNotFoundException("Refusing unsafe rename")
        return id
    }
}
