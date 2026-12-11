package black.mouse.home.engine

/** Solid sRGB fills derived from an already validated, ordinary foreground
 * thumbnail. No image, site identifier or color is retained across documents. */
internal data class PageEdgeColors(val top: Int, val bottom: Int) {
    companion object {
        fun fromPreview(pixels: IntArray, width: Int, height: Int, previous: PageEdgeColors?): PageEdgeColors? {
            if (width < 32 || height < 16 || pixels.size != width * height) return null
            // Probe inside each edge to ignore a hairline border. Require a
            // majority across two rows so text, photos and video don't drive
            // the bars with arbitrary individual pixel colors.
            val samples = ArrayList<Int>(124)
            fun band(bottom: Boolean): Int? {
                val votes = HashMap<Int, Int>()
                val inset = (height / 240).coerceIn(1, 3)
                for (offset in inset..inset * 2 step inset) {
                    val y = if (bottom) height - 1 - offset else offset
                    for (column in 1..31) {
                        val color = pixels[y * width + column * width / 32]
                        if (color ushr 24 != 255) continue
                        samples.add(color)
                        val count = (votes[color] ?: 0) + 1
                        if (count > 31) return color
                        votes[color] = count
                    }
                }
                return null
            }
            val top = band(false)
            val bottom = band(true)
            val solid = top ?: bottom
            if (solid != null) return PageEdgeColors(top ?: solid, bottom ?: solid)
            // Immersive images / Shorts: keep a stable shade rather than
            // following each changing picture. Compute the muted median once.
            if (previous != null || samples.size < 62) return previous
            fun median(shift: Int) = samples.map { (it ushr shift) and 255 }.sorted()[samples.size / 2]
            val r = median(16)
            val g = median(8)
            val b = median(0)
            val gray = (3 * r + 6 * g + b) / 10
            fun muted(channel: Int) = (3 * gray + channel) / 16
            val shade = 0xff000000.toInt() or (muted(r) shl 16) or (muted(g) shl 8) or muted(b)
            return PageEdgeColors(shade, shade)
        }
    }
}
