package black.mouse.home.engine

/** Inspect the complete, already bounded thumbnail. Sparse probes can miss a
 * real heading/input at the edge of an otherwise white page. Leave a previous
 * successful frame intact only for an actually uniform empty compositor buffer.
 */
internal fun previewHasContent(pixels: IntArray): Boolean {
    var onlyWhite = true
    var onlyBlack = true
    var onlyTransparent = true
    for (pixel in pixels) {
        if (pixel != -1) onlyWhite = false
        if (pixel != -0x1000000) onlyBlack = false
        if (pixel ushr 24 >= 200) onlyTransparent = false
        if (!onlyWhite && !onlyBlack && !onlyTransparent) return true
    }
    return false
}
