package black.mouse.home.model

import android.content.Context
import org.json.JSONArray
import java.util.Locale

/** Same 72 language identifiers as desktop. A locale is selectable only with a translation. */
data class HomeLanguage(val code: String, val label: String, val english: String, val russian: String, val available: Boolean)

object HomeLanguages {
    val translated = setOf("ru", "en")
    fun initial(saved: String?, device: Locale = Locale.getDefault()): String =
        saved?.takeIf { it in translated } ?: device.language.takeIf { it in translated } ?: "en"

    fun catalog(context: Context): List<HomeLanguage> {
        val values = JSONArray(context.assets.open("interface-languages.json").bufferedReader().use { it.readText() })
        return (0 until values.length()).map { index ->
            val item = values.getJSONObject(index)
            HomeLanguage(item.getString("code"), item.getString("label"), item.getString("english"), item.getString("russian"),
                item.optBoolean("available") && item.getString("code") in translated)
        }
    }
}
