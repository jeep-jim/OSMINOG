package black.mouse.home.engine

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import black.mouse.home.model.HomeUrls
import java.net.HttpURLConnection
import java.net.URL
import java.io.ByteArrayOutputStream

/** Fetch only the site's own public icon. No third-party favicon service, cookies or referrer. */
object HomeSiteIcons {
    fun load(page: String, candidate: String? = null): Bitmap? {
        val origin = HomeUrls.origin(page) ?: return null
        if (!origin.startsWith("https://")) return null
        val address = candidate?.takeIf { HomeUrls.origin(it) == origin } ?: "$origin/favicon.ico"
        var connection: HttpURLConnection? = null
        return try {
            connection = URL(address).openConnection() as HttpURLConnection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 5000; connection.readTimeout = 5000
            connection.setRequestProperty("Accept", "image/avif,image/webp,image/png,image/x-icon,image/*;q=0.8")
            if (connection.responseCode != 200 || connection.contentLengthLong > 262144) return null
            val bytes = connection.inputStream.use { input ->
                val output = ByteArrayOutputStream(); val buffer = ByteArray(8192)
                while (output.size() <= 262144) {
                    val count = input.read(buffer, 0, minOf(buffer.size, 262145 - output.size()))
                    if (count < 0) break
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            }
            if (bytes.isEmpty() || bytes.size > 262144) return null
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            if (bounds.outWidth !in 1..2048 || bounds.outHeight !in 1..2048) return null
            val options = BitmapFactory.Options().apply {
                inSampleSize = (maxOf(bounds.outWidth, bounds.outHeight) / 96).coerceAtLeast(1)
            }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        } catch (_: Exception) { null } finally { connection?.disconnect() }
    }
}
