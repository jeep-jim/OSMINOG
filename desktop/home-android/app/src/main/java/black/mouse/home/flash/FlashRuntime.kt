package black.mouse.home.flash

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import black.mouse.home.BuildConfig
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.identity.AccountException
import black.mouse.home.identity.AccountProof
import black.mouse.home.identity.HomeCrypto
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.lang.ref.WeakReference
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Isolated packaged surface. Websites never receive a bridge or file grant. */
internal class FlashRuntime(private val owner: FlashService, val profileKey: String, intent: Intent) {
    val surface: String = owner.surface
    private val port: Boolean get() = surface == "port"
    private val origin: String get() = if (port) "https://port.mouse.invalid" else "https://flash.mouse.invalid"
    private val bridgeName: String get() = if (port) "MousePortBridge" else "MouseFlashBridge"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val repository = HomeAccountRepository(owner)
    private val contextWrapper = MutableContextWrapper(owner.applicationContext)
    private var host = WeakReference<FlashActivity>(null)
    private val signal: SignalClient
    private val accounts: FlashAccounts
    private lateinit var files: FlashFiles
    val content: WebView
    private val proven = ConcurrentHashMap<String, String>()
    private val provenTranscripts = ConcurrentHashMap<String, String>()
    private val verified = ConcurrentHashMap<String, JSONObject>()
    private var currentPeer: String? = null
    @Volatile private var activeRoomId: String? = null
    private data class RequestBinding(val requestId: String, val peerDeviceId: String, val transcriptHash: String, val roomId: String)
    @Volatile private var requestBinding: RequestBinding? = null
    private val pending = AtomicInteger(0)
    private val signalMutex = Mutex()
    private var picker: CancellableContinuation<List<Uri>>? = null
    @Volatile var disposed = false
        private set
    @Volatile var activeTransfer = false
        private set
    @Volatile private var finishedCapability: Pair<String, String>? = null
    private data class HomeSession(val peerDeviceId: String, val transcriptHash: String, val sessionHash: String, val profile: HomeShareProfile)
    @Volatile private var homeSession: HomeSession? = null
    @Volatile private var homeSessionConfirmed = false
    val hasActiveSession: Boolean get() = activeTransfer || homeSession != null
    val backgroundActive: Boolean get() = owner.foreground
    private val theme = intent.getStringExtra("theme")?.takeIf { it == "dark" || it == "light" } ?: "dark"
    private var stun = "stun:mouse.black:3478"

    init {
        val testBroker = if (BuildConfig.DEBUG) intent.getStringExtra("testBroker") else null
        signal = if (testBroker == null) SignalClient() else SignalClient(testBroker, true)
        if (BuildConfig.DEBUG && testBroker != null) intent.getStringExtra("testStun")?.let { value ->
            val match = Regex("^stun:(127\\.0\\.0\\.1|10\\.0\\.2\\.2):([0-9]{1,5})$").matchEntire(value)
            require(match != null && match.groupValues[2].toInt() in 1..65535)
            stun = value
        }
        accounts = FlashAccounts(owner, repository, signal)
        check(surface == "files" || port)
        if (!port) { FlashFiles.cleanAbandoned(owner); files = FlashFiles(owner, profileKey) }
        content = createWebView()
        content.loadUrl(origin + "/index.html")
    }

    fun attach(activity: FlashActivity) {
        check(!disposed)
        checkProfile()
        (content.parent as? ViewGroup)?.removeView(content)
        contextWrapper.baseContext = activity
        host = WeakReference(activity)
        content.onResume()
        updateScreenLock()
    }
    fun detach(activity: FlashActivity) {
        if (host.get() !== activity) return
        (content.parent as? ViewGroup)?.removeView(content)
        host.clear()
        contextWrapper.baseContext = owner.applicationContext
        // No Activity or window is retained by a background transfer. The
        // service owns the WebView and its native capabilities until finish.
        if (activeTransfer && !backgroundActive) requestPause()
    }

