package black.mouse.home.engine

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Rect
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
import black.mouse.home.media.HomeMediaController
import black.mouse.home.media.MediaGeckoSession
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebRequestError
import org.mozilla.geckoview.WebResponse
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

data class PageStatus(val back: Boolean = false, val forward: Boolean = false, val progress: Int = 0,
                      val loading: Boolean = false, val secure: Boolean = false, val error: String? = null)

class HomeController(private val activity: Activity, val state: HomeState) {
    val runtime = (activity.application as HomeApplication).runtime
    val filter = (activity.application as HomeApplication).filters
    private val uploads = (activity.application as HomeApplication).uploads
    val media = HomeMediaController(activity.applicationContext)
    val sessions = linkedMapOf<String, GeckoSession>()
    val status = mutableStateMapOf<String, PageStatus>()
    val manifests = mutableStateMapOf<String, JSONObject>()
    val previews = mutableStateMapOf<String, Bitmap>()
    val icons = mutableStateMapOf<String, Bitmap>()
    private val siteIcons = mutableStateMapOf<String, Bitmap>()
    private val attemptedIcons = mutableSetOf<String>()
    private val previewOrder = mutableListOf<String>()
    private val imagesScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var imageGeneration = 0
    private var currentView: HomeGeckoView? = null
    private var capturePending = false
    var onVisibleViewportChanged: (() -> Unit)? = null
    var activeSession by mutableStateOf<GeckoSession?>(null)
        private set
    var ready by mutableStateOf(false)
        private set
    var startupError by mutableStateOf<String?>(null)
        private set
    var fullScreen by mutableStateOf(false)
    // Presentation only: returning Home never navigates, replaces a session or writes a URL.
    var overviewVisible by mutableStateOf(state.current == null || state.current?.url == HomeUrls.START)
        private set
    fun showOverview() {
        captureCurrentPreview()
        overviewVisible = true
        // select() and Home can run in one UI update without a GeckoView ever
        // attaching. Record the real presentation here, not only on view detach.
        // A genuinely playing/interrupted session retains its own media intent.
        sessions.values.forEach { it.setActive(false) }
        onPrivacyChanged?.invoke()
    }
    fun showCurrentPage() { overviewVisible = state.current == null || state.current?.url == HomeUrls.START }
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

