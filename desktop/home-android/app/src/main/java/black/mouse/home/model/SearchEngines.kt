package black.mouse.home.model

import java.net.URLEncoder
import java.util.Locale

/** Shared by navigation, saved profiles and both search-provider menus. */
data class SearchEngineDefinition(
    val id: String,
    val name: String,
    val queryPrefix: String,
    val querySuffix: String = ""
) {
    fun searchUrl(query: String): String = queryPrefix + URLEncoder.encode(query, "UTF-8") + querySuffix
}

object SearchEngines {
    // Existing profiles and new guests retain their previous default. Region presets
    // are suggestions for an explicit choice, never automatic location-based changes.
    const val DEFAULT_ID = "google"
    const val GLOBAL_ALTERNATIVE_ID = "brave"
    val all = listOf(
        SearchEngineDefinition("google", "Google", "https://www.google.com/search?q="),
        SearchEngineDefinition("yandex", "Yandex", "https://yandex.ru/search/?text="),
        SearchEngineDefinition("duckduckgo", "DuckDuckGo", "https://duckduckgo.com/?q="),
        SearchEngineDefinition("bing", "Bing", "https://www.bing.com/search?q="),
        SearchEngineDefinition("baidu", "Baidu", "https://www.baidu.com/s?wd=", "&ie=utf-8"),
        SearchEngineDefinition("naver", "Naver", "https://search.naver.com/search.naver?where=nexearch&ie=utf-8&query="),
        SearchEngineDefinition("seznam", "Seznam", "https://search.seznam.cz/?q="),
        SearchEngineDefinition("coccoc", "Cốc Cốc", "https://coccoc.com/search?query="),
        SearchEngineDefinition("ecosia", "Ecosia", "https://www.ecosia.org/search?q="),
        SearchEngineDefinition("brave", "Brave Search", "https://search.brave.com/search?q="),
        SearchEngineDefinition("yahoo", "Yahoo", "https://search.yahoo.com/search?p="),
        SearchEngineDefinition("yahoo-jp", "Yahoo! JAPAN", "https://search.yahoo.co.jp/search?p=", "&ei=UTF-8")
    )
    private val byId = all.associateBy { it.id }
    val ids: Set<String> = byId.keys
    // Schema 1 is deployed to older clients and the service. New providers stay
    // local until a separate capability/schema rollout is available.
    val schema1Ids = setOf("google", "yandex", "bing", "duckduckgo")
    val regionPresets = mapOf(
        "CN" to "baidu", "KR" to "naver", "CZ" to "seznam", "VN" to "coccoc",
        "DE" to "ecosia", "JP" to "yahoo-jp", "US" to "yahoo"
    )

    fun normalize(id: String?): String = id?.takeIf { it in ids } ?: DEFAULT_ID
    fun searchUrl(query: String, id: String = DEFAULT_ID): String = byId.getValue(normalize(id)).searchUrl(query)
    fun choices(ru: Boolean): List<Pair<String, String>> = all.map { it.id to if (ru && it.id == "yandex") "Яндекс" else it.name }
    fun recommendedForCountry(country: String?): String? = country?.trim()?.uppercase(Locale.ROOT)?.let(regionPresets::get)
}

/** Current local choice plus the last choice safe for the unchanged schema-1 wire. */
data class SearchEngineSelection(val engine: String, val syncEngine: String) {
    init {
        require(engine in SearchEngines.ids && syncEngine in SearchEngines.schema1Ids)
        require(engine !in SearchEngines.schema1Ids || engine == syncEngine)
    }
    fun choose(id: String): SearchEngineSelection = restore(id, syncEngine)

    fun applySchema1(remoteEngine: String): SearchEngineSelection {
        require(remoteEngine in SearchEngines.schema1Ids)
        return SearchEngineSelection(if (engine in SearchEngines.schema1Ids) remoteEngine else engine, remoteEngine)
    }

    companion object {
        fun restore(engine: String?, savedSyncEngine: String? = null): SearchEngineSelection {
            val local = SearchEngines.normalize(engine)
            val compatible = local.takeIf { it in SearchEngines.schema1Ids }
                ?: savedSyncEngine?.takeIf { it in SearchEngines.schema1Ids }
                ?: SearchEngines.DEFAULT_ID
            return SearchEngineSelection(local, compatible)
        }
    }
}
