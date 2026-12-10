package black.mouse.home.engine

/** The content bridge accepts only opaque sRGB colors, never markup or CSS. */
internal object SiteChromeColor {
    fun parse(value: String?): Int? {
        if (value == null || !Regex("#[0-9a-fA-F]{6}").matches(value)) return null
        return value.substring(1).toIntOrNull(16)?.or(0xff000000.toInt())
    }
}
