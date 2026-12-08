package black.mouse.home.ui

import kotlin.math.ceil
import kotlin.math.roundToInt
import kotlin.math.sqrt

internal data class PageGlassSamplingPlan(val width: Int, val height: Int, val blurRadius: Int)

/** Reduce copy pixels while keeping the blur close to its existing physical extent.
 * Three box passes have per-axis variance r * (r + 1) before rescaling.
 */
internal fun pageGlassSamplingPlan(targetWidth: Int, targetHeight: Int): PageGlassSamplingPlan {
    require(targetWidth > 0 && targetHeight > 0)
    val referenceScale = minOf(1f, 384f / targetWidth, 192f / targetHeight)
    val referenceWidth = ceil(targetWidth * referenceScale).toInt().coerceIn(1, 384)
    val referenceHeight = ceil(targetHeight * referenceScale).toInt().coerceIn(1, 192)
    val scale = minOf(1f, 256f / targetWidth, 128f / targetHeight)
    val width = ceil(targetWidth * scale).toInt().coerceIn(1, 256)
    val height = ceil(targetHeight * scale).toInt().coerceIn(1, 128)
    val ratio = minOf(width.toDouble() / referenceWidth, height.toDouble() / referenceHeight)
    val radius = ((sqrt(1.0 + 48.0 * ratio * ratio) - 1.0) / 2.0).roundToInt().coerceIn(2, 3)
    return PageGlassSamplingPlan(width, height, radius)
}

/** Surface-local source and destination rows. The physical surface ends at the
 * clear document edge; only its last real row is extended into protected chrome.
 */
internal data class PageEdgeStrip(val sourceTop: Int, val sourceBottom: Int, val targetTop: Int, val targetBottom: Int)

internal fun bottomPageEdge(surfaceHeight: Int, bottomOverlay: Int): PageEdgeStrip? {
    require(surfaceHeight > 0 && bottomOverlay >= 0 && bottomOverlay <= Int.MAX_VALUE - surfaceHeight)
    if (bottomOverlay == 0) return null
    return PageEdgeStrip(surfaceHeight - 1, surfaceHeight, surfaceHeight, surfaceHeight + bottomOverlay)
}

/** Three separable box passes approximate a Gaussian. Linear work and bounded memory. */
internal object GlassPixels {
    /** Continue the actual edge row into protected chrome without sampling the
     * unrelated chrome pixels or stretching visible document controls.
     */
    fun extendEdgeRow(row: IntArray, height: Int): IntArray {
        require(row.isNotEmpty() && height > 0)
        return IntArray(row.size * height) { row[it % row.size] }
    }

    /** Blend three actual blur radii by distance from the protected edge. The
     * clear end is exactly the source; the protected end is the strongest blur.
     * Three bounded work buffers plus the source, independent of screen size.
     */
    fun progressive(source: IntArray, width: Int, height: Int, edgeAtTop: Boolean): IntArray {
        require(width > 0 && height > 0 && source.size == width * height)
        val gentle = source.copyOf().also { blur(it, width, height, 3) }
        val strong = source.copyOf().also { blur(it, width, height, 9) }
        for (y in 0 until height) {
            val distance = if (height == 1) 1f else if (edgeAtTop) 1f - y.toFloat() / (height - 1) else y.toFloat() / (height - 1)
            val strength = distance * distance * (3f - 2f * distance)
            val blend = if (strength < .5f) strength * 2f else (strength - .5f) * 2f
            for (x in 0 until width) {
                val index = y * width + x
                val first = if (strength < .5f) source[index] else gentle[index]
                val second = if (strength < .5f) gentle[index] else strong[index]
                var color = 0
                for (channel in 0..3) {
                    val shift = channel * 8
                    val a = first ushr shift and 255
                    val b = second ushr shift and 255
                    color = color or ((a + (b - a) * blend).toInt().coerceIn(0, 255) shl shift)
                }
                strong[index] = color
            }
        }
        return strong
    }

    fun roughness(pixels: IntArray, width: Int, height: Int): Double {
        if (width < 2 || height < 1) return 0.0
        var total = 0L
        for (y in 0 until height) for (x in 1 until width) {
            val a = pixels[y * width + x - 1]; val b = pixels[y * width + x]
            total += kotlin.math.abs(((a ushr 16) and 255) - ((b ushr 16) and 255)) +
                kotlin.math.abs(((a ushr 8) and 255) - ((b ushr 8) and 255)) + kotlin.math.abs((a and 255) - (b and 255))
        }
        return total.toDouble() / ((width - 1) * height * 3)
    }

    fun blur(pixels: IntArray, width: Int, height: Int, radius: Int) {
        require(width > 0 && height > 0 && pixels.size == width * height && radius in 1..32)
        val scratch = IntArray(pixels.size)
        repeat(3) {
            pass(pixels, scratch, width, height, radius, horizontal = true)
            pass(scratch, pixels, width, height, radius, horizontal = false)
        }
    }
    private fun pass(source: IntArray, target: IntArray, width: Int, height: Int, radius: Int, horizontal: Boolean) {
        val lines = if (horizontal) height else width
        val length = if (horizontal) width else height
        val stride = if (horizontal) 1 else width
        val count = radius * 2 + 1
        for (line in 0 until lines) {
            val base = if (horizontal) line * width else line
            var a = 0; var r = 0; var g = 0; var b = 0
            // Keep the running sums as primitive locals. A captured add() helper
            // boxes all four channels and accesses their fields for every pixel.
            for (position in -radius..radius) {
                val color = source[base + position.coerceIn(0, length - 1) * stride]
                a += color ushr 24; r += (color ushr 16) and 255
                g += (color ushr 8) and 255; b += color and 255
            }
            var targetIndex = base
            for (position in 0 until length) {
                target[targetIndex] = ((a / count) shl 24) or ((r / count) shl 16) or ((g / count) shl 8) or (b / count)
                val removed = source[base + (position - radius).coerceAtLeast(0) * stride]
                val added = source[base + (position + radius + 1).coerceAtMost(length - 1) * stride]
                a += (added ushr 24) - (removed ushr 24)
                r += ((added ushr 16) and 255) - ((removed ushr 16) and 255)
                g += ((added ushr 8) and 255) - ((removed ushr 8) and 255)
                b += (added and 255) - (removed and 255)
                targetIndex += stride
            }
        }
    }
}
