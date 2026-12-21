package black.mouse.home.engine

fun main() {
    val w = 360
    val h = 640
    for (fill in listOf(0xff1b222c.toInt(), 0xfff7f7fa.toInt(), 0xff166256.toInt())) {
        val pixels = IntArray(w * h) { i ->
            val x = i % w
            val y = i / w
            when {
                y < 64 -> 0xffff3535.toInt()
                y > 600 -> 0xff252525.toInt()
                x in 16..343 && y % 220 in 10..175 -> 0xff25303c.toInt()
                else -> fill
            }
        }
        val bars = PageEdgeColors.fromPreview(pixels, w, h, null)
        check(bars == PageEdgeColors(fill, fill)) { "Unexpected bars $bars" }
    }
    check(PageEdgeColors.fromPreview(IntArray(0), 0, 0, null) == null)
    println("Both bars matched the page fill in 3 synthetic previews")
}
