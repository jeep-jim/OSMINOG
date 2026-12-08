package black.mouse.home.sync

import black.mouse.home.identity.keySet
import black.mouse.home.model.HomeRoom
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import black.mouse.home.model.SavedSite
import org.json.JSONArray
import org.json.JSONObject

/** Translate mobile navigation while retaining the desktop's existing grid geometry. */
class HomeWorkspaceAdapter(private val state: HomeState) {
    fun export(): JSONObject {
        check(!state.privateMode) { "Синхронизация недоступна в инкогнито" }
        val old = state.syncEnvelope?.let { HomeSyncSchema.validate(it) }
        val windows = state.windows.filterNot { it.privateMode }.filter { HomeSyncSchema.maybeUrl(it.url, true) != null }
        val oldTabs = old?.getJSONArray("tabs") ?: JSONArray()
        val lanes = (0 until oldTabs.length()).map { oldTabs.getJSONObject(it) }.associate { it.getString("id") to it.getString("lane") }
        val members = JSONObject(); windows.forEach { members.put(it.id, it.roomId) }
        val oldItems = old?.getJSONObject("desktops")?.getJSONArray("items") ?: JSONArray()
        val items = JSONArray()
        state.rooms.forEach { room ->
            val prior = (0 until oldItems.length()).map { oldItems.getJSONObject(it) }.firstOrNull { it.getString("id") == room.id }
            val layout = prior?.getJSONObject("layout")?.let { JSONObject(it.toString()) } ?: HomeSyncSchema.blankLayout()
            val own = windows.filter { it.roomId == room.id }.map { it.id }.toSet()
            pruneLayout(layout, own)
            val previous = layout.getJSONArray("tabOrder"); val order = (0 until previous.length()).map { previous.getString(it) }.filter { it in own && lanes[it] != "side" }.toMutableList()
            windows.filter { it.roomId == room.id && it.id !in order && lanes[it.id] != "side" }.forEach { order.add(it.id) }
            layout.put("tabOrder", JSONArray(order))
            if (layout.getJSONObject("slots").length() == 0 && order.isNotEmpty()) layout.getJSONObject("slots").put(layout.getString("active"), order.first())
            items.put(JSONObject().put("id", room.id).put("name", room.name).put("layout", layout))
        }
        val prefs = old?.getJSONObject("preferences")?.let { JSONObject(it.toString()) } ?: JSONObject().put("libraryWidth", 380).put("settingsWidth", 760).put("flashWidth", 420).put("aiSites", JSONArray())
        prefs.put("theme", state.theme).put("locale", state.language)
        val settings = old?.getJSONObject("settings") ?: JSONObject().apply { HomeSyncSchema.SETTINGS.forEach { put(it, true) } }
        settings.put("blockAds", state.blockAds)
        val out = JSONObject().put("schema", 1)
            .put("desktops", JSONObject().put("active", state.activeRoomId).put("items", items).put("members", members))
            .put("tabs", JSONArray(windows.map { JSONObject().put("id", it.id).put("url", it.url).put("lane", lanes[it.id] ?: "main") }))
            .put("bookmarks", JSONArray(state.bookmarks.filter { HomeSyncSchema.maybeUrl(it.url) != null }.map { JSONObject().put("id", it.id).put("url", it.url).put("title", it.title).put("at", it.at) }))
            .put("preferences", prefs).put("settings", settings)
            .put("appearance", old?.getJSONObject("appearance") ?: JSONObject().put("paneMode", "rounded").put("whiteTone", 55))
            .put("start", JSONObject().put("background", state.background).put("showRecent", state.showRecent)).put("search", JSONObject().put("engine", state.lastSyncableSearchEngine))
        old?.opt("zoom")?.let { out.put("zoom", it) }
        old?.optJSONArray("layoutAlternatives")?.let { alternatives -> out.put("layoutAlternatives", JSONArray((0 until alternatives.length()).map { alternatives.getJSONObject(it) }.filter { a -> state.rooms.any { it.id == a.getString("desktopId") } })) }
        return HomeSyncSchema.validate(out)
    }
    /** Caller obtains explicit permission before replacing live pages with this state. */
    fun apply(value: JSONObject) {
        check(!state.privateMode)
        val remote = HomeSyncSchema.validate(value); val desks = remote.getJSONObject("desktops"); val members = desks.getJSONObject("members")
        val localOnly = state.windows.filter { it.privateMode || HomeSyncSchema.maybeUrl(it.url, true) == null }
        val old = state.windows.associateBy { it.id }
        state.rooms.clear(); val rooms = desks.getJSONArray("items")
        for (i in 0 until rooms.length()) { val r = rooms.getJSONObject(i); state.rooms.add(HomeRoom(r.getString("id"), r.getString("name"))) }
        state.activeRoomId = desks.getString("active")
        state.windows.clear(); val tabs = remote.getJSONArray("tabs")
        for (i in 0 until tabs.length()) {
            val t = tabs.getJSONObject(i); val id = t.getString("id"); val url = t.getString("url")
            state.windows.add(HomeWindow(id, members.getString(id), false, url, old[id]?.takeIf { it.url == url }?.title.orEmpty(), old[id]?.desktopMode ?: false))
        }
        localOnly.forEach { w -> if (state.windows.none { it.id == w.id }) state.windows.add(w.copy(roomId = if (state.rooms.any { it.id == w.roomId }) w.roomId else state.activeRoomId)) }
        state.activeWindowId = state.windows.firstOrNull { !it.privateMode && it.roomId == state.activeRoomId }?.id.orEmpty()
        if (state.activeWindowId.isBlank()) state.newWindow(false)
        val localBookmarks = state.bookmarks.filter { HomeSyncSchema.maybeUrl(it.url) == null }
        state.bookmarks.clear(); val bookmarks = remote.getJSONArray("bookmarks")
        for (i in 0 until bookmarks.length()) { val b = bookmarks.getJSONObject(i); state.bookmarks.add(SavedSite(b.getString("id"), b.getString("url"), b.getString("title"), b.getLong("at"))) }
        localBookmarks.forEach { b -> if (state.bookmarks.none { it.id == b.id }) state.bookmarks.add(b) }
        state.syncEnvelope = remote
        state.blockAds = remote.getJSONObject("settings").getBoolean("blockAds")
        state.chooseTheme(remote.getJSONObject("preferences").getString("theme")); state.chooseLanguage(remote.getJSONObject("preferences").getString("locale"))
        remote.optJSONObject("search")?.let { state.applySyncedSearchEngine(it.getString("engine")) }
        remote.optJSONObject("start")?.let { state.background = it.getString("background"); state.showRecent = it.getBoolean("showRecent") }
        state.changed()
    }
    companion object {
        internal fun pruneLayout(layout: JSONObject, own: Set<String>) {
            val slots = layout.getJSONObject("slots"); slots.keySet().forEach { p -> if (slots.getString(p) !in own) slots.put(p, "") }
            layout.optJSONObject("pinnedPanes")?.let { pins -> pins.keySet().forEach { p -> if (pins.getString(p).isNotBlank() && pins.getString(p) !in own) pins.remove(p) } }
            val order = layout.getJSONArray("tabOrder"); layout.put("tabOrder", JSONArray((0 until order.length()).map { order.getString(it) }.filter { it in own }.distinct()))
            if (layout.getString("aiId") !in own) layout.put("aiId", "")
            layout.getJSONObject("aiSessions").let { ai -> ai.keySet().forEach { url -> if (ai.getString(url) !in own) ai.remove(url) } }
            layout.optJSONObject("presetTabs")?.let { presets -> presets.keySet().forEach { k -> val a = presets.getJSONArray(k); presets.put(k, JSONArray((0 until a.length()).map { a.getString(it).takeIf { s -> s in own } ?: "" })) } }
        }
    }
}
