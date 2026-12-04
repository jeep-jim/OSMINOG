package black.mouse.home.flash

import android.graphics.BitmapFactory
import android.util.Base64
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream

/** Only bounded JPEG image bytes may cross the packaged WebView's data-URL resource boundary. */
internal object FlashImageResource {
    private const val PREFIX = "data:image/jpeg;base64,"
    fun response(address: String, method: String, mainFrame: Boolean, profile: HomeShareProfile = HomeShareProfile.LEGACY): WebResourceResponse {
        try {
            require(method == "GET" && !mainFrame && address.startsWith(PREFIX) && address.length <= PREFIX.length + ((profile.maxBytes + 2) / 3) * 4)
            val encoded = address.substring(PREFIX.length)
            require(encoded.isNotEmpty() && encoded.matches(Regex("^[A-Za-z0-9+/]+={0,2}$")))
            val bytes = Base64.decode(encoded, Base64.NO_WRAP)
            require(bytes.size in 12..profile.maxBytes)
            val canonical = Base64.encodeToString(bytes, Base64.NO_WRAP)
            require(encoded == canonical || encoded == canonical.trimEnd('='))
            val (width, height) = HomeShareProvider.jpegSize(bytes, profile)
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            require(bounds.outMimeType == "image/jpeg" && bounds.outWidth == width && bounds.outHeight == height)
            return WebResourceResponse("image/jpeg", null, 200, "OK",
                mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"), ByteArrayInputStream(bytes))
        } catch (_: Exception) {
            return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }
}
