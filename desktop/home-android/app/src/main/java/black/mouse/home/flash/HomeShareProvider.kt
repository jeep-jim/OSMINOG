package black.mouse.home.flash

import android.content.Intent
import android.app.KeyguardManager
import android.os.PowerManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import black.mouse.home.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.lang.ref.WeakReference
import java.security.SecureRandom
import kotlin.coroutines.resume

/** Captures only a currently visible ordinary Gecko page. No OS, shell, cache or private capture. */
object HomeShareProvider {
    private var home = WeakReference<MainActivity>(null)
    private var grant: String? = null
    private var generation = 0L
    private var receiveGeneration = 0L
    private var peerProfile: String? = null
    var peerPreview by mutableStateOf<Bitmap?>(null)
        private set
    var sharing by mutableStateOf(false)
        private set
    var activeProfile by mutableStateOf<String?>(null)
        private set

    /** Called on the Android main thread. The active permission never outlives its browser Activity. */
    fun attach(activity: MainActivity) { home = WeakReference(activity) }
    fun detach(activity: MainActivity) {
        if (home.get() !== activity) return
        stop(); clearPeer(); home.clear()
    }
    fun start(profileKey: String): JSONObject {
        val activity = home.get() ?: error("Сначала открой Дом Мауса.")
        check(!activity.isFinishing && !activity.isDestroyed && activity.home.profileKey == profileKey &&
            activity.home.welcomeComplete && activity.accountReady && !activity.startupLocked && !activity.home.privateMode) {
            "Показ доступен только из открытого обычного Дома."
        }
        stop()
        grant = ByteArray(16).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it.toInt() and 255) }
        activeProfile = profileKey; sharing = true; generation++
        // This is reached only from the explicit trusted Flash “Show my Home” action.
        activity.startActivity(Intent(activity, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        return JSONObject().put("ok", true).put("grantId", grant)
    }
    fun stop(profileKey: String? = null) {
        if (profileKey != null && activeProfile != profileKey) return
        sharing = false; activeProfile = null; grant = null; generation++
    }
    fun clearPeer(profileKey: String? = null) {
        if (profileKey != null && peerProfile != profileKey) return
        receiveGeneration++; peerProfile = null; peerPreview = null
    }
    fun previewFor(profileKey: String): Bitmap? = peerPreview.takeIf { peerProfile == profileKey }

    /** Authentication is checked by FlashRuntime; this second boundary prevents stale-profile UI. */
    suspend fun preview(profileKey: String, frame: JSONObject?): JSONObject = withContext(Dispatchers.Main) {
        if (frame == null) { clearPeer(profileKey); return@withContext JSONObject().put("ok", true) }
        val activity = home.get() ?: return@withContext JSONObject().put("ok", false)
        fun allowed() = home.get() === activity && !activity.isFinishing && !activity.isDestroyed &&
            activity.home.profileKey == profileKey && activity.home.welcomeComplete && activity.accountReady &&
            !activity.startupLocked && !activity.home.privateMode
        if (!allowed()) { clearPeer(profileKey); return@withContext JSONObject().put("ok", false) }
        if (peerProfile != profileKey) { clearPeer(); peerProfile = profileKey }
        val permission = receiveGeneration
        val bitmap = withContext(Dispatchers.Default) { decodePreview(frame) }
        if (!allowed() || permission != receiveGeneration || peerProfile != profileKey) {
            bitmap.recycle(); return@withContext JSONObject().put("ok", false)
        }
        // Compose may still draw the previous bitmap for this frame. Its memory is reclaimed by GC.
        peerPreview = bitmap
        JSONObject().put("ok", true)
    }
    suspend fun frame(profileKey: String, grantId: String): JSONObject = withContext(Dispatchers.Main) {
        if (!sharing || activeProfile != profileKey || grant != grantId) return@withContext unavailable(stopped = true)
        val activity = home.get() ?: return@withContext unavailable(stopped = true)
        if (activity.home.profileKey != profileKey || activity.home.privateMode || activity.startupLocked) {
            stop(profileKey); return@withContext unavailable(stopped = true)
        }
        if (!unlocked(activity)) return@withContext unavailable()
        val view = activity.visibleSharedBrowser() ?: return@withContext unavailable()
        val session = view.session ?: return@withContext unavailable()
        val epoch = activity.controller.documentEpoch; val permission = generation
        val id = activity.home.activeWindowId
        val capture = withTimeoutOrNull(1800) {
            suspendCancellableCoroutine<Bitmap?> { continuation ->
                try {
                    view.capturePixels().accept({ bitmap ->
                        if (continuation.isActive) continuation.resume(bitmap) else bitmap?.recycle()
                    }, { if (continuation.isActive) continuation.resume(null) })
                } catch (_: Exception) { if (continuation.isActive) continuation.resume(null) }
            }
        } ?: return@withContext unavailable()
        fun stillVisible() = sharing && grant == grantId && activeProfile == profileKey && generation == permission &&
            home.get() === activity && !activity.isFinishing && !activity.isDestroyed && activity.home.profileKey == profileKey &&
            activity.home.activeWindowId == id && activity.controller.documentEpoch == epoch &&
            unlocked(activity) && activity.visibleSharedBrowser() === view && view.session === session
        if (!stillVisible()) { capture.recycle(); return@withContext unavailable() }
        val packed = withContext(Dispatchers.Default) { encode(capture) }
        if (!stillVisible()) return@withContext unavailable()
        packed ?: unavailable()
    }
    private fun unlocked(activity: MainActivity) =
        (activity.getSystemService(PowerManager::class.java)?.isInteractive == true) &&
            (activity.getSystemService(KeyguardManager::class.java)?.isDeviceLocked == false)
    private fun unavailable(stopped: Boolean = false) = JSONObject().put("ready", false).apply { if (stopped) put("stopped", true) }
    private data class Tile(val x: Int, val y: Int, val width: Int, val height: Int, val bytes: ByteArray)
    private fun exactKeys(value: JSONObject, vararg names: String) {
        require(value.keys().asSequence().toSet() == names.toSet()) { "Некорректный кадр Дома." }
    }
    private fun number(value: JSONObject, name: String, min: Int, max: Int): Int {
        val raw = value.get(name)
        require((raw is Int || raw is Long) && (raw as Number).toLong() in min.toLong()..max.toLong()) { "Размер кадра Дома превышает ограничение." }
        return (raw as Number).toInt()
    }
    internal fun jpegSize(bytes: ByteArray): Pair<Int, Int> {
        fun byte(index: Int) = bytes[index].toInt() and 255
        require(bytes.size in 12..131072 && byte(0) == 255 && byte(1) == 216 && byte(bytes.size - 2) == 255 && byte(bytes.size - 1) == 217)
        var offset = 2
        while (offset + 4 <= bytes.size) {
            require(byte(offset++) == 255)
            while (offset < bytes.size && byte(offset) == 255) offset++
            require(offset + 3 <= bytes.size)
            val marker = byte(offset++)
            require(marker != 217 && marker != 218 && marker != 0 && marker != 216 && marker != 1 && marker !in 208..215)
            val length = (byte(offset) shl 8) or byte(offset + 1)
            require(length >= 2 && offset + length <= bytes.size)
            if (marker in setOf(192, 193, 194)) {
                require(length >= 8 && byte(offset + 2) == 8)
                val height = (byte(offset + 3) shl 8) or byte(offset + 4)
                val width = (byte(offset + 5) shl 8) or byte(offset + 6)
                require(width in 1..640 && height in 1..960)
                return width to height
            }
            offset += length
        }
        error("Некорректный JPEG кадра Дома.")
    }
    private fun decodePreview(frame: JSONObject): Bitmap {
        exactKeys(frame, "width", "height", "images")
        val width = number(frame, "width", 1, 640); val height = number(frame, "height", 1, 960)
        val images = frame.getJSONArray("images"); require(images.length() in 1..12)
        var total = 0
        val tiles = (0 until images.length()).map { index ->
            val value = images.getJSONObject(index)
            exactKeys(value, "x", "y", "width", "height", "data")
            val x = number(value, "x", 0, width - 1); val y = number(value, "y", 0, height - 1)
            val tileWidth = number(value, "width", 1, width - x); val tileHeight = number(value, "height", 1, height - y)
            val encoded = value.get("data")
            require(encoded is String && encoded.length <= 174763 && encoded.matches(Regex("^[A-Za-z0-9_-]+$")))
            val bytes = Base64.decode(encoded, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
            total += bytes.size; require(total <= 131072)
            // Validate dimensions before asking the platform decoder to allocate pixels.
            require(jpegSize(bytes) == (tileWidth to tileHeight))
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            require(bounds.outMimeType == "image/jpeg" && bounds.outWidth == tileWidth && bounds.outHeight == tileHeight)
            Tile(x, y, tileWidth, tileHeight, bytes)
        }
        val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(result); canvas.drawColor(Color.rgb(24, 25, 30))
            for (tile in tiles) {
                val bitmap = BitmapFactory.decodeByteArray(tile.bytes, 0, tile.bytes.size) ?: error("Не удалось открыть кадр Дома.")
                try {
                    require(bitmap.width == tile.width && bitmap.height == tile.height)
                    canvas.drawBitmap(bitmap, tile.x.toFloat(), tile.y.toFloat(), null)
                } finally { bitmap.recycle() }
            }
            return result
        } catch (error: Exception) { result.recycle(); throw error }
    }
    private fun encode(original: Bitmap): JSONObject? {
        var resized: Bitmap? = null
        try {
            if (original.width <= 0 || original.height <= 0) return null
            var scale = minOf(1f, 640f / original.width, 960f / original.height)
            repeat(3) {
                val width = maxOf(1, (original.width * scale).toInt())
                val height = maxOf(1, (original.height * scale).toInt())
                resized = Bitmap.createScaledBitmap(original, width, height, true)
                for (quality in intArrayOf(65, 45, 30)) {
                    val output = ByteArrayOutputStream(131072)
                    val valid = resized!!.compress(Bitmap.CompressFormat.JPEG, quality, output)
                    val bytes = output.toByteArray()
                    if (valid && bytes.size in 12..131072) {
                        val data = Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
                        return JSONObject().put("ready", true).put("width", width).put("height", height)
                            .put("images", JSONArray().put(JSONObject().put("x", 0).put("y", 0).put("width", width).put("height", height).put("data", data)))
                    }
                }
                if (resized !== original) resized?.recycle()
                resized = null; scale *= .72f
            }
            return null
        } finally {
            if (resized !== original) resized?.recycle()
            original.recycle()
        }
    }
}
