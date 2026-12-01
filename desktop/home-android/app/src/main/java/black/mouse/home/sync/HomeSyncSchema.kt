package black.mouse.home.sync

import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.keySet
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLDecoder

/** Closed desktop-compatible whitelist. Secrets and private sessions have no fields here. */
object HomeSyncSchema {
    const val MAX_BYTES = 2 * 1024 * 1024
    private val idRegex = Regex("[a-zA-Z0-9_-]{1,100}")
    private val tabRegex = Regex("[a-f0-9-]{36}")
    val SETTINGS = listOf("showBrandName", "showFavicons", "desktopGestures", "downloadBounce", "downloadBadge", "blockAds", "syncWebsiteTheme")
    private val credentialParameter = Regex("^(?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|bearer|password|passwd|secret|client[_-]?secret|authorization|auth[_-]?token|session[_-]?token|api[_-]?key|code[_-]?verifier|device[_-]?code|user[_-]?code|oauth[_-]?(?:token|verifier)|samlresponse|samlart|assertion|signature|sig|awsaccesskeyid|googleaccessid|x-amz-(?:credential|signature|security-token)|x-goog-(?:credential|signature))$", RegexOption.IGNORE_CASE)
    fun safeUrl(value: String, internal: Boolean = false): String {
        text(value, 8192)
        if (internal && value in setOf("about:blank", "mouse://start")) return value
        val u = URI(value); require(u.scheme?.lowercase() in setOf("https", "http") && !u.host.isNullOrBlank() && u.rawUserInfo == null)
        fun keys(s: String?): List<String> = s.orEmpty().split('&').mapNotNull { field -> if (field.isBlank()) null else URLDecoder.decode(field.substringBefore('='), "UTF-8").lowercase() }
        val fragment = u.rawFragment.orEmpty(); val question = fragment.indexOf('?')
        val keys = (keys(u.rawQuery) + keys(fragment) + if (question >= 0) keys(fragment.substring(question + 1)) else emptyList()).toSet()
        require(keys.none { credentialParameter.matches(it) })
        val route = URLDecoder.decode(u.rawPath.orEmpty() + "/" + if (question >= 0) fragment.substring(0, question) else "", "UTF-8")
        val callback = Regex("(?:^|/)(?:oauth2?|oidc|auth|authorize|authorization|callback|cb|login|signin(?:-oidc|-oauth)?)(?:/|$)", RegexOption.IGNORE_CASE).containsMatchIn(route)
        require("code" !in keys || !(callback || keys.any { it in setOf("state", "session_state", "iss", "client_id", "redirect_uri") }))
        return value
    }
    fun maybeUrl(value: String, internal: Boolean = false): String? = runCatching { safeUrl(value, internal) }.getOrNull()
    private fun shape(value: JSONObject, required: Collection<String>, optional: Collection<String> = emptyList()) { require(value.keySet().containsAll(required) && (value.keySet() - required.toSet() - optional.toSet()).isEmpty()) }
    private fun text(value: String, max: Int, empty: Boolean = false): String { require(value.length <= max && (empty || value.isNotBlank()) && !Regex("[\\u0000-\\u001f\\u007f]").containsMatchIn(value)); return value }
    private fun id(value: String, tab: Boolean = false): String { require((if (tab) tabRegex else idRegex).matches(value) && value !in setOf("__proto__", "constructor", "prototype")); return value }
    private fun range(value: Any, min: Double, max: Double) { require(value is Number && value.toDouble().isFinite() && value.toDouble() in min..max) }
    private fun boolean(value: Any) { require(value is Boolean) }
    private fun rows(value: JSONArray, limit: Int): List<JSONObject> { require(value.length() <= limit); return (0 until value.length()).map { value.getJSONObject(it) } }
    private fun uniqueIds(rows: List<JSONObject>, tab: Boolean = false): Set<String> { val ids = rows.map { id(it.getString("id"), tab) }; require(ids.toSet().size == ids.size); return ids.toSet() }
    private fun layout(value: JSONObject): Set<String> {
        shape(value, listOf("tree", "slots", "active", "tabOrder", "aiOpen", "aiWidth", "aiId", "aiSessions", "mode"), listOf("pinnedPanes", "aiPreviewRatio", "presetTabs"))
        val leaves = HashSet<String>(); var nodes = 0
        fun walk(t: JSONObject) {
            require(++nodes <= 23)
            if (t.has("id")) { shape(t, listOf("id")); val p = t.getString("id"); require(p.matches(Regex("p[0-9]{1,8}")) && leaves.add(p)) }
            else { shape(t, listOf("axis", "ratio", "a", "b")); require(t.getString("axis") in setOf("x", "y")); range(t.get("ratio"), .08, .92); walk(t.getJSONObject("a")); walk(t.getJSONObject("b")) }
        }
        walk(value.getJSONObject("tree")); require(leaves.size in 1..12 && value.getString("active") in leaves)
        val refs = HashSet<String>(); fun ref(s: String) { if (s.isNotEmpty()) refs.add(id(s, true)) }
        val slots = value.getJSONObject("slots"); require(slots.length() <= 12)
        slots.keySet().forEach { p -> require(p in leaves); ref(slots.getString(p)) }
        val order = value.getJSONArray("tabOrder"); require(order.length() <= 1000)
        val ordered = (0 until order.length()).map { order.getString(it).also { s -> ref(s); require(s.isNotEmpty()) } }; require(ordered.toSet().size == ordered.size)
        boolean(value.get("aiOpen")); range(value.get("aiWidth"), 240.0, 1600.0); ref(value.getString("aiId")); text(value.getString("mode"), 100, true)
        val ai = value.getJSONObject("aiSessions"); require(ai.length() <= 30); ai.keySet().forEach { safeUrl(it); ref(ai.getString(it)) }
        if (value.has("pinnedPanes")) value.getJSONObject("pinnedPanes").let { pins -> require(pins.length() <= 12); pins.keySet().forEach { p -> require(p in leaves && pins.getString(p) == slots.optString(p)); ref(pins.getString(p)) } }
        if (value.has("aiPreviewRatio")) range(value.get("aiPreviewRatio"), .1, .9)
        if (value.has("presetTabs")) value.getJSONObject("presetTabs").let { presets -> require(presets.length() <= 30); presets.keySet().forEach { key -> id(key); val a = presets.getJSONArray(key); require(a.length() <= 12); for (i in 0 until a.length()) ref(a.getString(i)) } }
        return refs
    }
    fun validate(input: JSONObject): JSONObject {
        require(input.toString().toByteArray(Charsets.UTF_8).size <= MAX_BYTES)
        shape(input, listOf("schema", "desktops", "tabs", "bookmarks", "preferences", "appearance", "settings"), listOf("start", "search", "zoom", "layoutAlternatives"))
        require(AccountProof.number(input.get("schema")) == 1L)
        val tabs = rows(input.getJSONArray("tabs"), 1000); val tabIds = uniqueIds(tabs, true)
        tabs.forEach { shape(it, listOf("id", "url", "lane")); safeUrl(it.getString("url"), true); require(it.getString("lane") in setOf("main", "side")) }
        val desks = input.getJSONObject("desktops"); shape(desks, listOf("active", "items", "members"))
        val items = rows(desks.getJSONArray("items"), 18); require(items.isNotEmpty()); val deskIds = uniqueIds(items)
        require(desks.getString("active") in deskIds)
        val members = desks.getJSONObject("members"); require(members.length() <= 1000 && members.keySet() == tabIds)
        members.keySet().forEach { require(members.getString(it) in deskIds) }
        items.forEach { d -> shape(d, listOf("id", "name", "layout")); text(d.getString("name"), 60); val refs = layout(d.getJSONObject("layout")); require(refs.all { members.optString(it) == d.getString("id") }) }
        val bookmarks = rows(input.getJSONArray("bookmarks"), 10000); uniqueIds(bookmarks)
        bookmarks.forEach { shape(it, listOf("id", "url", "title", "at")); safeUrl(it.getString("url")); text(it.getString("title"), 500, true); AccountProof.number(it.get("at")) }
        val prefs = input.getJSONObject("preferences"); shape(prefs, listOf("theme", "locale", "libraryWidth", "settingsWidth", "aiSites"), listOf("flashWidth"))
        require(prefs.getString("theme") in setOf("light", "dark", "system") && prefs.getString("locale") in setOf("ru", "en"))
        range(prefs.get("libraryWidth"), 300.0, 1600.0); range(prefs.get("settingsWidth"), 340.0, 1600.0)
        if (prefs.has("flashWidth")) range(prefs.get("flashWidth"), 300.0, 1600.0)
        rows(prefs.getJSONArray("aiSites"), 12).forEach { shape(it, listOf("name", "url")); text(it.getString("name"), 100); safeUrl(it.getString("url")) }
        val appearance = input.getJSONObject("appearance"); shape(appearance, listOf("paneMode", "whiteTone"), listOf("surfaces", "tones"))
        require(appearance.getString("paneMode") in setOf("rounded", "square")); require(AccountProof.number(appearance.get("whiteTone")) <= 100)
        if (appearance.has("tones")) appearance.getJSONObject("tones").let { tones -> shape(tones, emptyList(), listOf("whiteTemperature", "blackTone", "blackTemperature")); tones.keySet().forEach { k -> range(tones.get(k), if (k == "blackTone") 0.0 else -100.0, 100.0); require(tones.getDouble(k) == tones.getInt(k).toDouble()) } }
        if (appearance.has("surfaces")) appearance.getJSONObject("surfaces").let { surfaces -> shape(surfaces, emptyList(), listOf("light", "dark")); surfaces.keySet().forEach { theme ->
            val names = surfaces.getJSONObject(theme); shape(names, emptyList(), listOf("top", "bottom", "workspace")); names.keySet().forEach { name ->
                val s = names.getJSONObject(name); shape(s, listOf("mode", "color", "endColor", "angle", "opacity")); require(s.getString("mode") in setOf("solid", "gradient")); for (k in listOf("color", "endColor")) require(s.getString(k).matches(Regex("#[a-fA-F0-9]{6}")))
                require(AccountProof.number(s.get("angle")) <= 359 && AccountProof.number(s.get("opacity")) <= 100)
            }
        } }
        val settings = input.getJSONObject("settings"); shape(settings, SETTINGS); SETTINGS.forEach { boolean(settings.get(it)) }
        if (input.has("start")) input.getJSONObject("start").let { shape(it, listOf("background", "showRecent")); require(it.getString("background") in setOf("dusk", "sea", "aurora", "plain")); boolean(it.get("showRecent")) }
        if (input.has("search")) input.getJSONObject("search").let { shape(it, listOf("engine")); require(it.getString("engine") in setOf("google", "yandex", "bing", "duckduckgo")) }
        if (input.has("zoom")) range(input.get("zoom"), .25, 5.0)
        if (input.has("layoutAlternatives")) input.getJSONArray("layoutAlternatives").let { a -> val alternatives = rows(a, 30); uniqueIds(alternatives); alternatives.forEach { shape(it, listOf("id", "desktopId", "layout")); require(it.getString("desktopId") in deskIds); layout(it.getJSONObject("layout")) } }
        return JSONObject(input.toString())
    }
    fun blankLayout(): JSONObject = JSONObject().put("tree", JSONObject().put("id", "p1")).put("slots", JSONObject()).put("active", "p1")
        .put("tabOrder", JSONArray()).put("aiOpen", false).put("aiWidth", 360).put("aiId", "").put("aiSessions", JSONObject()).put("mode", "")
}
