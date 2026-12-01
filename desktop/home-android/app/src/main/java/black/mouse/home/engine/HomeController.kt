package black.mouse.home.engine

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import black.mouse.home.HomeApplication
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebRequestError
import org.mozilla.geckoview.WebResponse
import java.util.UUID

data class PageStatus(val back: Boolean = false, val forward: Boolean = false, val progress: Int = 0,
                      val loading: Boolean = false, val secure: Boolean = false, val error: String? = null)

class HomeController(private val activity: Activity, val state: HomeState) {
    val runtime = (activity.application as HomeApplication).runtime
    val filter = (activity.application as HomeApplication).filters
    private val uploads = (activity.application as HomeApplication).uploads
    val sessions = linkedMapOf<String, GeckoSession>()
    val status = mutableStateMapOf<String, PageStatus>()
    val manifests = mutableStateMapOf<String, JSONObject>()
    var activeSession by mutableStateOf<GeckoSession?>(null)
        private set
    var ready by mutableStateOf(false)
        private set
    var startupError by mutableStateOf<String?>(null)
        private set
    var fullScreen by mutableStateOf(false)
    var documentEpoch: Long = 0
        private set
    private var disposed = false
    private var starting = false
    private var privateContext = "private-${UUID.randomUUID()}"
    val privateSessionId: String get() = privateContext
    var promptDelegate: GeckoSession.PromptDelegate? = null
    var permissionDelegate: GeckoSession.PermissionDelegate? = null
    var onDownload: ((GeckoSession, WebResponse) -> Unit)? = null
    var onContextMenu: ((GeckoSession, GeckoSession.ContentDelegate.ContextElement) -> Unit)? = null
    var onExternalLink: ((String) -> Unit)? = null
    var onPrivacyChanged: (() -> Unit)? = null
    var onDocumentChanged: (() -> Unit)? = null
    var onNotice: ((String) -> Unit)? = null
    val currentStatus get() = status[state.activeWindowId] ?: PageStatus()
    init { filter.setProfile(state.profileKey) }

