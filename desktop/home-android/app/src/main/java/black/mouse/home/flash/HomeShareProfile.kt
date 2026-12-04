package black.mouse.home.flash

import org.json.JSONObject

/** Exact negotiated ceilings. Omitting the optional profile retains the v1 limits. */
enum class HomeShareProfile(val maxBytes: Int, val maxWidth: Int, val maxHeight: Int, val maxImages: Int, val fps: Int) {
    LEGACY(131072, 640, 960, 12, 2),
    LATEST(786432, 1920, 1920, 12, 10);

    fun budget(value: Int?): Int {
        require(value == null || (this == LATEST && value in 32768..maxBytes)) { "Некорректный размер кадра Дома." }
        return value ?: maxBytes
    }
    fun pixelLimit(width: Int, height: Int): Long = minOf(2L * maxWidth * maxHeight,
        2L * width * height + 2L * (width + height) * maxImages)
    fun json(): JSONObject {
        check(this == LATEST)
        return JSONObject().put("v", 1).put("mode", "latest-frame").put("maxBytes", maxBytes)
            .put("maxWidth", maxWidth).put("maxHeight", maxHeight).put("maxImages", maxImages).put("fps", fps)
    }
    companion object {
        fun parse(value: JSONObject?): HomeShareProfile {
            if (value == null) return LEGACY
            val expected = LATEST.json()
            require(value.keys().asSequence().toSet() == expected.keys().asSequence().toSet()) { "Некорректный режим показа." }
            expected.keys().forEach { key ->
                val wanted = expected.get(key); val actual = value.get(key)
                if (wanted is Int) require((actual is Int || actual is Long) && (actual as Number).toLong() == wanted.toLong())
                else require(actual == wanted)
            }
            return LATEST
        }
    }
}
