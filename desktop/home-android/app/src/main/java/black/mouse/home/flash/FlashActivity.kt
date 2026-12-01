package black.mouse.home.flash

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import black.mouse.home.BuildConfig
import black.mouse.home.identity.HomeAccountRepository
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
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Isolated packaged Flash surface. Arbitrary websites never receive this bridge. */
class FlashActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val repository by lazy { HomeAccountRepository(this) }
    private lateinit var signal: SignalClient
    private lateinit var accounts: FlashAccounts
    private lateinit var files: FlashFiles
    private lateinit var content: WebView
    private val proven = ConcurrentHashMap<String, String>()
    private val verified = ConcurrentHashMap<String, JSONObject>()
    private var currentPeer: String? = null
    private val pending = AtomicInteger(0)
    private val signalMutex = Mutex()
    private var picker: CancellableContinuation<List<Uri>>? = null
    @Volatile private var disposed = false
    private var theme = "dark"
    private var stun = "stun:mouse.black:3478"
    @Volatile private var activeTransfer = false
    private fun dp(value: Int) = (resources.displayMetrics.density * value).toInt()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent.getBooleanExtra("private", false)) { finish(); return }
        theme = intent.getStringExtra("theme")?.takeIf { it in setOf("dark", "light") }
            ?: if ((resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES) "dark" else "light"
        val testBroker = if (BuildConfig.DEBUG) intent.getStringExtra("testBroker") else null
        signal = if (testBroker == null) SignalClient() else SignalClient(testBroker, true)
        if (BuildConfig.DEBUG && testBroker != null) intent.getStringExtra("testStun")?.let { value ->
            val match = Regex("^stun:(127\\.0\\.0\\.1|10\\.0\\.2\\.2):([0-9]{1,5})$").matchEntire(value)
            require(match != null && match.groupValues[2].toInt() in 1..65535)
            stun = value
        }
        accounts = FlashAccounts(this, repository, signal)
        try { if (cleaned.compareAndSet(false, true)) FlashFiles.cleanAbandoned(this); files = FlashFiles(this) }
        catch (_: Exception) { AlertDialog.Builder(this).setMessage("Не удалось подготовить место для передачи файлов.").setPositiveButton("Закрыть") { _, _ -> finish() }.show(); return }
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val light = theme == "light"; val background = Color.parseColor(if (light) "#f5f5f6" else "#10151e")
        val foreground = Color.parseColor(if (light) "#202328" else "#edf1f6")
        window.statusBarColor = background; window.navigationBarColor = background
        if (light) window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(background) }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = android.view.Gravity.CENTER_VERTICAL; setPadding(dp(8), 0, dp(16), 0) }
        val back = Button(this).apply { text = "‹"; textSize = 28f; contentDescription = "Вернуться в Дом"; setTextColor(foreground); backgroundTintList = android.content.res.ColorStateList.valueOf(background); setOnClickListener { requestClose() } }
        bar.addView(back, LinearLayout.LayoutParams(dp(52), dp(52)))
        bar.addView(TextView(this).apply { text = "Флэш"; textSize = 21f; setTextColor(foreground); typeface = android.graphics.Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(0, dp(52), 1f))
        layout.addView(bar); content = createWebView(); layout.addView(content, LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(layout)
        content.loadUrl(ORIGIN + "/index.html")
    }
    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView {
        val view = WebView(this); view.id = View.generateViewId(); view.tag = "mouse_flash_native"
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view.setBackgroundColor(Color.parseColor(if (theme == "light") "#f5f5f6" else "#10151e"))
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
                if (url != ORIGIN + "/index.html") { v.removeJavascriptInterface("MouseFlashBridge"); v.stopLoading(); finish() }
            }
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse {
                val u = request.url; val name = u.path?.removePrefix("/")
                if (request.method == "GET" && u.scheme == "https" && u.host == "flash.mouse.invalid" && u.port == -1 && u.userInfo == null && u.query == null && name in ASSETS) try {
                    val mime = when { name!!.endsWith(".html") -> "text/html"; name.endsWith(".css") -> "text/css"; else -> "text/javascript" }
                    return WebResourceResponse(mime, "UTF-8", 200, "OK", mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff", "Content-Security-Policy" to "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"), assets.open("flash/$name"))
                } catch (_: Exception) { }
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
        view.addJavascriptInterface(NativeBridge(), "MouseFlashBridge"); return view
    }
    private inner class NativeBridge {
        @JavascriptInterface fun post(raw: String) {
            if (disposed || raw.toByteArray().size > 2 * 1024 * 1024) return
            if (pending.incrementAndGet() > 12) { pending.decrementAndGet(); return }
            scope.launch {
                var id = 0L
                try {
                    val parsed = withContext(Dispatchers.IO) { Wire.parse(raw, 2 * 1024 * 1024) }
                    Wire.keys(parsed, "id", "action", "payload"); id = Wire.integer(parsed["id"])
                    val action = Wire.string(parsed["action"], 40); val payload = JSONObject(Wire.json(Wire.`object`(parsed["payload"])))
                    val result = withContext(Dispatchers.IO) { dispatch(action, payload) }
                    if (!disposed) reply(id, result, null)
                } catch (error: Exception) {
                    if (!disposed && id > 0) reply(id, null, safeError(error))
                } finally { pending.decrementAndGet() }
            }
        }
    }
    private suspend fun dispatch(action: String, p: JSONObject): Any? {
        check(!disposed)
        when (action) {
            "config" -> return JSONObject().put("device", repository.identity.identity()).put("broker", signal.origin())
                .put("stunServers", JSONArray().put(JSONObject().put("urls", stun))).put("freeLimitBytes", FlashFiles.LIMIT)
                .put("blockBytes", FlashFiles.BLOCK).put("panel", true).put("theme", theme).put("account", accounts.snapshot() ?: JSONObject.NULL)
            "identity-sign" -> return JSONObject().put("signature", repository.identity.sign(p.getString("transcriptHash"))).put("deviceId", repository.identity.deviceId)
            "identity-verify" -> {
                val value = repository.identity.verify(p.getJSONObject("identity"), p.getString("transcriptHash"), p.getString("signature"))
                proven[value.getString("deviceId")] = p.getJSONObject("identity").getString("publicKey"); return value
            }
            "account-verify" -> {
                if (p.isNull("certificate")) return null
                val peer = accounts.verifyPeer(p.getJSONObject("certificate"), p.getJSONObject("identity"))
                verified[peer.getString("deviceId")] = JSONObject(peer.toString()).put("publicKey", p.getJSONObject("identity").getString("publicKey")); return peer
            }
            "account-devices" -> return accounts.lookup(p.getLong("accountId"))
            "account-send" -> return accounts.send(p)
            "account-presence" -> return accounts.presence()
            "account-incoming" -> return accounts.incoming()
            "list-contacts" -> return accounts.contacts()
            "remove-contact" -> return accounts.removeContact(p.getLong("accountId"))
            "signal" -> {
                if (p.getString("operation") in setOf("create", "join")) { check(!activeTransfer); proven.clear(); verified.clear(); currentPeer = null }
                return signalMutex.withLock { JSONObject(Wire.json(signal.call(Wire.parse(p.toString(), 160 * 1024)))) }
            }
            "copy-invite" -> {
                val text = p.getString("text"); accounts.parseInvite(text)
                withContext(Dispatchers.Main) { (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Приглашение Флэш", text)) }
                return JSONObject().put("ok", true)
            }
            "choose-source" -> { val uris = pick(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"; putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }); return JSONObject(Wire.json(files.select(uris))) }
            "choose-folder" -> { val uri = pick(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)).single(); return JSONObject(Wire.json(files.selectFolder(uri))) }
            "resume-source" -> return JSONObject(Wire.json(files.resumeSource(p.getString("transferId"))))
            "choose-destination" -> {
                approvePeer(p.getString("peerDeviceId")); require(!p.optBoolean("resume"))
                val uri = pick(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)).single()
                val result = files.destination(Wire.parse(p.toString(), 2 * 1024 * 1024), uri); setTransferring(true); return JSONObject(Wire.json(result))
            }
            "list-resumable" -> return JSONObject().put("send", JSONArray()).put("receive", JSONArray())
            "list-completed" -> return JSONArray()
            "forget-transfer" -> { files.cancelTransfer(); setTransferring(false); return JSONObject().put("ok", true) }
        }
        require(action in setOf("bind-peer", "read-block", "source-hash", "write-block", "complete-file", "finish", "pause"))
        if (action == "bind-peer") { approvePeer(p.getString("peerDeviceId")); setTransferring(true) }
        val result = files.call(action, Wire.parse(p.toString(), 2 * 1024 * 1024))
        if (action == "finish") currentPeer?.let { id -> verified[id]?.let { peer -> if (proven[id] == peer.getString("publicKey")) accounts.remember(JSONObject(peer.toString()).apply { remove("publicKey") }) } }
        if (action == "finish" || action == "pause") setTransferring(false)
        return JSONObject(Wire.json(result))
    }
    private fun approvePeer(id: String) { check(proven.containsKey(id)) { "Устройство ещё не подтвердило соединение." }; files.approvePeer(id); currentPeer = id }
    private suspend fun setTransferring(active: Boolean) = withContext(Dispatchers.Main) {
        activeTransfer = active
        if (active) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    private suspend fun pick(intent: Intent): List<Uri> = withContext(Dispatchers.Main) {
        check(picker == null) { "Выбор файла уже открыт." }
        suspendCancellableCoroutine { continuation -> picker = continuation; continuation.invokeOnCancellation { picker = null }; try { startActivityForResult(intent, PICKER) } catch (e: Exception) { picker = null; continuation.resumeWithException(e) } }
    }
    @Deprecated("Activity result kept for API26 without a second navigation host")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICKER) return
        val task = picker ?: return; picker = null
        if (resultCode != RESULT_OK || data == null) { task.resumeWithException(IllegalStateException("Выбор отменён")); return }
        val uris = mutableListOf<Uri>(); data.clipData?.let { for (i in 0 until it.itemCount) uris.add(it.getItemAt(i).uri) }; if (uris.isEmpty()) data.data?.let(uris::add)
        if (uris.isEmpty() || uris.size > 1000 || uris.any { it.scheme != "content" }) task.resumeWithException(IllegalArgumentException("Выберите файлы на устройстве.")) else task.resume(uris.distinct())
    }
    private fun reply(id: Long, value: Any?, error: String?) {
        val payload = if (value == null) "null" else HomeCrypto.json(value)
        content.evaluateJavascript("MouseFlashReply($id,$payload,${if (error == null) "null" else JSONObject.quote(error)});", null)
    }
    private fun safeError(error: Exception): String {
        val message = error.message.orEmpty()
        return if (message.any { it in 'А'..'я' || it == 'ё' || it == 'Ё' }) message.take(300) else "Не удалось продолжить передачу. Проверьте приглашение, свободное место или выберите файлы заново."
    }
    private fun requestClose() {
        if (!activeTransfer) { finish(); return }
        AlertDialog.Builder(this).setTitle("Остановить передачу?").setMessage("Уже сохранённые и проверенные файлы останутся на устройстве.")
            .setNegativeButton("Продолжить", null).setPositiveButton("Остановить") { _, _ -> finish() }.show()
    }
    @Deprecated("Native back is deliberately confirmation-bound during a transfer")
    override fun onBackPressed() = requestClose()
    override fun onDestroy() {
        disposed = true; picker?.cancel(); picker = null; scope.cancel()
        if (::signal.isInitialized) signal.close()
        if (::content.isInitialized) { content.removeJavascriptInterface("MouseFlashBridge"); content.stopLoading(); content.destroy() }
        if (::files.isInitialized) Thread { files.close() }.start()
        super.onDestroy()
    }
    companion object {
        private const val ORIGIN = "https://flash.mouse.invalid"
        private const val PICKER = 0x4d46
        private val cleaned = AtomicBoolean(false)
        private val ASSETS = setOf("index.html", "base.css", "mobile.css", "native.js", "crypto.js", "transfer.js", "flash.js")
    }
}
