package black.mouse.home.model

import android.content.Context
import org.json.JSONArray
import java.util.Locale

/** Same 72 language identifiers as desktop. A locale is selectable only with a translation. */
data class HomeLanguage(val code: String, val label: String, val english: String, val russian: String, val available: Boolean)

object HomeLanguages {
    val welcomeOptions = linkedMapOf("ru" to "русский","en" to "English","sq" to "shqip","am" to "አማርኛ","ar" to "العربية","hy" to "հայերեն","bn" to "বাংলা","bs" to "bosanski","bg" to "български","my" to "မြန်မာ","ca" to "català","zh-Hans" to "简体中文","zh-Hant" to "繁體中文","hr" to "hrvatski","cs" to "čeština","da" to "dansk","nl" to "Nederlands","et" to "eesti","fi" to "suomi","fr" to "français","ka" to "ქართული","de" to "Deutsch","el" to "Ελληνικά","gu" to "ગુજરાતી","hi" to "हिन्दी","hu" to "magyar","is" to "íslenska","id" to "Indonesia","it" to "italiano","ja" to "日本語","kn" to "ಕನ್ನಡ","kk" to "қазақ тілі","ko" to "한국어","lv" to "latviešu","lt" to "lietuvių","mk" to "македонски","ms" to "Melayu","ml" to "മലയാളം","mr" to "मराठी","mn" to "монгол","nb" to "norsk bokmål","fa" to "فارسی","pl" to "polski","pt-BR" to "Português (Brasil)","pt-PT" to "Português (Portugal)","pa" to "ਪੰਜਾਬੀ","ro" to "română","sr" to "српски","sk" to "slovenčina","sl" to "slovenščina","so" to "Soomaali","es" to "español","sw" to "Kiswahili","sv" to "svenska","fil" to "Filipino / Tagalog","ta" to "தமிழ்","te" to "తెలుగు","th" to "ไทย","tr" to "Türkçe","uk" to "українська","ur" to "اردو","vi" to "Tiếng Việt","he" to "עברית","uz" to "o‘zbek","az" to "azərbaycan","af" to "Afrikaans","eu" to "euskara","gl" to "galego","km" to "ខ្មែរ","lo" to "ລາວ","ne" to "नेपाली","si" to "සිංහල")
    val translated: Set<String> = welcomeOptions.keys
    fun initial(saved: String?, device: Locale = Locale.getDefault()): String =
        saved?.takeIf { it in translated } ?: translated.filter{ device.toLanguageTag()==it || device.toLanguageTag().startsWith(it+"-") }.maxByOrNull{it.length} ?: device.language.takeIf { it in translated } ?: "en"

    fun catalog(context: Context): List<HomeLanguage> {
        val values = JSONArray(context.assets.open("interface-languages.json").bufferedReader().use { it.readText() })
        return (0 until values.length()).map { index ->
            val item = values.getJSONObject(index)
            HomeLanguage(item.getString("code"), item.getString("label"), item.getString("english"), item.getString("russian"),
                item.getString("code") in translated)
        }
    }
}