    private fun checkProfile() {
        check(!disposed && owner.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE).getString("profile", null) == profileKey) {
            "Передача приостановлена после смены Дома."
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView {
        val view = WebView(contextWrapper)
        view.id = View.generateViewId()
        view.tag = if (port) "mouse_port_native" else "mouse_flash_native"
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view.setBackgroundColor(Color.parseColor(if (theme == "light") "#F5F6FA" else "#111218"))
        view.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        view.settings.apply {
            javaScriptEnabled = true; allowFileAccess = false; allowContentAccess = false
            allowFileAccessFromFileURLs = false; allowUniversalAccessFromFileURLs = false
            domStorageEnabled = false; databaseEnabled = false; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false); javaScriptCanOpenWindowsAutomatically = false; saveFormData = false
            mediaPlaybackRequiresUserGesture = true
        }
        android.webkit.CookieManager.getInstance().setAcceptCookie(false)
        view.webChromeClient = object : WebChromeClient() { override fun onPermissionRequest(request: PermissionRequest) = request.deny() }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean = true
            override fun onPageStarted(v: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                if (url != origin + "/index.html") shutdown()
            }
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse {
                val u = request.url
                if (u.scheme == "data") return FlashImageResource.response(u.toString(), request.method, request.isForMainFrame,
                    homeSession?.profile ?: HomeShareProfile.LEGACY)
                val name = u.path?.removePrefix("/")
                val common = name?.removePrefix("flash/")
                val asset = when {
                    name == "index.html" -> if (port) "port/index.html" else "flash/index.html"
                    common in ASSETS -> "flash/$common"
                    else -> null
                }
                if (request.method == "GET" && u.scheme == "https" && u.host == (if (port) "port.mouse.invalid" else "flash.mouse.invalid") && u.port == -1 && u.userInfo == null && u.query == null && asset != null) try {
                    val mime = when { asset.endsWith(".html") -> "text/html"; asset.endsWith(".css") -> "text/css"; else -> "text/javascript" }
                    return WebResourceResponse(mime, "UTF-8", 200, "OK", mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff", "Content-Security-Policy" to "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"), owner.assets.open(asset))
                } catch (_: Exception) { }
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
        view.addJavascriptInterface(NativeBridge(), bridgeName)
        return view
    }

    private inner class NativeBridge {
        @JavascriptInterface fun post(raw: String) {
            if (disposed || raw.length > 2 * 1024 * 1024) return
            if (pending.incrementAndGet() > 12) { pending.decrementAndGet(); return }
            scope.launch {
                var id = 0L
                try {
                    val parsed = withContext(Dispatchers.IO) { Wire.parse(raw, 2 * 1024 * 1024) }
                    Wire.keys(parsed, "id", "action", "payload")
                    id = Wire.integer(parsed["id"])
                    val action = Wire.string(parsed["action"], 40)
                    val payload = Wire.`object`(parsed["payload"])
                    val result = withContext(Dispatchers.IO) {
                        checkProfile()
                        checkSurface(action)
                        if (action == "pause") files.interruptGrant(payload)
                        // Payload blocks stay one bounded Map all the way to
                        // native I/O. Home54 copied a full block through four
                        // complete JSON encoders/parsers for every bridge hop.
                        val value = if (action in FILE_ACTIONS) dispatchFile(action, payload)
                        else dispatch(action, JSONObject(Wire.json(payload)))
                        serialize(value)
                    }
                    if (!disposed) reply(id, result, null)
                } catch (error: Exception) {
                    if (!disposed && id > 0) reply(id, "null", safeError(error))
                } finally { pending.decrementAndGet() }
            }
        }
    }

    private fun checkSurface(action: String) {
        if (action in FILE_ACTIONS || action in FILE_UI_ACTIONS) check(!port) { "Файлы передаются только во Флэш." }
        if (action.startsWith("home-share-") || action in setOf("viewer-state", "viewer-fullscreen")) check(port) { "Показ Дома доступен только в Порте." }
    }

    fun viewerStateChanged(fullscreen: Boolean) {
        if (port && !disposed) content.evaluateJavascript("globalThis.dispatchEvent(new CustomEvent('mouse-port-viewer-state',{detail:{fullscreen:$fullscreen}}));", null)
    }

    private suspend fun dispatchFile(action: String, p: Map<String, Any?>): Any? {
        if (action == "bind-peer") approvePeer(Wire.id(p["peerDeviceId"]))
        val result = files.call(action, p)
        if (action == "bind-peer") setTransferring(true)
        if (action == "finish") {
            val kind = if (p.containsKey("sourceId")) "sourceId" else "receiveId"
            // The durable journal is not the RTC acknowledgement. Retain the
            // service until JS has sent finish-ok and the peer closes its channel.
            finishedCapability = kind to Wire.id(p[kind])
        }
        if (action == "finish") currentPeer?.let { id -> verified[id]?.let { peer ->
            if (proven[id] == peer.getString("publicKey")) accounts.remember(JSONObject(peer.toString()).apply { remove("publicKey") })
        } }
        if (action == "pause") setTransferring(false)
        return result
    }

    private suspend fun dispatch(action: String, p: JSONObject): Any? {
        when (action) {
            "config" -> {
                val account = accounts.snapshot()
                if (profileKey.startsWith("account-")) check(account != null && profileKey == "account-${account.getLong("accountId")}") { "Подтвердите вход в Mouse ID перед открытием Флэш." }
                return JSONObject().put("device", repository.identity.identity()).put("broker", signal.origin()).put("surface", surface)
                    .put("stunServers", JSONArray().put(JSONObject().put("urls", stun))).put("freeLimitBytes", FlashFiles.LIMIT)
                    .put("blockBytes", FlashFiles.BLOCK).put("panel", true).put("theme", theme).put("account", account ?: JSONObject.NULL)
                    .put("locale", if (owner.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE).getString("language", "ru") == "ru") "ru" else "en")
                    .put("nativeTransferStatus", true).put("nativeTransferLifecycle", true)
                    .put("flashPerformance", JSONObject().put("version", 1))
                    .put("connectionRequests", JSONObject().put("version", 1))
                    .apply {
                        if (port) put("homeShare", JSONObject().put("version", 1).put("capture", true).put("nativePreview", false)
                            .put("confirmedReceipts", true).put("performance", HomeShareProfile.LATEST.json()))
                        else put("receivedFolder", true)
                    }
            }
            "open-surface" -> {
                require(p.keys().asSequence().toSet() == setOf("surface"))
                val next = p.getString("surface"); require(next == "port" || next == "files")
                return withContext(Dispatchers.Main) {
                    checkProfile()
                    val activity = checkNotNull(host.get()) { "Открой Mouse, чтобы выбрать действие." }
                    check(!activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus())
                    val target = if (next == "port") black.mouse.home.port.PortActivity::class.java else FlashActivity::class.java
                    activity.startActivity(Intent(activity, target).putExtra("profileKey", profileKey).putExtra("theme", theme))
                    JSONObject().put("ok", true)
                }
            }
            "viewer-state" -> {
                require(p.length() == 0)
                return withContext(Dispatchers.Main) { JSONObject().put("fullscreen", host.get()?.viewerFullscreen == true) }
            }
            "viewer-fullscreen" -> {
                require(p.keys().asSequence().toSet() == setOf("enabled") && p.get("enabled") is Boolean)
                val enabled = p.getBoolean("enabled")
                return withContext(Dispatchers.Main) {
                    checkProfile()
                    val activity = checkNotNull(host.get()) { "Открой Порт для просмотра." }
                    check(!activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus())
                    if (enabled) check(homeSession != null) { "Сначала подтвердите сеанс показа." }
                    JSONObject().put("fullscreen", activity.setViewerFullscreen(enabled))
                }
            }
            "identity-sign" -> return JSONObject().put("signature", repository.identity.sign(p.getString("transcriptHash"))).put("deviceId", repository.identity.deviceId)
            "identity-verify" -> {
                val value = repository.identity.verify(p.getJSONObject("identity"), p.getString("transcriptHash"), p.getString("signature"))
                proven[value.getString("deviceId")] = p.getJSONObject("identity").getString("publicKey")
                provenTranscripts[value.getString("deviceId")] = p.getString("transcriptHash")
                return value
            }
            "account-verify" -> {
                if (p.isNull("certificate")) return null
                val peer = accounts.verifyPeer(p.getJSONObject("certificate"), p.getJSONObject("identity"))
                verified[peer.getString("deviceId")] = JSONObject(peer.toString()).put("publicKey", p.getJSONObject("identity").getString("publicKey"))
                return peer
            }
            "account-devices" -> return accounts.lookup(p.getLong("accountId"))
            "account-request-create" -> {
                require(p.getString("purpose") == (if (port) "screen" else "files"))
                return accounts.requestCreate(p)
            }
            "account-requests" -> { require(p.length() == 0); return accounts.requests() }
            "account-request-decision" -> return accounts.requestDecision(p, if (port) "screen" else "files")
            "account-request-cancel" -> return accounts.requestCancel(p)
            "account-policy" -> { require(p.length() == 0); return accounts.requestPolicy() }
            "account-request-bind" -> {
                require(p.keys().asSequence().toSet() == setOf("requestId", "peerDeviceId", "transcriptHash"))
                val peerId = Wire.id(p.getString("peerDeviceId")); val transcript = Wire.hash(p.getString("transcriptHash"))
                val room = checkNotNull(activeRoomId) { "Откройте новое подключение." }
                val peer = checkNotNull(verified[peerId]) { "Mouse ID собеседника ещё не подтверждён." }
                check(proven[peerId] == peer.getString("publicKey") && provenTranscripts[peerId] == transcript)
                val binding = RequestBinding(FlashConnectionProof.requestId(p.getString("requestId")), peerId, transcript, room)
                if (requestBinding != binding) {
                    accounts.requestBind(p, room, peer, if (port) "screen" else "files")
                    checkProfile(); check(activeRoomId == room && proven[peerId] == peer.getString("publicKey") && provenTranscripts[peerId] == transcript)
                    requestBinding = binding
                }
                return JSONObject().put("ok", true)
            }
            "account-send" -> return accounts.send(p)
            "account-presence" -> return accounts.presence()
            "account-incoming" -> return accounts.incoming()
            "list-contacts" -> return accounts.contacts()
            "remove-contact" -> return accounts.removeContact(p.getLong("accountId"))
            "signal" -> {
                val opening = p.getString("operation") in setOf("create", "join")
                if (opening) { check(!hasActiveSession); proven.clear(); provenTranscripts.clear(); verified.clear(); currentPeer = null; activeRoomId = null; requestBinding = null }
                return signalMutex.withLock {
                    signal.call(Wire.parse(p.toString(), 160 * 1024)).also { result ->
                        if (opening) activeRoomId = Wire.b64(Wire.un64(result["roomId"], 16, 16))
                    }
                }
            }
            "copy-invite" -> {
                val text = p.getString("text"); accounts.parseInvite(text)
                withContext(Dispatchers.Main) { (owner.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Приглашение Флэш", text)) }
                return JSONObject().put("ok", true)
            }
            "choose-source" -> {
                val uris = pick(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"; putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) })
                return files.select(uris)
            }
            "choose-folder" -> return files.selectFolder(pick(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)).single())
            "resume-source" -> return files.resumeSource(p.getString("transferId"))
            "choose-destination" -> {
                approvePeer(p.getString("peerDeviceId"))
                val resume = p.optBoolean("resume")
                val previous = if (resume) files.resumeTree(p.getJSONObject("manifest").getString("transferId")) else null
                val hasGrant = previous != null && owner.contentResolver.persistedUriPermissions.any { it.uri == previous && it.isReadPermission && it.isWritePermission }
                val uri = if (hasGrant) previous else pick(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                    if (previous != null) putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI, previous)
                }).single()
                val result = files.destination(Wire.parse(p.toString(), 2 * 1024 * 1024), uri)
                setTransferring(true)
                return result
            }
            "list-resumable" -> return files.resumable()
            "list-completed" -> return files.completed()
            "open-received-folder" -> {
                require(p.keys().asSequence().toSet() == setOf("transferId"))
                val downloads = FlashDownloads(owner, profileKey)
                // Older complete receipts are imported only after native byte readback.
                downloads.refresh()
                val folder = downloads.folderIntent(Wire.id(p.getString("transferId")), null)
                return withContext(Dispatchers.Main) {
                    checkProfile()
                    val activity = checkNotNull(host.get()) { "Открой Флэш, чтобы перейти в папку получения." }
                    check(!activity.isFinishing && !activity.isDestroyed && activity.window.decorView.hasWindowFocus()) { "Открой Флэш, чтобы перейти в папку получения." }
                    FlashDownloads.openFolder(activity, folder)
                    JSONObject().put("ok", true)
                }
            }
            "forget-transfer" -> { check(!activeTransfer); files.forget(p.getString("transferId"), p.getString("role")); return JSONObject().put("ok", true) }
            "transfer-status" -> {
                val done = p.getLong("transferred"); val total = p.getLong("totalBytes")
                require(done in 0..FlashFiles.LIMIT && total in done..FlashFiles.LIMIT)
                if (activeTransfer) withContext(Dispatchers.Main) { owner.progress(done, total) }
                return JSONObject().put("ok", true)
            }
            "transfer-session-closed" -> {
                val keys = p.keys().asSequence().toSet()
                require(keys == setOf("sourceId") || keys == setOf("receiveId"))
                val kind = keys.single()
                val capability = kind to Wire.id(p.getString(kind))
                return withContext(Dispatchers.Main) {
                    checkProfile()
                    check(activeTransfer && finishedCapability == capability) { "Эта передача ещё не завершена." }
                    setTransferring(false)
                    JSONObject().put("ok", true)
                }
            }
            "home-share-ready" -> {
                val approved = homeSession(p, emptySet(), requireActive = false, negotiate = true)
                return withContext(Dispatchers.Main) {
                    checkProfile()
                    val activity = host.get()
                    check(activity != null && !activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus()) { "Откройте Порт и подтвердите сеанс показа." }
                    check(!activeTransfer && (homeSession == null || homeSession == approved)) { "Сначала завершите текущую передачу." }
                    if (homeSession != approved) homeSessionConfirmed = false
                    homeSession = approved
                    if (!owner.setShareActive(true)) {
                        homeSession = null; homeSessionConfirmed = false
                        error("Разрешите уведомления Mouse, чтобы управлять сеансом показа из браузера.")
                    }
                    JSONObject().put("ok", true)
                }
            }
            "home-share-start" -> {
                val approved = homeSession(p, negotiate = true)
                return withContext(Dispatchers.Main) {
                    checkProfile(); check(homeSession == approved && homeSessionConfirmed) { "Сначала оба участника должны подтвердить сеанс показа." }
                    val activity = host.get()
                    check(activity != null && !activity.isFinishing && !activity.isDestroyed && activity.hasWindowFocus()) { "Подтвердите показ своего Дома на экране Порта." }
                    HomeShareProvider.start(profileKey, approved.profile)
                }
            }
            "home-share-frame" -> {
                val approved = homeSession(p, setOf("grantId") + if (p.has("budgetBytes")) setOf("budgetBytes") else emptySet())
                val budget = if (p.has("budgetBytes")) {
                    val raw = p.get("budgetBytes")
                    require((raw is Int || raw is Long) && (raw as Number).toLong() in 32768L..786432L)
                    (raw as Number).toInt()
                } else null
                approved.profile.budget(budget)
                val result = HomeShareProvider.frame(profileKey, Wire.id(p.getString("grantId")), budget)
                checkProfile()
                return if (homeSession == approved) result else JSONObject().put("ready", false).put("stopped", true)
            }
            "home-share-confirmed" -> {
                val approved = homeSession(p, negotiate = true)
                val actualSession = checkNotNull(homeSession)
                val peer = verified[approved.peerDeviceId]
                if (peer != null) check(proven[approved.peerDeviceId] == peer.getString("publicKey"))
                checkProfile(); check(actualSession == approved && homeSession === actualSession)
                if (peer != null) accounts.remember(JSONObject(peer.toString()).apply { remove("publicKey") })
                return withContext(Dispatchers.Main) {
                    checkProfile(); check(homeSession === actualSession)
                    homeSessionConfirmed = true
                    JSONObject().put("ok", true).put("remembered", peer != null)
                }
            }
            "home-share-preview" -> {
                val approved = homeSession(p, setOf("frame"))
                val result = HomeShareProvider.preview(profileKey, if (p.isNull("frame")) null else p.getJSONObject("frame"), approved.profile)
                checkProfile()
                if (homeSession != approved) withContext(Dispatchers.Main) { HomeShareProvider.clearPeer(profileKey) }
                return result
            }
            "home-share-stop" -> {
                val approved = homeSession(p)
                return withContext(Dispatchers.Main) {
                    if (homeSession == approved) HomeShareProvider.stop(profileKey)
                    JSONObject().put("ok", true)
                }
            }
            "home-share-end" -> {
                val approved = homeSession(p)
                return withContext(Dispatchers.Main) {
                    if (homeSession == approved) {
                        HomeShareProvider.stop(profileKey); HomeShareProvider.clearPeer(profileKey)
                        homeSession = null; homeSessionConfirmed = false; owner.setShareActive(false)
                    }
                    JSONObject().put("ok", true)
                }
            }
            else -> throw IllegalArgumentException("Unknown Flash operation")
        }
    }

    private fun homeSession(p: JSONObject, extra: Set<String> = emptySet(), requireActive: Boolean = true, negotiate: Boolean = false): HomeSession {
        val expected = setOf("peerDeviceId", "transcriptHash", "sessionHash") + extra +
            if (negotiate && p.has("performance")) setOf("performance") else emptySet()
        require(p.keys().asSequence().toSet() == expected)
        val peer = Wire.id(p.getString("peerDeviceId"))
        val transcript = Wire.hash(p.getString("transcriptHash"))
        val bound = Wire.hash(p.getString("sessionHash"))
        check(proven.containsKey(peer) && provenTranscripts[peer] == transcript && HomeCrypto.hash("MouseHomeShare:v1:$transcript") == bound) { "Соединение показа не подтверждено." }
        val profile = if (negotiate) HomeShareProfile.parse(if (p.has("performance")) p.getJSONObject("performance") else null)
            else homeSession?.profile ?: HomeShareProfile.LEGACY
        val approved = HomeSession(peer, transcript, bound, profile)
        if (requireActive) check(homeSession == approved) { "Сеанс показа уже закрыт." }
        return approved
    }

    private fun approvePeer(id: String) {
        check(proven.containsKey(id)) { "Устройство ещё не подтвердило соединение." }
        files.approvePeer(id)
        currentPeer = id
    }
    private suspend fun setTransferring(active: Boolean) = withContext(Dispatchers.Main) {
        activeTransfer = active
        finishedCapability = null
        owner.setTransferActive(active)
        updateScreenLock()
        if (!disposed) content.evaluateJavascript("globalThis.MouseFlashBackground?.(${backgroundActive});", null)
    }
    private fun updateScreenLock() {
        val window = host.get()?.window ?: return
        if (activeTransfer && !backgroundActive) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    private suspend fun pick(intent: Intent): List<Uri> = withContext(Dispatchers.Main) {
        check(picker == null) { "Выбор файла уже открыт." }
        val activity = checkNotNull(host.get()) { "Откройте Флэш, чтобы выбрать папку." }
        suspendCancellableCoroutine { continuation ->
            picker = continuation
            continuation.invokeOnCancellation { picker = null }
            try { activity.startActivityForResult(intent, PICKER) }
            catch (e: Exception) { picker = null; continuation.resumeWithException(e) }
        }
    }
    fun pickerResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != PICKER) return
        val task = picker ?: return
        picker = null
        if (resultCode != Activity.RESULT_OK || data == null) { task.resumeWithException(IllegalStateException("Выбор отменён")); return }
        val uris = mutableListOf<Uri>()
        data.clipData?.let { for (i in 0 until it.itemCount) uris.add(it.getItemAt(i).uri) }
        if (uris.isEmpty()) data.data?.let(uris::add)
        if (uris.isEmpty() || uris.size > 1000 || uris.any { it.scheme != "content" }) {
            task.resumeWithException(IllegalArgumentException("Выберите файлы на устройстве.")); return
        }
        val readGranted = (data.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0
        val writeGranted = (data.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0
        for (uri in uris) if ((data.flags and Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) != 0) try {
            when {
                readGranted && writeGranted -> owner.contentResolver.takePersistableUriPermission(uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                readGranted -> owner.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                writeGranted -> owner.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (_: SecurityException) { /* Resume can ask for the same folder again. */ }
        task.resume(uris.distinct())
    }
    private fun serialize(value: Any?): String = when (value) { null -> "null"; is Map<*, *>, is List<*> -> Wire.json(value); else -> HomeCrypto.json(value) }
    private fun reply(id: Long, payload: String, error: Any?) {
        val failure = when (error) { null -> "null"; is JSONObject -> error.toString(); else -> JSONObject.quote(error.toString()) }
        content.evaluateJavascript("${if (port) "MousePortReply" else "MouseFlashReply"}($id,$payload,$failure);", null)
    }
    private fun safeError(error: Exception): Any {
        if (error is AccountException) {
            val result = JSONObject().put("message", HomeAccountRepository.userMessage(error)).put("status", error.status)
            if (error.code.matches(Regex("[A-Z0-9_]{1,80}"))) result.put("code", error.code)
            runCatching { error.response?.optJSONObject("policy")?.let { result.put("policy", FlashConnectionProof.policy(it)) } }
            runCatching { error.response?.takeIf { it.has("serverTime") }?.let { result.put("serverTime", AccountProof.number(it.get("serverTime"))) } }
            return result
        }
        val message = error.message.orEmpty()
        return if (message.any { it in 'А'..'я' || it == 'ё' || it == 'Ё' }) message.take(300) else "Не удалось продолжить передачу. Проверьте приглашение, свободное место или выберите файлы заново."
    }
    fun requestPause() {
        if (!disposed) {
            if (finishedCapability != null) { shutdown(); return }
            if (activeTransfer) files.interruptActive()
            if (port) {
                HomeShareProvider.stop(profileKey); HomeShareProvider.clearPeer(profileKey)
                homeSession = null; homeSessionConfirmed = false; owner.setShareActive(false)
            }
            content.evaluateJavascript("globalThis.dispatchEvent(new Event('mouse-flash-native-pause'));", null)
        }
    }
    fun shutdown() {
        if (disposed) return
        disposed = true
        repository.setPrivateMode(true)
        FlashAccounts.invalidateRequests()
        activeTransfer = false
        finishedCapability = null
        if (port) { HomeShareProvider.stop(profileKey); HomeShareProvider.clearPeer(profileKey) }
        homeSession = null; homeSessionConfirmed = false
        proven.clear(); provenTranscripts.clear(); verified.clear(); activeRoomId = null; requestBinding = null
        if (::files.isInitialized) files.stopWrites()
        picker?.cancel(); picker = null
        scope.cancel()
        host.get()?.finish(); host.clear()
        contextWrapper.baseContext = owner.applicationContext
        (content.parent as? ViewGroup)?.removeView(content)
        content.removeJavascriptInterface(bridgeName); content.stopLoading(); content.destroy()
        Thread { signal.close(); if (::files.isInitialized) files.close() }.start()
        owner.runtimeStopped(this)
    }
    companion object {
        private const val PICKER = 0x4d46
        private val ASSETS = setOf("base.css", "mobile.css", "native.js", "crypto.js", "transfer.js", "flash.js", "home-share.js", "home-share.css", "connection-ui.js", "connection-ui.css", "port-viewer.js", "port-viewer.css", "chrome-icons.js")
        private val FILE_ACTIONS = setOf("bind-peer", "read-block", "source-hash", "write-block", "complete-file", "finish", "pause")
        private val FILE_UI_ACTIONS = setOf("choose-source", "choose-folder", "resume-source", "choose-destination", "list-resumable", "list-completed", "open-received-folder", "forget-transfer", "transfer-status", "transfer-session-closed")
    }
}