    fun start() {
        if (disposed || ready || starting) return
        starting = true
        applyTheme()
        filter.setEnabled(state.blockAds)
        filter.install(runtime).accept({
            starting = false
            if (disposed) return@accept
            ready = true; startupError = null; activate()
        }, {
            starting = false
            if (disposed) return@accept
            startupError = state.text("Защита не загрузилась. Закрой Дом и открой снова.", "Protection could not start. Close Home and reopen it.")
        })
    }
    fun applyTheme() {
        runtime.settings.preferredColorScheme = when (state.theme) {
            "light" -> GeckoRuntimeSettings.COLOR_SCHEME_LIGHT
            "dark" -> GeckoRuntimeSettings.COLOR_SCHEME_DARK
            else -> GeckoRuntimeSettings.COLOR_SCHEME_SYSTEM
        }
    }
    fun activate() {
        if (disposed) return
        sessions.values.forEach { it.setActive(false) }
        val w = state.current
        if (!ready || w == null || w.url == HomeUrls.START) { activeSession = null; fullScreen = false; return }
        val session = sessions[w.id] ?: create(w, true).also { it.loadUri(w.url) }
        if (activeSession !== session) fullScreen = false
        session.setActive(true); activeSession = session
    }
    fun open(input: String, newWindow: Boolean = false, isPrivate: Boolean = state.privateMode) {
        val url = HomeUrls.address(input, state.searchEngine)
        if (url == null) { status[state.activeWindowId] = currentStatus.copy(error = state.text("Этот адрес нельзя открыть", "This address cannot be opened")); return }
        if (newWindow || state.current == null) {
            if (!canAddWindow()) return
            state.newWindow(isPrivate)
        }
        documentEpoch++; onPrivacyChanged?.invoke()
        val id = state.activeWindowId
        state.updateWindow(id) { it.copy(url = url, title = "") }
        manifests.remove(id)
        status[id] = PageStatus(loading = url != HomeUrls.START)
        if (url == HomeUrls.START) { sessions.remove(id)?.let(::closeSession); activeSession = null; fullScreen = false; return }
        if (!ready) return
        val w = state.current ?: return
        val session = sessions[id] ?: create(w, true)
        session.loadUri(url); activate()
    }
    fun newWindow(privateMode: Boolean = state.privateMode) { if (!canAddWindow()) return; state.newWindow(privateMode); documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    fun select(id: String) { state.selectWindow(id); documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    fun selectRoom(id: String) {
        if (state.windows.none { !it.privateMode && it.roomId == id } && !canAddWindow()) return
        state.selectRoom(id); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun close(id: String) {
        sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id)
        state.closeWindow(id); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun closePrivate() {
        state.windows.filter { it.privateMode }.map { it.id }.forEach { id -> sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id) }
        runtime.storageController.clearDataForSessionContext(privateContext)
        privateContext = "private-${UUID.randomUUID()}"
        state.endPrivate(); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun switchProfile(key: String) {
        if (disposed) return
        val closing = sessions.values.toList()
        sessions.clear(); activeSession = null; status.clear(); manifests.clear()
        closing.forEach(::closeSession)
        runtime.storageController.clearDataForSessionContext(privateContext)
        privateContext = "private-${UUID.randomUUID()}"
        state.switchProfile(key); filter.setProfile(state.profileKey); filter.setEnabled(state.blockAds); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun reload() { status[state.activeWindowId] = currentStatus.copy(error = null); activeSession?.reload() }
    fun stop() { activeSession?.stop() }
    fun back() { if (fullScreen) activeSession?.exitFullScreen() else activeSession?.goBack() }
    fun forward() { activeSession?.goForward() }
    fun desktopMode(enabled: Boolean) {
        val id = state.activeWindowId; state.updateWindow(id) { it.copy(desktopMode = enabled) }
        activeSession?.settings?.let { settings ->
            settings.userAgentMode = if (enabled) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
            settings.viewportMode = if (enabled) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
        }
        reload()
    }
    fun dispose() {
        disposed = true
        val closing = sessions.values.toList()
        state.persist(); sessions.clear(); activeSession = null
        closing.forEach(::closeSession)
        runtime.storageController.clearDataForSessionContext(privateContext)
    }
    private fun create(w: HomeWindow, openNow: Boolean): GeckoSession {
        val settings = GeckoSessionSettings.Builder()
            .contextId(if (w.privateMode) privateContext else state.profileKey)
            .usePrivateMode(w.privateMode)
            .userAgentMode(if (w.desktopMode) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE)
            .viewportMode(if (w.desktopMode) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
            .build()
        val session = GeckoSession(settings)
        sessions[w.id] = session
        fun owns(s: GeckoSession) = !disposed && sessions[w.id] === s
        session.promptDelegate = promptDelegate
        session.permissionDelegate = permissionDelegate
        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(s: GeckoSession, url: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                if (owns(s) && url != null && HomeUrls.origin(url) != null) state.updateWindow(w.id) { it.copy(url = url) }
            }
            override fun onCanGoBack(s: GeckoSession, canGoBack: Boolean) { if (owns(s)) update(w.id) { it.copy(back = canGoBack) } }
            override fun onCanGoForward(s: GeckoSession, canGoForward: Boolean) { if (owns(s)) update(w.id) { it.copy(forward = canGoForward) } }
            override fun onLoadRequest(s: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny> {
                if (!owns(s)) return GeckoResult.fromValue(AllowOrDeny.DENY)
                val scheme = Uri.parse(request.uri).scheme?.lowercase()
                if (scheme in setOf("https", "http") && HomeUrls.origin(request.uri) != null) return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                if (request.uri == "about:blank") return GeckoResult.fromValue(AllowOrDeny.ALLOW)
                if (request.hasUserGesture && scheme in setOf("tel", "mailto", "sms", "geo", "market")) onExternalLink?.invoke(request.uri)
                return GeckoResult.fromValue(AllowOrDeny.DENY)
            }
            override fun onNewSession(s: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
                if (!owns(s) || (uri != "about:blank" && HomeUrls.origin(uri) == null) || state.windows.size >= 1000) return null
                val next = state.newWindow(w.privateMode, uri)
                documentEpoch++; onPrivacyChanged?.invoke()
                val openedByGecko = create(next, false)
                sessions.values.filter { it !== openedByGecko && it.isOpen }.forEach { it.setActive(false) }
                activeSession = openedByGecko; fullScreen = false
                return GeckoResult.fromValue(openedByGecko)
            }
            override fun onLoadError(s: GeckoSession, uri: String?, error: WebRequestError): GeckoResult<String>? {
                if (!owns(s)) return null
                update(w.id) { it.copy(loading = false, error = state.text("Не удалось открыть страницу. Проверь адрес и соединение.", "Could not open this page. Check the address and connection.")) }
                return null // Never suppress certificate validation or add certificate exceptions.
            }
        }
        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(s: GeckoSession, url: String) { if (!owns(s)) return; if (state.activeWindowId == w.id) { documentEpoch++; onDocumentChanged?.invoke() }; update(w.id) { it.copy(loading = true, progress = 0, error = null, secure = false) } }
            override fun onProgressChange(s: GeckoSession, progress: Int) { if (owns(s)) update(w.id) { it.copy(progress = progress) } }
            override fun onPageStop(s: GeckoSession, success: Boolean) {
                if (!owns(s)) return
                update(w.id) { it.copy(loading = false, progress = 100) }
                if (success) state.windows.firstOrNull { it.id == w.id }?.let { state.rememberVisit(it) }
            }
            override fun onSecurityChange(s: GeckoSession, securityInfo: GeckoSession.ProgressDelegate.SecurityInformation) { if (owns(s)) update(w.id) { it.copy(secure = securityInfo.isSecure && !securityInfo.isException) } }
        }
        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(s: GeckoSession, title: String?) { if (owns(s)) state.updateWindow(w.id) { it.copy(title = title.orEmpty().take(500)) } }
            override fun onCloseRequest(s: GeckoSession) { if (owns(s)) close(w.id) }
            override fun onFullScreen(s: GeckoSession, enabled: Boolean) { if (owns(s) && s === activeSession) fullScreen = enabled }
            override fun onExternalResponse(s: GeckoSession, response: WebResponse) {
                val callback = onDownload
                if (owns(s) && callback != null) callback(s, response) else response.body?.close()
            }
            override fun onContextMenu(s: GeckoSession, screenX: Int, screenY: Int, element: GeckoSession.ContentDelegate.ContextElement) { if (owns(s) && s === activeSession) onContextMenu?.invoke(s, element) }
            override fun onWebAppManifest(s: GeckoSession, manifest: JSONObject) { if (owns(s) && !w.privateMode) manifests[w.id] = manifest }
            override fun onCrash(s: GeckoSession) { if (owns(s)) broken(w.id) }
            override fun onKill(s: GeckoSession) { if (owns(s)) broken(w.id) }
        }
        if (openNow) session.open(runtime)
        return session
    }
    private fun broken(id: String) {
        sessions.remove(id)?.let(uploads::release)
        update(id) { it.copy(loading = false, error = state.text("Окно было выгружено. Нажми «Повторить».", "This window was unloaded. Tap Retry.")) }
        if (state.activeWindowId == id) { activeSession = null; fullScreen = false }
    }
    private fun closeSession(session: GeckoSession) {
        session.close()
        uploads.release(session)
    }
    fun retry() {
        if (sessions[state.activeWindowId] == null) activate() else reload()
    }
    private fun update(id: String, f: (PageStatus) -> PageStatus) { status[id] = f(status[id] ?: PageStatus()) }
    private fun canAddWindow(): Boolean {
        if (state.windows.size < 1000) return true
        onNotice?.invoke(state.text("Открыто слишком много окон. Закрой несколько окон и попробуй снова.", "Too many open windows. Close some windows and try again."))
        return false
    }
}
