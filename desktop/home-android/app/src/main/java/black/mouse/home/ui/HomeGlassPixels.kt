package black.mouse.home.ui

/** Three separable box passes approximate a Gaussian. Linear work and bounded memory. */
internal object GlassPixels {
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
        fun index(line: Int, position: Int) = if (horizontal) line * width + position else position * width + line
        val count = radius * 2 + 1
        for (line in 0 until lines) {
            var a = 0; var r = 0; var g = 0; var b = 0
            fun add(position: Int, sign: Int) {
                val color = source[index(line, position.coerceIn(0, length - 1))]
                a += (color ushr 24) * sign; r += ((color ushr 16) and 255) * sign
                g += ((color ushr 8) and 255) * sign; b += (color and 255) * sign
            }
            for (position in -radius..radius) add(position, 1)
            for (position in 0 until length) {
                target[index(line, position)] = ((a / count) shl 24) or ((r / count) shl 16) or ((g / count) shl 8) or (b / count)
                add(position - radius, -1); add(position + radius + 1, 1)
            }
        }
    }
}
