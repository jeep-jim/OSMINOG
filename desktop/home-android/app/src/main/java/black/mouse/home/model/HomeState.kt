package black.mouse.home.model

import android.content.Context
import android.util.AtomicFile
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

data class HomeRoom(val id: String = UUID.randomUUID().toString(), val name: String)
data class HomeWindow(
    val id: String = UUID.randomUUID().toString(), val roomId: String,
    val privateMode: Boolean = false, val url: String = HomeUrls.START,
    val title: String = "", val desktopMode: Boolean = false
)
data class SavedSite(val id: String = UUID.randomUUID().toString(), val url: String, val title: String, val at: Long = System.currentTimeMillis())
data class InstalledWebApp(val id: String, val name: String, val startUrl: String, val scope: String)

/** Durable account data is a small closed metadata schema. Private windows have no disk path. */
class HomeState(private val context: Context) {
    private val prefs = context.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE)
    var profileKey by mutableStateOf(prefs.getString("profile", null) ?: "guest-${UUID.randomUUID()}")
        private set
    var theme by mutableStateOf(prefs.getString("theme", "system") ?: "system")
        private set
    var language by mutableStateOf(HomeLanguages.initial(prefs.getString("language", null)))
        private set
    var welcomeComplete by mutableStateOf(prefs.getBoolean("welcomeComplete", false))
        private set
    private var searchSelection by mutableStateOf(SearchEngineSelection.restore(SearchEngines.DEFAULT_ID))
    var searchEngine: String
        get() = searchSelection.engine
        set(value) { searchSelection = searchSelection.choose(value) }
    val lastSyncableSearchEngine: String get() = searchSelection.syncEngine
    fun applySyncedSearchEngine(value: String) { searchSelection = searchSelection.applySchema1(value) }
    var background by mutableStateOf("dusk")
    var showRecent by mutableStateOf(true)
    var blockAds by mutableStateOf(true)
    val rooms = mutableStateListOf<HomeRoom>()
    val windows = mutableStateListOf<HomeWindow>()
    val bookmarks = mutableStateListOf<SavedSite>()
    val history = mutableStateListOf<SavedSite>()
    val webApps = mutableStateListOf<InstalledWebApp>()
    var activeRoomId by mutableStateOf("")
    var activeWindowId by mutableStateOf("")
    var privateMode by mutableStateOf(false)
        private set
    var revision by mutableStateOf(0)
        private set
    var storageError by mutableStateOf<String?>(null)
        private set
    var recoveryNotice by mutableStateOf<String?>(null)
        private set
    private var storageBlocked = false
    var syncEnvelope: JSONObject? = null
    val current: HomeWindow? get() = windows.firstOrNull { it.id == activeWindowId }
    val visibleWindows get() = windows.filter { it.privateMode == privateMode && (privateMode || it.roomId == activeRoomId) }
    val ru get() = language == "ru"
    private val dictionaries = object : LinkedHashMap<String, JSONObject>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, JSONObject>?) = size > 3
    }
    fun text(ru: String, en: String):String {
        val code=language
        if(code=="ru") return ru
        if(code=="en") return en
        val d=synchronized(dictionaries) { dictionaries.getOrPut(code) {
            JSONObject(context.assets.open("phone/"+code+".json").bufferedReader().use{it.readText()})
        } }
        if (d.has(ru)) return d.getString(ru)
        fun label(key:String) = d.optString(key,key)
        return when {
            en.startsWith("Room ") && en.removePrefix("Room ").toIntOrNull()!=null -> label("Комната")+" "+en.substringAfter("Room ")
            en.startsWith("Saved: ") -> label("Сохранено")+": "+en.substringAfter("Saved: ")
            en.startsWith("Allow ") && en.endsWith("?") -> label("Разрешить")+" "+en.removePrefix("Allow ").removePrefix("access to ")
            en.startsWith("Open ") -> label("Открыть")+" "+en.removePrefix("Open ")
            en.startsWith("Remove ") -> label("Убрать")+" "+en.removePrefix("Remove ")
            en.startsWith("Home, windows: ") -> label("Дом")+" · "+label("Окна")+" "+en.substringAfter(": ")
            en.startsWith("Installed ") -> "Mouse "+en.substringAfter("Installed ")
            en.startsWith("Version ") && en.endsWith(" is available") -> label("Скачать обновление")+" · "+en.split(" ")[1]
            en.startsWith("Version ") && en.endsWith(" is ready to install") -> label("Установить обновление")+" · "+en.split(" ")[1]
            en.startsWith("Downloading: ") -> label("Скачивание")+" · "+en.substringAfter(": ")
            en.startsWith("Protection is off for ") -> en.substringAfter("for ").substringBefore(": ")+" · "+label("На этом сайте защита выключена: сайт добавлен в исключения.")
            else -> en
        }
    }
    init { prefs.edit().putString("profile", profileKey).apply(); read() }

    fun chooseTheme(value: String) {
        require(value in setOf("light", "dark", "system"))
        theme = value; prefs.edit().putString("theme", value).apply(); changed()
    }
    fun chooseLanguage(value: String) {
        require(value in HomeLanguages.translated)
        language = value; prefs.edit().putString("language", value).apply(); changed()
    }
    fun completeWelcome() {
        // Global, independent of account/profile. Updating or signing out never resets onboarding.
        check(prefs.edit().putString("language", language).putBoolean("welcomeComplete", true).commit())
        welcomeComplete = true
    }
    fun switchProfile(key: String) {
        require(Regex("^(account-[0-9]+|guest-[a-f0-9-]{36})$").matches(key))
        if (key == profileKey) return
        persist()
        profileKey = key; prefs.edit().putString("profile", key).apply()
        privateMode = false; read(); revision++
    }
    fun newGuest() = "guest-${UUID.randomUUID()}"
    fun newWindow(isPrivate: Boolean = privateMode, url: String = HomeUrls.START): HomeWindow {
        require(windows.size < 1000) { text("Открыто слишком много окон", "Too many open windows") }
        val window = HomeWindow(roomId = activeRoomId, privateMode = isPrivate, url = url)
        windows.add(window); privateMode = isPrivate; activeWindowId = window.id; changed(); return window
    }
    fun selectWindow(id: String) {
        val window = windows.firstOrNull { it.id == id } ?: return
        if (activeWindowId == id && privateMode == window.privateMode &&
            (window.privateMode || activeRoomId == window.roomId)) return
        activeWindowId = id; privateMode = window.privateMode
        if (!window.privateMode) activeRoomId = window.roomId
        changed()
    }
    fun updateWindow(id: String, transform: (HomeWindow) -> HomeWindow) {
        val i = windows.indexOfFirst { it.id == id }
        if (i < 0) return
        val current = windows[i]
        val next = transform(current)
        // Gecko often reports the URL already committed by open(), then
        // repeats the title. Do not re-encode and sync the entire profile.
        if (next == current) return
        windows[i] = next
        changed()
    }
    fun closeWindow(id: String) {
        val wasPrivate = windows.any { it.id == id && it.privateMode }
        windows.removeAll { it.id == id }
        // The last private window ends its session; never silently create a
        // new private window with the previous session's cookies and storage.
        if (wasPrivate && windows.none { it.privateMode }) { endPrivate(); return }
        if (activeWindowId == id) {
            activeWindowId = visibleWindows.lastOrNull()?.id ?: ""
            if (activeWindowId.isEmpty()) { newWindow(); return }
        }
        changed()
    }
    fun endPrivate() {
        windows.removeAll { it.privateMode }; privateMode = false
        activeWindowId = visibleWindows.lastOrNull()?.id ?: ""
        if (activeWindowId.isEmpty()) newWindow(false) else changed()
    }
    fun selectRoom(id: String) {
        if (rooms.none { it.id == id }) return
        val target = windows.lastOrNull { !it.privateMode && it.roomId == id }?.id
        if (!privateMode && activeRoomId == id && activeWindowId == target) return
        privateMode = false; activeRoomId = id
        activeWindowId = target.orEmpty()
        if (activeWindowId.isEmpty()) newWindow(false) else changed()
    }
    fun addRoom(name: String) {
        require(rooms.size < 5)
        val clean = name.trim().take(60)
        if (clean.isEmpty()) return
        val room = HomeRoom(name = clean); rooms.add(room); selectRoom(room.id)
    }
    fun renameRoom(id: String, name: String) {
        val i = rooms.indexOfFirst { it.id == id }; val clean = name.trim().take(60)
        if (i >= 0 && clean.isNotBlank()) { rooms[i] = rooms[i].copy(name = clean); changed() }
    }
    fun moveWindow(id: String, targetRoom: String) {
        if (rooms.none { it.id == targetRoom }) return
        val index = windows.indexOfFirst { it.id == id && !it.privateMode }
        if (index < 0 || windows[index].roomId == targetRoom) return
        windows[index] = windows[index].copy(roomId = targetRoom)
        if (activeWindowId == id) activeRoomId = targetRoom
        changed()
    }
    fun rememberVisit(window: HomeWindow) {
        if (window.privateMode || window.url == HomeUrls.START || !HomeUrls.safeToRemember(window.url)) return
        history.removeAll { it.url == window.url }
        history.add(0, SavedSite(url = window.url, title = window.title.ifBlank { HomeUrls.host(window.url) }))
        while (history.size > 1000) history.removeAt(history.lastIndex)
        changed()
    }
    fun bookmark(url: String, title: String) {
        if (privateMode || !HomeUrls.safeToRemember(url) || url == HomeUrls.START) return
        if (bookmarks.none { it.url == url }) bookmarks.add(SavedSite(url = url, title = title.take(500)))
        changed()
    }
    fun removeBookmark(id: String) { bookmarks.removeAll { it.id == id }; changed() }
    fun clearHistory() { history.clear(); changed() }
    fun saveWebApp(app: InstalledWebApp) {
        if (privateMode) return
        require(app.startUrl.startsWith("https://") && HomeUrls.origin(app.startUrl) == HomeUrls.origin(app.scope) && HomeUrls.safeToRemember(app.startUrl) && HomeUrls.safeToRemember(app.scope))
        webApps.removeAll { it.id == app.id }; webApps.add(app); changed()
    }
    fun removeWebApp(id: String) { webApps.removeAll { it.id == id }; changed() }
    fun changed() { revision++; persist() }
    private fun store() = AtomicFile(File(context.filesDir, "home/$profileKey.json").also { it.parentFile?.mkdirs() })
    fun persist() {
        if (storageBlocked) return
        val normal = windows.filterNot { it.privateMode }
        val snapshot = JSONObject().put("version", 1).put("theme", theme).put("language", language)
            .put("activeRoom", activeRoomId).put("activeWindow", current?.takeUnless { it.privateMode }?.id ?: normal.firstOrNull()?.id.orEmpty())
            .put("search", searchEngine).put("lastSyncableSearchEngine", lastSyncableSearchEngine)
            .put("background", background).put("showRecent", showRecent).put("blockAds", blockAds)
            .put("rooms", JSONArray(rooms.map { JSONObject().put("id", it.id).put("name", it.name) }))
            .put("windows", JSONArray(normal.map { JSONObject().put("id", it.id).put("roomId", it.roomId)
                .put("url", if (HomeUrls.safeToRemember(it.url)) it.url else HomeUrls.START)
                .put("title", if (HomeUrls.safeToRemember(it.url)) it.title else "")
                .put("desktopMode", it.desktopMode) }))
            .put("bookmarks", JSONArray(bookmarks.map(::siteJson)))
            .put("history", JSONArray(history.map(::siteJson)))
            .put("webApps", JSONArray(webApps.map { JSONObject().put("id", it.id).put("name", it.name).put("startUrl", it.startUrl).put("scope", it.scope) }))
        syncEnvelope?.let { snapshot.put("syncEnvelope", it) }
        val atomic = store(); var stream: java.io.FileOutputStream? = null
        try { stream = atomic.startWrite(); stream.write(snapshot.toString().toByteArray()); atomic.finishWrite(stream); storageError = null }
        catch (_: Exception) {
            stream?.let { atomic.failWrite(it) }
            storageError = text("Не удалось сохранить изменения на устройстве. Проверь свободное место.", "Could not save changes on this device. Check available storage.")
        }
    }
    private fun siteJson(site: SavedSite) = JSONObject().put("id", site.id).put("url", site.url).put("title", site.title).put("at", site.at)
    private fun read() {
        rooms.clear(); windows.clear(); history.clear(); bookmarks.clear(); webApps.clear(); syncEnvelope = null
        storageBlocked = false; storageError = null; recoveryNotice = null
        searchSelection = SearchEngineSelection.restore(SearchEngines.DEFAULT_ID)
        background = "dusk"; showRecent = true; blockAds = true
        var filteredPrivateRecords = false
        try {
            val raw = store().openRead().use { input -> input.readBytes().also { require(it.size <= 8 * 1024 * 1024) } }
            val data = JSONObject(String(raw, Charsets.UTF_8))
            val rr = data.optJSONArray("rooms") ?: JSONArray()
            for (i in 0 until minOf(rr.length(), 18)) {
                val r = rr.getJSONObject(i); if (Regex("[A-Za-z0-9_-]{1,100}").matches(r.getString("id"))) rooms.add(HomeRoom(r.getString("id"), r.getString("name").take(60)))
            }
            val ww = data.optJSONArray("windows") ?: JSONArray()
            for (i in 0 until minOf(ww.length(), 1000)) {
                val w = ww.getJSONObject(i); val url = w.optString("url", HomeUrls.START)
                if (w.optBoolean("privateMode") || w.optBoolean("private")) { filteredPrivateRecords = true; continue }
                if (rooms.any { it.id == w.optString("roomId") } && HomeUrls.safeToRemember(url))
                    windows.add(HomeWindow(w.getString("id"), w.getString("roomId"), false, url, w.optString("title").take(500), w.optBoolean("desktopMode")))
            }
            readSites(data.optJSONArray("bookmarks"), bookmarks, 10000); readSites(data.optJSONArray("history"), history, 1000)
            val apps = data.optJSONArray("webApps") ?: JSONArray()
            for (i in 0 until minOf(apps.length(), 200)) {
                val a = apps.getJSONObject(i); val start = a.getString("startUrl"); val scope = a.getString("scope")
                if (start.startsWith("https://") && HomeUrls.origin(start) == HomeUrls.origin(scope) && HomeUrls.safeToRemember(start) && HomeUrls.safeToRemember(scope))
                    webApps.add(InstalledWebApp(a.getString("id"), a.getString("name").take(100), start, scope))
            }
            activeRoomId = data.optString("activeRoom"); activeWindowId = data.optString("activeWindow")
            val savedSyncEngine = data.optString("lastSyncableSearchEngine", "").ifBlank {
                data.optJSONObject("syncEnvelope")?.optJSONObject("search")?.optString("engine", "").orEmpty()
            }
            searchSelection = SearchEngineSelection.restore(data.optString("search", SearchEngines.DEFAULT_ID), savedSyncEngine)
            background = data.optString("background", "dusk").takeIf { it in setOf("dusk", "sea", "aurora", "plain") } ?: "dusk"
            showRecent = data.optBoolean("showRecent", true); blockAds = data.optBoolean("blockAds", true); syncEnvelope = data.optJSONObject("syncEnvelope")
        } catch (_: Exception) {
            filteredPrivateRecords = false // Preserve recoverable normal data if the file itself is damaged.
            val original = store().baseFile
            if (original.exists()) {
                try {
                    original.copyTo(File(original.parentFile, original.name + ".recovery-" + System.currentTimeMillis()), overwrite = false)
                    recoveryNotice = text("Не все сохранённые окна удалось прочитать. Исходная копия сохранена на устройстве.", "Some saved windows could not be read. The original copy is preserved on this device.")
                } catch (_: Exception) {
                    storageBlocked = true
                    storageError = text("Сохранённые данные не удалось прочитать. Они сохранены без изменений; запись приостановлена.", "Saved data could not be read. It is preserved unchanged; writing is paused.")
                }
            }
        }
        if (rooms.isEmpty()) rooms.add(HomeRoom(name = text("Мой Дом", "My Home")))
        if (rooms.none { it.id == activeRoomId }) activeRoomId = rooms.first().id
        if (windows.none { it.id == activeWindowId }) activeWindowId = windows.firstOrNull()?.id.orEmpty()
        if (activeWindowId.isEmpty()) { val w = HomeWindow(roomId = activeRoomId); windows.add(w); activeWindowId = w.id }
        privateMode = false
        if (filteredPrivateRecords) persist()
    }
    private fun readSites(data: JSONArray?, target: MutableList<SavedSite>, limit: Int) {
        if (data == null) return
        for (i in 0 until minOf(data.length(), limit)) {
            val row = data.getJSONObject(i); val url = row.getString("url")
            if (HomeUrls.safeToRemember(url) && url != HomeUrls.START) target.add(SavedSite(row.getString("id"), url, row.optString("title").take(500), row.optLong("at")))
        }
    }
}
