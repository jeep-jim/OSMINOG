package black.mouse.home.model

import java.net.URI
import java.net.URLDecoder

/** Plain JVM contract check: compile with SearchEngines.kt and HomeUrls.kt. No Android/network needed. */
fun main() {
    val expected = mapOf(
        "google" to ("www.google.com" to "q"),
        "yandex" to ("yandex.ru" to "text"),
        "duckduckgo" to ("duckduckgo.com" to "q"),
        "bing" to ("www.bing.com" to "q"),
        "baidu" to ("www.baidu.com" to "wd"),
        "naver" to ("search.naver.com" to "query"),
        "seznam" to ("search.seznam.cz" to "q"),
        "coccoc" to ("coccoc.com" to "query"),
        "ecosia" to ("www.ecosia.org" to "q"),
        "brave" to ("search.brave.com" to "q"),
        "yahoo" to ("search.yahoo.com" to "p"),
        "yahoo-jp" to ("search.yahoo.co.jp" to "p")
    )
    check(SearchEngines.ids == expected.keys)
    check(SearchEngines.all.size == expected.size)
    check(SearchEngines.choices(true).map { it.first }.toSet() == expected.keys)
    check(SearchEngines.choices(false).map { it.first }.toSet() == expected.keys)
    check(SearchEngines.choices(true).first { it.first == "yandex" }.second == "Яндекс")
    val query = "сыр & cheese+ 東京 한글 Việt Nam ? # / %"
    val direct = "https://example.com/a%2Fb?term=fish%26chips#section"
    for ((id, target) in expected) {
        // Every saved supported ID survives validation; choosing another country
        // is only a recommendation and does not mutate this explicit choice.
        check(SearchEngines.normalize(id) == id)
        SearchEngines.recommendedForCountry("CN")
        check(SearchEngines.normalize(id) == id)
        val uri = URI(requireNotNull(HomeUrls.address(query, id)))
        check(uri.scheme == "https" && uri.host == target.first) { "Wrong provider for $id" }
        check(uri.rawFragment == null) { "Query escaped into the fragment for $id" }
        val params = uri.rawQuery.split('&').map { it.split('=', limit = 2) }
        val selected = params.filter { it[0] == target.second }
        check(selected.size == 1)
        check(URLDecoder.decode(selected.single()[1], "UTF-8") == query) { "Encoding changed for $id" }
        check(HomeUrls.address(direct, id) == direct) { "Provider changed URL navigation for $id" }
        check(HomeUrls.address("javascript:alert(1)", id) == null)
        check(HomeUrls.address("file:///private/file", id) == null)
        check(HomeUrls.address("", id) == HomeUrls.START)
    }
    check(SearchEngines.DEFAULT_ID == "google")
    check(SearchEngines.normalize(null) == "google")
    check(SearchEngines.normalize("unknown-provider") == "google")
    check(HomeUrls.address("mouse browser") == "https://www.google.com/search?q=mouse+browser")
    check(SearchEngines.recommendedForCountry(" cn ") == "baidu")
    check(SearchEngines.recommendedForCountry("KR") == "naver")
    check(SearchEngines.recommendedForCountry("JP") == "yahoo-jp")
    check(SearchEngines.recommendedForCountry("US") == "yahoo")
    check(SearchEngines.recommendedForCountry(null) == null)
    check(SearchEngines.recommendedForCountry("ZZ") == null)
    check(!HomeUrls.safeToRemember("https://example.com/callback?access_token=private"))
    println("SearchEnginesContractTest PASS: 12 providers, UTF-8 round trips, selection/default preservation and URL safety")
}
