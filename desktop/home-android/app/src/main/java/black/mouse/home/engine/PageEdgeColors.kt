package black.mouse.home.engine

/** Solid sRGB fills derived from an already validated, ordinary foreground
 * thumbnail. No image, site identifier or color is retained across documents. */
internal data class PageEdgeColors(val top: Int, val bottom: Int) {
    companion object {
        fun fromPreview(pixels: IntArray, width: Int, height: Int, previous: PageEdgeColors?): PageEdgeColors? {
            if (width < 32 || height < 16 || pixels.size != width * height) return null
            // Ignore banners and system insets. Prefer solid fills that recur
            // down the side margins over the interior of a single large card.
            val samples = ArrayList<Int>(1200)
            val votes = HashMap<Int, Int>()
            for (row in 2..29) {
                val y = row * height / 32
                for (column in 0..32) {
                    val color = pixels[y * width + column * (width - 1) / 32]
                    if (color ushr 24 != 255) continue
                    samples.add(color)
                    val weight = if (column <= 1 || column >= 31) 5 else 1
                    votes[color] = (votes[color] ?: 0) + weight
                }
            }
            val winner = votes.maxByOrNull { it.value }
            if (winner != null && winner.value >= 140) {
                val fill = winner.key
                return PageEdgeColors(fill, fill)
            }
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
