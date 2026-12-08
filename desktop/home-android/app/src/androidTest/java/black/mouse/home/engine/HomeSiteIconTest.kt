package black.mouse.home.engine

import android.graphics.Bitmap
import android.graphics.Color
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Real Android decoders: normal site PNGs and the two common ICO encodings. */
@RunWith(AndroidJUnit4::class)
class HomeSiteIconTest {
    private fun ico(image: ByteArray, width: Int, height: Int): ByteArray {
        val data = ByteBuffer.allocate(22 + image.size).order(ByteOrder.LITTLE_ENDIAN)
        data.putShort(0).putShort(1).putShort(1)
        data.put(width.toByte()).put(height.toByte()).put(0).put(0)
        data.putShort(1).putShort(32).putInt(image.size).putInt(22).put(image)
        return data.array()
    }

    @Test fun pngAndPngInsideIcoKeepTheActualSiteImage() {
        val source = Bitmap.createBitmap(48, 48, Bitmap.Config.ARGB_8888)
        source.eraseColor(Color.rgb(34, 117, 201))
        val bytes = ByteArrayOutputStream().also { assertTrue(source.compress(Bitmap.CompressFormat.PNG, 100, it)) }.toByteArray()
        source.recycle()
        for (encoded in listOf(bytes, ico(bytes, 48, 48))) {
            val decoded = requireNotNull(HomeIconDecoder.decode(encoded))
            assertEquals(48, decoded.width); assertEquals(48, decoded.height)
            assertEquals(Color.rgb(34, 117, 201), decoded.getPixel(12, 12))
            decoded.recycle()
        }
    }

    @Test fun bitmapIcoRespectsBottomUpRowsAndTransparencyMask() {
        // 2x2, 24-bit BGR, DWORD-padded rows; AND mask hides the top-right pixel.
        val data = ByteBuffer.allocate(40 + 16 + 8).order(ByteOrder.LITTLE_ENDIAN)
        data.putInt(40).putInt(2).putInt(4).putShort(1).putShort(24)
        data.putInt(0).putInt(16).putInt(0).putInt(0).putInt(0).putInt(0)
        data.put(byteArrayOf(-1, 0, 0, -1, -1, -1, 0, 0)) // bottom: blue, white
        data.put(byteArrayOf(0, 0, -1, 0, -1, 0, 0, 0)) // top: red, green
        data.put(byteArrayOf(0, 0, 0, 0, 64, 0, 0, 0))
        val decoded = requireNotNull(HomeIconDecoder.decode(ico(data.array(), 2, 2)))
        assertEquals(Color.RED, decoded.getPixel(0, 0))
        assertEquals(0, Color.alpha(decoded.getPixel(1, 0)))
        assertEquals(Color.BLUE, decoded.getPixel(0, 1))
        assertEquals(Color.WHITE, decoded.getPixel(1, 1))
        decoded.recycle()
    }

    @Test fun oversizedAndMalformedNetworkIconsAreRejected() {
        assertNull(HomeIconDecoder.decode(ByteArray(262145)))
        assertNull(HomeIconDecoder.decode(byteArrayOf(0, 0, 1, 0, 1)))
        val brokenOffset = ByteBuffer.wrap(ico(ByteArray(40), 32, 32)).order(ByteOrder.LITTLE_ENDIAN)
        brokenOffset.putInt(18, Int.MAX_VALUE)
        assertNull(HomeIconDecoder.decode(brokenOffset.array()))
        val hugeBitmap = ByteBuffer.allocate(40).order(ByteOrder.LITTLE_ENDIAN)
        hugeBitmap.putInt(40).putInt(Int.MAX_VALUE).putInt(4).putShort(1).putShort(32)
        assertNull(HomeIconDecoder.decode(ico(hugeBitmap.array(), 32, 32)))
    }
}