    fun attachView(view: HomeGeckoView) { currentView = view; view.onViewportChanged = { onVisibleViewportChanged?.invoke() } }
    fun detachView(view: HomeGeckoView) { view.onViewportChanged = null; if (currentView === view) { currentView = null; onVisibleViewportChanged?.invoke() } }
    fun visibleBrowserView(): HomeGeckoView? = currentView?.takeIf { it.isShown && it.session === activeSession }
    fun browserBounds(): Rect? = visibleBrowserView()?.let { view -> Rect().takeIf { view.getGlobalVisibleRect(it) && !it.isEmpty } }
    fun captureCurrentPreview() { currentView?.let(::capturePreview) }
    fun capturePreview(view: HomeGeckoView) {
        val window = state.current ?: return
        val session = activeSession ?: return
        if (disposed || capturePending || view.session !== session || view.width <= 0 || view.height <= 0) return
        val generation = imageGeneration
        capturePending = true
        try {
            view.capturePixels().accept({ bitmap ->
                capturePending = false
                if (bitmap != null) {
                    var retained = false
                    try {
                        if (!disposed && generation == imageGeneration && view.session === session &&
                            sessions[window.id] === session && state.windows.any { it.id == window.id && it.url == window.url }) {
                            val width = minOf(360, bitmap.width)
                            val height = (bitmap.height.toLong() * width / bitmap.width).toInt().coerceAtLeast(1)
                            val preview = Bitmap.createScaledBitmap(bitmap, width, height, true)
                            previews[window.id] = preview; retained = preview === bitmap
                            previewOrder.remove(window.id); previewOrder.add(window.id)
                            while (previewOrder.size > 16) previews.remove(previewOrder.removeAt(0))
                        }
                    } finally { if (!retained) bitmap.recycle() }
                }
            }, { capturePending = false })
        } catch (_: Exception) { capturePending = false }
    }
    fun iconForUrl(url: String): Bitmap? = HomeUrls.origin(url)?.let(siteIcons::get)
    fun requestIcon(url: String, candidate: String? = null) {
        if (disposed || state.privateMode) return
        val origin = HomeUrls.origin(url) ?: return
        val key = candidate ?: origin
        if (!origin.startsWith("https://") || attemptedIcons.size >= 256 || !attemptedIcons.add(key)) return
        val generation = imageGeneration
        imagesScope.launch {
            val bitmap = withContext(Dispatchers.IO) { HomeSiteIcons.load(url, candidate) }
            if (bitmap != null && !disposed && generation == imageGeneration) {
                siteIcons[origin] = bitmap
                state.windows.filter { !it.privateMode && HomeUrls.origin(it.url) == origin }.forEach { icons[it.id] = bitmap }
            }
        }
    }
    private fun forgetImages(id: String) { previews.remove(id); icons.remove(id); previewOrder.remove(id) }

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
        val w = state.current
        if (!ready || w == null || w.url == HomeUrls.START) {
            sessions.values.forEach { it.setActive(false) }
            activeSession = null; fullScreen = false; return
        }
        val session = sessions[w.id] ?: create(w, true).also { it.loadUri(w.url) }
        // Only hidden sessions become inactive. Do not suspend the selected
        // document immediately after loadUri, before its native host attaches.
        sessions.values.filter { it !== session }.forEach { it.setActive(false) }
        if (activeSession !== session) fullScreen = false
        session.setActive(!overviewVisible); activeSession = session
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
        overviewVisible = url == HomeUrls.START
        forgetImages(id)
        manifests.remove(id)
        status[id] = PageStatus(loading = url != HomeUrls.START)
        if (url == HomeUrls.START) { sessions.remove(id)?.let(::closeSession); activeSession = null; fullScreen = false; return }
        if (!ready) return
        val w = state.current ?: return
        val session = sessions[id] ?: create(w, true)
        session.loadUri(url); activate()
    }
    fun newWindow(privateMode: Boolean = state.privateMode) { if (!canAddWindow()) return; state.newWindow(privateMode); overviewVisible = true; documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    fun select(id: String) { state.selectWindow(id); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate() }
    /** Reveal the exact existing player. A stale source never creates or reloads a window. */
    fun openMediaSource(sourceId: String): Boolean {
        if (disposed || !ready) return false
        val source = media.source(sourceId) ?: return false
        val window = state.windows.firstOrNull { it.id == source.windowId } ?: return false
        if (window.url == HomeUrls.START || sessions[window.id] !== source.session || !source.session.isOpen) return false
        select(window.id)
        return state.activeWindowId == window.id && activeSession === source.session && !overviewVisible
    }
    fun selectRoom(id: String) {
        if (state.windows.none { !it.privateMode && it.roomId == id } && !canAddWindow()) return
        state.selectRoom(id); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun close(id: String) {
        sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id); forgetImages(id)
        state.closeWindow(id); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun closePrivate() {
        state.windows.filter { it.privateMode }.map { it.id }.forEach { id -> sessions.remove(id)?.let(::closeSession); status.remove(id); manifests.remove(id); forgetImages(id) }
        runtime.storageController.clearDataForSessionContext(privateContext)
        privateContext = "private-${UUID.randomUUID()}"
        state.endPrivate(); showCurrentPage(); documentEpoch++; onPrivacyChanged?.invoke(); activate()
    }
    fun switchProfile(key: String) {
        if (disposed) return
        val closing = sessions.values.toList()
        sessions.clear(); activeSession = null; status.clear(); manifests.clear()
        imageGeneration++; previews.clear(); icons.clear(); siteIcons.clear(); attemptedIcons.clear(); previewOrder.clear()
        closing.forEach(::closeSession)
        runtime.storageController.clearDataForSessionContext(privateContext)
        privateContext = "private-${UUID.randomUUID()}"
        state.switchProfile(key); showCurrentPage(); filter.setProfile(state.profileKey); filter.setEnabled(state.blockAds); documentEpoch++; onPrivacyChanged?.invoke(); activate()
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
        media.dispose()
        imageGeneration++; imagesScope.cancel(); previews.clear(); icons.clear(); siteIcons.clear(); currentView = null
        val closing = sessions.values.toList()
        state.persist(); sessions.clear(); activeSession = null
        closing.forEach(::closeSession)
        runtime.storageController.clearDataForSessionContext(privateContext)
    }
    private fun create(w: HomeWindow, openNow: Boolean): GeckoSession {
        val settings = GeckoSessionSettings.Builder()
            .contextId(if (w.privateMode) privateContext else state.profileKey)
            .usePrivateMode(w.privateMode)
            // Browsing another room or turning off the display must not suspend the player.
            .suspendMediaWhenInactive(false)
            .userAgentMode(if (w.desktopMode) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE)
            .viewportMode(if (w.desktopMode) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
            .build()
        val session = MediaGeckoSession(settings)
        sessions[w.id] = session
        media.attach(session, w.id, w.privateMode, w.title, w.url)
        fun owns(s: GeckoSession) = !disposed && sessions[w.id] === s
        session.promptDelegate = promptDelegate
        session.permissionDelegate = permissionDelegate
        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(s: GeckoSession, url: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) {
                if (owns(s) && url != null && HomeUrls.origin(url) != null) {
                    state.updateWindow(w.id) { it.copy(url = url) }
                    media.updateSource(s, state.windows.firstOrNull { it.id == w.id }?.title.orEmpty(), url)
                }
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
                overviewVisible = false
                documentEpoch++; onPrivacyChanged?.invoke()
                val openedByGecko = create(next, false)
                // Include the accessibility provider when Gecko opens the popup, before Compose attaches its view.
                openedByGecko.accessibility
                sessions.values.filter { it !== openedByGecko && it.isOpen }.forEach { it.setActive(false) }
                // Gecko opens this new session after the delegate returns. The
                // visibility request is queued; never open or load it ourselves.
                openedByGecko.setActive(true)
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
                if (success) state.windows.firstOrNull { it.id == w.id }?.let {
                    state.rememberVisit(it)
                    if (!it.privateMode) requestIcon(it.url)
                    if (s === activeSession) currentView?.postDelayed({ if (!disposed && s === activeSession) captureCurrentPreview() }, 350)
                }
            }
            override fun onSecurityChange(s: GeckoSession, securityInfo: GeckoSession.ProgressDelegate.SecurityInformation) { if (owns(s)) update(w.id) { it.copy(secure = securityInfo.isSecure && !securityInfo.isException) } }
        }
        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onFirstComposite(s: GeckoSession) {
                if (owns(s) && s === activeSession) currentView?.notifyAccessibilitySubtreeChanged(s)
            }
            override fun onFirstContentfulPaint(s: GeckoSession) {
                if (owns(s) && s === activeSession) currentView?.notifyAccessibilitySubtreeChanged(s)
            }
            override fun onTitleChange(s: GeckoSession, title: String?) {
                if (owns(s)) {
                    state.updateWindow(w.id) { it.copy(title = title.orEmpty().take(500)) }
                    media.updateSource(s, title.orEmpty(), state.windows.firstOrNull { it.id == w.id }?.url.orEmpty())
                }
            }
            override fun onCloseRequest(s: GeckoSession) { if (owns(s)) close(w.id) }
            override fun onFullScreen(s: GeckoSession, enabled: Boolean) { if (owns(s) && s === activeSession) fullScreen = enabled }
            override fun onExternalResponse(s: GeckoSession, response: WebResponse) {
                val callback = onDownload
                if (owns(s) && callback != null) callback(s, response) else response.body?.close()
            }
            override fun onContextMenu(s: GeckoSession, screenX: Int, screenY: Int, element: GeckoSession.ContentDelegate.ContextElement) { if (owns(s) && s === activeSession) onContextMenu?.invoke(s, element) }
            override fun onWebAppManifest(s: GeckoSession, manifest: JSONObject) {
                if (owns(s) && !w.privateMode) {
                    manifests[w.id] = manifest
                    val page = state.windows.firstOrNull { it.id == w.id }?.url ?: return
                    val declared = manifest.optJSONArray("icons")
                    for (i in 0 until minOf(declared?.length() ?: 0, 8)) {
                        val src = declared!!.optJSONObject(i)?.optString("src") ?: continue
                        val candidate = runCatching { java.net.URI(page).resolve(src).toString() }.getOrNull() ?: continue
                        if (HomeUrls.origin(candidate) == HomeUrls.origin(page)) { requestIcon(page, candidate); break }
                    }
                }
            }
            override fun onCrash(s: GeckoSession) { if (owns(s)) broken(w.id) }
            override fun onKill(s: GeckoSession) { if (owns(s)) broken(w.id) }
        }
        if (openNow) session.open(runtime)
        return session
    }
    private fun broken(id: String) {
        sessions.remove(id)?.let { media.detach(it); uploads.release(it) }
        update(id) { it.copy(loading = false, error = state.text("Окно было выгружено. Нажми «Повторить».", "This window was unloaded. Tap Retry.")) }
        if (state.activeWindowId == id) { activeSession = null; fullScreen = false }
    }
    private fun closeSession(session: GeckoSession) {
        media.detach(session)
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
