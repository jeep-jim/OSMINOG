package black.mouse.home.tv

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.wifi.WifiManager
import android.os.Bundle
import android.os.Build
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import black.mouse.home.R
import black.mouse.home.MainActivity
import black.mouse.tvlink.TvClient
import black.mouse.tvlink.TvEndpoint
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URI
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.roundToInt

/** Controller only. No capture, accessibility, notification listener or foreground service. */
class TvActivity : FragmentActivity() {
    private lateinit var store: TvPairStore
    private val epoch = AtomicLong()
    @Volatile private var client: TvClient? = null
    private var discovery: TvDiscovery? = null
    private val dlna = DlnaController()
    private var multicast: WifiManager.MulticastLock? = null
    private var poll: Job? = null
    private var pollInFlight = false
    @Volatile private var visible = false
    private var initialized = false
    private var resumePair: TvPairStore.Pair? = null
    private var sendPending = false
    private var selectedDlna by mutableStateOf<DlnaController.Device?>(null)
    private var saved by mutableStateOf<List<TvPairStore.Pair>>(emptyList())
    private var found by mutableStateOf<List<TvDiscovery.Device>>(emptyList())
    private var renderers by mutableStateOf<List<DlnaController.Device>>(emptyList())
    private var busy by mutableStateOf(false)
    private var discovering by mutableStateOf(false)
    private var connected by mutableStateOf(false)
    private var title by mutableStateOf("")
    private var message by mutableStateOf("")
    private var state by mutableStateOf<Map<String, Any>>(emptyMap())
    private var mediaUrl by mutableStateOf("")
    private var pairingText by mutableStateOf("")
    private var manual by mutableStateOf(false)
    private var directMedia by mutableStateOf(false)
    private var storageFailure by mutableStateOf(false)
    private var pointerSupported by mutableStateOf(false)
    private var remoteMode by mutableStateOf("touchpad")
    private var airEnabled by mutableStateOf(false)
    private var airAvailable by mutableStateOf(false)
    private lateinit var airMouse: AirMouseSensor
    private lateinit var bluetooth: BluetoothTvRemote
    private var bluetoothExpanded by mutableStateOf(false)
    private var bluetoothRequested = false
    private var bluetoothState by mutableStateOf("idle")
    private var bluetoothName by mutableStateOf("")
    private var bluetoothDevices by mutableStateOf<List<BluetoothTvRemote.Device>>(emptyList())
    private var controlViaBluetooth by mutableStateOf(false)
    private var pointerJob: Job? = null
    private data class PointerInput(val operation: String, var dx: Int = 0, var dy: Int = 0)
    private val pointerInputs = ArrayDeque<PointerInput>()
    private val bluetoothPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        if (grants.values.all { it }) startBluetooth()
        else bluetoothState = "permission"
    }
    private val bluetoothEnable = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (visible && bluetoothRequested) bluetooth.start()
    }
    private val bluetoothPairing = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (visible && bluetoothRequested) { bluetooth.start(); bluetoothExpanded = true }
    }
    private val scanner = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == RESULT_OK) result.data?.getStringExtra(QrScannerActivity.RESULT_QR)?.let(::pair)
    }
    private val camera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) scanner.launch(Intent(this, QrScannerActivity::class.java))
        else message = text("Для сканирования нужна камера. Можно вставить ссылку подключения.", "Camera access is needed to scan. You can paste the pairing link instead.")
    }

    override fun attachBaseContext(base: Context) = super.attachBaseContext(TvContext.wrap(base))
    private fun text(ru: String, en: String) = if (resources.configuration.locales[0].language == "ru") ru else en

    override fun onCreate(savedInstanceState: Bundle?) {
        val dark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        setTheme(if (dark) R.style.HomeThemeDark else R.style.HomeTheme)
        super.onCreate(savedInstanceState)
        val profile = intent.getStringExtra("profileKey")
        if (profile == null || !profile.matches(Regex("(?:guest-[A-Za-z0-9-]+|account-[0-9]+)"))) { finish(); return }
        store = TvPairStore(this, profile)
        airMouse = AirMouseSensor(this, { @Suppress("DEPRECATION") windowManager.defaultDisplay.rotation }) { dx, dy -> pointer("move", dx, dy) }
        airAvailable = airMouse.available
        bluetooth = BluetoothTvRemote(this) { next, name, devices ->
            if (isDestroyed) return@BluetoothTvRemote
            bluetoothState = next; bluetoothName = name; bluetoothDevices = devices
            if (next == "connected") { clearPointerLane(); stopAirMouse(); controlViaBluetooth = true; remoteMode = "touchpad" }
            else if (controlViaBluetooth) { controlViaBluetooth = false; stopAirMouse() }
        }
        mediaUrl = intent.getStringExtra("url").orEmpty().take(8192)
        sendPending = intent.getBooleanExtra("sendOnConnect", false) && mediaUrl.isNotBlank()
        intent.removeExtra("sendOnConnect")
        enableEdgeToEdge()
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (android.os.Build.VERSION.SDK_INT >= 29) { window.isNavigationBarContrastEnforced = false; window.isStatusBarContrastEnforced = false }
        androidx.core.view.WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark
        }
        setContent { black.mouse.home.ui.MouseHomeTheme(if (dark) "dark" else "light") { TvScreen() } }
        lifecycleScope.launch {
            saved = try { withContext(Dispatchers.IO) { store.read() } } catch (_: Exception) { storageFailure = true; emptyList() }
            initialized = true
            if (visible) { startDiscovery(); saved.firstOrNull()?.let(::connectSaved) }
        }
    }

    override fun onNewIntent(newIntent: Intent) {
        super.onNewIntent(newIntent)
        val previousProfile = intent.getStringExtra("profileKey")
        setIntent(newIntent)
        if (newIntent.getStringExtra("profileKey") != previousProfile) { disconnectControl(false); recreate(); return }
        mediaUrl = newIntent.getStringExtra("url").orEmpty().take(8192)
        sendPending = newIntent.getBooleanExtra("sendOnConnect", false) && mediaUrl.isNotBlank()
        newIntent.removeExtra("sendOnConnect")
        directMedia = selectedDlna != null
        if (sendPending && connected) drainPendingLink()
        else if (sendPending && !busy) saved.firstOrNull()?.let(::connectSaved)
    }

    override fun onStart() {
        super.onStart(); visible = true
        if (::bluetooth.isInitialized && bluetoothRequested) bluetooth.start()
        if (initialized) {
            startDiscovery()
            val remembered = resumePair
            if (remembered != null) connectSaved(remembered)
            else selectedDlna?.let { receiver ->
                connected = true; state = emptyMap()
                message = text("Проверяем состояние телевизора…", "Checking TV status…")
                dlnaAction { dlna.status(receiver).get() }
            }
        }
    }

    override fun onStop() {
        visible = false
        stopAirMouse()
        if (::bluetooth.isInitialized) bluetooth.close()
        bluetoothState = "idle"; controlViaBluetooth = false
        disconnectControl(remember = true)
        discovery?.close(); discovery = null
        releaseMulticast()
        super.onStop()
    }

    override fun onDestroy() { dlna.close(); super.onDestroy() }

    override fun onPause() { stopAirMouse(); super.onPause() }

    private fun startDiscovery() {
        if (!visible || discovery != null) return
        found = emptyList()
        discovery = TvDiscovery(this, { device -> found = (found.filter { it.id != device.id } + device).take(32) }, {
            if (!connected && !busy) message = text("Поиск Mouse TV недоступен. Подключись по QR на телевизоре.", "Mouse TV discovery is unavailable. Scan the QR shown on the TV.")
        }).also { it.start() }
    }

    private fun scan() {
        resumePair = null
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
            scanner.launch(Intent(this, QrScannerActivity::class.java))
        else camera.launch(Manifest.permission.CAMERA)
    }

    private fun pair(value: String) {
        pairingText = ""; manual = false
        val endpoint = try { TvEndpoint.parseQr(value) } catch (_: Exception) {
            message = text("Это не ссылка подключения Mouse TV. Открой новый QR на телевизоре.", "This is not a Mouse TV pairing link. Open a new QR on the TV."); return
        }
        connect(endpoint, null)
    }

    private fun connectSaved(pair: TvPairStore.Pair) {
        disconnectControl(false); selectedDlna = null; directMedia = false
        // Keep the already approved target if another stop interrupts discovery.
        // Explicit disconnect/cancel still clears it through disconnectControl(false).
        resumePair = pair
        busy = true; title = pair.name
        message = text("Ищем сохранённый телевизор…", "Finding your saved TV…")
        val ticket = epoch.get()
        lifecycleScope.launch {
            var located = found.firstOrNull { it.id == pair.deviceId }
            var tries = 0
            while (located == null && tries++ < 40 && visible && epoch.get() == ticket) {
                delay(100); located = found.firstOrNull { it.id == pair.deviceId }
            }
            if (!visible || epoch.get() != ticket) return@launch
            val endpoint = located?.let { pair.endpoint.withAddress(it.host, it.port) } ?: pair.endpoint
            connect(endpoint, pair)
        }
    }

    private fun connect(endpoint: TvEndpoint, previous: TvPairStore.Pair?) {
        disconnectControl(false)
        // Only a previously approved pairing survives a stop during this handshake.
        // A new QR has previous == null and cannot create a remembered grant here.
        selectedDlna = null; directMedia = false; resumePair = previous
        busy = true; title = previous?.name ?: "Mouse TV"
        message = text("Подключаемся к телевизору…", "Connecting to the TV…")
        val ticket = epoch.get()
        lifecycleScope.launch {
            try {
                // Capture the authenticated handshake before posting its UI event.
                // Coroutine resumption and Activity's Handler need not run in order.
                val readyPointer = AtomicBoolean(false)
                val connection = withContext(Dispatchers.IO) {
                    TvClient.connect(endpoint, "Mouse Android", object : TvClient.Listener {
                        override fun onConnecting(pending: TvClient) {
                            if (epoch.get() == ticket && visible) client = pending else pending.close()
                        }
                        override fun onEvent(event: Map<String, Any>) {
                            if (event["type"] == "ready") readyPointer.set((event["capabilities"] as? List<*>)?.contains("pointer") == true)
                            runOnUiThread {
                            if (epoch.get() != ticket || !visible) return@runOnUiThread
                            when (event["type"]) {
                                "pairing" -> message = text("Подтверди подключение на телевизоре.", "Approve this connection on the TV.")
                                "ready" -> updateState(event["state"])
                                "state" -> updateState(event["state"])
                                "disconnected", "error" -> { stopAirMouse(); connected = false; busy = false; message = text("Связь с пультом прервалась. Просмотр на ТВ продолжает работать самостоятельно.", "Remote connection lost. Playback on the TV runs independently.") }
                            }
                        } }
                    }, { epoch.get() != ticket || !visible })
                }
                if (!visible || epoch.get() != ticket) { connection.close(); return@launch }
                val device = connection.device()
                val id = device["id"] as? String ?: error("Missing TV identity")
                check(previous == null || previous.deviceId == id)
                val name = (device["name"] as? String)?.take(128)?.ifBlank { "Mouse TV" } ?: "Mouse TV"
                val approved = TvPairStore.Pair(id, name, endpoint)
                resumePair = approved
                pointerSupported = readyPointer.get()
                client = connection; title = name; connected = true; busy = false; updateState(connection.state())
                controlViaBluetooth = false; remoteMode = if (pointerSupported) "touchpad" else "buttons"
                if (pointerSupported) pointer("show")
                message = text("Подключено. Экран телефона можно выключить после запуска видео на ТВ.", "Connected. You can turn off the phone screen after video starts on the TV.")
                try { saved = withContext(Dispatchers.IO) { store.save(approved); store.read() } }
                catch (_: Exception) { storageFailure = true }
                if (!visible || epoch.get() != ticket) { connection.close(); return@launch }
                poll = lifecycleScope.launch {
                    while (isActive && visible && connected && epoch.get() == ticket) {
                        delay(2000)
                        if (!busy) send("state", emptyMap(), silent = true)
                    }
                }
                drainPendingLink()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (epoch.get() == ticket && visible) {
                    client?.close(); client = null; connected = false; busy = false
                    message = text("Не удалось подключиться. Открой Mouse TV, проверь общую сеть Wi‑Fi и подтверди новый QR на ТВ.", "Could not connect. Open Mouse TV, check that both devices are on the same Wi-Fi network and approve a new TV QR.")
                }
            }
        }
    }

    private fun disconnectControl(remember: Boolean) {
        epoch.incrementAndGet(); poll?.cancel(); poll = null
        clearPointerLane(); stopAirMouse()
        client?.close(); client = null
        connected = false; busy = false; pollInFlight = false; pointerSupported = false
        if (!remember) resumePair = null
    }

    private fun hasPointer() = if (controlViaBluetooth) bluetoothState == "connected" else connected && selectedDlna == null && pointerSupported
    private fun clearPointerLane() { pointerJob?.cancel(); pointerJob = null; pointerInputs.clear() }

    /** Separate, bounded, ordered lane: sensor movement cannot disable the browser/send buttons. */
    private fun pointer(operation: String, dx: Int = 0, dy: Int = 0) {
        if (!visible || !hasPointer()) return
        if (controlViaBluetooth) {
            val accepted = when (operation) {
                "move" -> bluetooth.move(dx.coerceIn(-127,127), dy.coerceIn(-127,127))
                "scroll" -> bluetooth.scroll(dy.coerceIn(-20,20))
                "click" -> bluetooth.click()
                else -> true
            }
            if (!accepted) message = text("Bluetooth не передал действие. Проверь соединение с телевизором.", "Bluetooth could not send the action. Check the TV connection.")
            return
        }
        val connection = client ?: return
        val limit = if (operation == "scroll") 20 else 1024
        val last = pointerInputs.lastOrNull()
        if (operation == "move" && last?.operation == "move") {
            last.dx = (last.dx + dx).coerceIn(-limit, limit); last.dy = (last.dy + dy).coerceIn(-limit, limit)
        } else {
            if (pointerInputs.size >= 16) return
            pointerInputs.addLast(PointerInput(operation, dx.coerceIn(-limit, limit), dy.coerceIn(-limit, limit)))
        }
        if (pointerJob?.isActive == true) return
        val ticket = epoch.get()
        pointerJob = lifecycleScope.launch {
            try {
                while (isActive && visible && connected && epoch.get() == ticket && pointerInputs.isNotEmpty()) {
                    val next = pointerInputs.removeFirst()
                    val fields = mutableMapOf<String, Any>("operation" to next.operation)
                    if (next.operation == "move" || next.operation == "scroll") { fields["dx"] = next.dx; fields["dy"] = next.dy }
                    val result = withContext(Dispatchers.IO) { connection.command(UUID.randomUUID().toString().replace("-", ""), "pointer", fields) }
                    if (epoch.get() != ticket || !visible) return@launch
                    updateState(result["state"])
                    if (result["status"] == "error") { stopAirMouse(); pointerInputs.clear(); message = text("ТВ не выполнил движение курсора. Проверь версию Mouse TV.", "The TV could not move the pointer. Check the Mouse TV version."); break }
                    delay(32)
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (visible && epoch.get() == ticket) { stopAirMouse(); pointerInputs.clear(); message = text("Курсор не ответил. Подключись к ТВ снова.", "The pointer did not respond. Reconnect to the TV.") } }
        }
    }

    private fun stopAirMouse() { if (::airMouse.isInitialized) airMouse.stop(); airEnabled = false }
    private fun toggleAirMouse() {
        if (airEnabled) { stopAirMouse(); return }
        if (!airAvailable || !hasPointer()) return
        airEnabled = airMouse.start()
        if (!airEnabled) message = text("Датчик движения недоступен. Управляй курсором с сенсорной панели.", "Motion sensor is unavailable. Use the touchpad to move the pointer.")
        else { remoteMode = "touchpad"; pointer("show") }
    }

    private fun remoteKey(key: String) {
        if (controlViaBluetooth && bluetoothState == "connected") {
            if (!bluetooth.key(key)) message = text("Bluetooth не передал кнопку.", "Bluetooth could not send the key.")
        } else send("key", mapOf("key" to key))
    }

    private fun mediaAction(operation: String) {
        if (controlViaBluetooth && bluetoothState == "connected") { bluetooth.media(operation); return }
        selectedDlna?.let { device -> dlnaAction { if (operation == "play") dlna.play(device).get() else dlna.pause(device).get() } }
            ?: send("media", mapOf("operation" to operation))
    }

    private fun startBluetooth() {
        bluetoothExpanded = true; bluetoothRequested = true
        if (Build.VERSION.SDK_INT < 28) { bluetoothState = "unsupported"; return }
        if (Build.VERSION.SDK_INT >= 31) {
            val permissions = arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE)
            if (permissions.any { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }) {
                bluetoothPermission.launch(permissions); return
            }
        }
        bluetooth.start()
    }

    private fun bluetoothLabel() = when (bluetoothState) {
        "connected" -> text("Подключено: ", "Connected: ") + bluetoothName
        "ready" -> text("Выбери сопряжённый ТВ или добавь новый.", "Choose a paired TV or add a new one.")
        "starting" -> text("Готовим Bluetooth-пульт…", "Preparing Bluetooth remote…")
        "connecting" -> text("Подключаем пульт…", "Connecting remote…")
        "disabled" -> text("Включи Bluetooth на телефоне.", "Turn on Bluetooth on the phone.")
        "permission" -> text("Для Bluetooth-пульта нужен доступ к устройствам поблизости.", "The Bluetooth remote needs nearby-device permission.")
        "unsupported", "unavailable" -> text("Этот телефон не предоставил режим Bluetooth-мыши. Пульт Mouse TV по Wi‑Fi доступен отдельно.", "This phone did not provide Bluetooth mouse mode. The Mouse TV Wi-Fi remote is available separately.")
        "failed" -> text("ТВ не подтвердил подключение мыши. Проверь сопряжение и поддержку Bluetooth-мышей на ТВ.", "The TV did not confirm the mouse connection. Check pairing and Bluetooth mouse support on the TV.")
        else -> text("Управляй меню телевизора и другими приложениями как обычной Bluetooth-мышью. ТВ должен поддерживать мышь и клавиатуру.", "Control TV menus and other apps like a regular Bluetooth mouse. The TV must support a Bluetooth mouse and keyboard.")
    }

    private fun updateState(value: Any?) {
        @Suppress("UNCHECKED_CAST")
        val incoming = value as? Map<String, Any> ?: return
        state = incoming.toMap()
    }

    private fun stateLabel(): String = when (state["status"]) {
        "loading" -> text("Загружается на ТВ", "Loading on TV")
        "opened" -> text("Страница открыта на ТВ", "Page opened on TV")
        "playing" -> text("Видео воспроизводится на ТВ", "Video is playing on TV")
        "paused" -> text("Видео на паузе", "Video paused")
        "ended" -> text("Видео завершилось", "Video ended")
        "error" -> text("ТВ сообщил об ошибке открытия", "TV reported an opening error")
        else -> if (connected) text("Пульт подключён", "Remote connected") else text("Телевизор не выбран", "No TV selected")
    }

    private fun validUrl(): String? {
        val raw = mediaUrl.trim()
        return try { val uri = URI(raw); if (raw.length in 1..8192 && uri.scheme?.lowercase() in listOf("http", "https") &&
            !uri.host.isNullOrBlank() && uri.rawUserInfo == null && raw.none { it.code < 32 || it.code == 127 }) raw else null }
        catch (_: Exception) { null }
    }

    private fun sendUrl() {
        val url = validUrl() ?: run { message = text("Введи ссылку http или https.", "Enter an http or https link."); return }
        if (busy) { sendPending = true; return }
        val device = selectedDlna
        if (device != null) { sendPending = false; dlnaAction { dlna.loadMedia(device, URI(url)).get() }; return }
        if (!connected) { sendPending = true; message = text("Сначала подключи телевизор. Затем ссылка откроется на нём.", "Connect a TV first. The link will then open there."); return }
        sendPending = false
        if (directMedia) send("loadMedia", mapOf("url" to url))
        else send("openUrl", mapOf("url" to url, "fullscreen" to true))
    }

    private fun drainPendingLink() {
        if (sendPending && visible && connected && !busy) { sendPending = false; sendUrl() }
    }

    private fun send(action: String, fields: Map<String, Any>, silent: Boolean = false) {
        val connection = client ?: return
        if (busy || silent && pollInFlight) return
        val ticket = epoch.get()
        if (silent) pollInFlight = true else busy = true
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { connection.command(UUID.randomUUID().toString().replace("-", ""), action, fields) }
                if (epoch.get() != ticket || !visible) return@launch
                updateState(result["state"])
                if (result["status"] == "error") message = text("ТВ не выполнил действие. Проверь открытую страницу и доступность её плеера.", "The TV could not perform this action. Check the open page and its player.")
                else if (!silent) message = if (result["status"] == "accepted") text("Ссылка принята. Ждём открытия на ТВ…", "Link accepted. Waiting for the TV to open it…") else stateLabel()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (epoch.get() == ticket && visible) { connected = false; message = text("ТВ не ответил. Подключись снова; повторную команду отправишь сам.", "The TV did not respond. Reconnect and send the command again.") }
            } finally { if (epoch.get() == ticket) { if (silent) pollInFlight = false else busy = false; drainPendingLink() } }
        }
    }

    private fun forget() {
        val pair = resumePair ?: return
        val connection = client ?: return
        busy = true; resumePair = null
        lifecycleScope.launch {
            var revoked = false
            try {
                withContext(Dispatchers.IO) {
                    try { connection.revoke(); revoked = true } catch (_: Exception) {}
                    store.forget(pair.deviceId)
                }
                saved = withContext(Dispatchers.IO) { store.read() }
                message = if (revoked) text("Подключение отозвано. Воспроизведение на ТВ продолжается.", "Pairing revoked. TV playback continues.")
                    else text("ТВ удалён с телефона. Отзови этот пульт также в настройках Mouse TV.", "TV removed from this phone. Also revoke this controller in Mouse TV settings.")
            } catch (_: Exception) {
                storageFailure = true
                message = text("Не удалось удалить сохранённое подключение. Отзови его на телевизоре.", "Could not remove saved pairing. Revoke it on the TV.")
            } finally { disconnectControl(false) }
        }
    }

    private fun discoverMediaReceivers() {
        if (discovering) return
        discovering = true; renderers = emptyList()
        try {
            multicast = applicationContext.getSystemService(WifiManager::class.java).createMulticastLock("mouse-tv-discovery").apply { setReferenceCounted(false); acquire() }
        } catch (_: Exception) {}
        lifecycleScope.launch {
            try {
                val devices = withContext(Dispatchers.IO) { dlna.discover(6000).get() }
                if (visible) { renderers = devices; message = if (devices.isEmpty()) text("Совместимый приёмник видео не найден. Включи его на телевизоре и проверь общую сеть.", "No compatible video receiver found. Enable it on the TV and check the shared network.") else text("Найдены приёмники видео. Выбери свой телевизор.", "Video receivers found. Select your TV.") }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (visible) message = text("Поиск приёмников не завершился. Попробуй снова.", "Receiver discovery failed. Try again.") }
            finally { discovering = false; releaseMulticast() }
        }
    }

    private fun releaseMulticast() { try { multicast?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}; multicast = null }

    private fun chooseMediaReceiver(device: DlnaController.Device) {
        disconnectControl(false); selectedDlna = device; title = device.name; connected = true; directMedia = true
        state = emptyMap(); message = text("Приёмник выбран. Отправь прямую ссылку на видео. Ссылки на страницы здесь не открываются.", "Receiver selected. Send a direct video link. Webpage links cannot be opened here.")
        if (sendPending) { sendPending = false; sendUrl() }
    }

    private fun dlnaAction(action: () -> DlnaController.Status) {
        if (busy) return
        val ticket = epoch.get(); busy = true
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { action() }
                if (!visible || epoch.get() != ticket) return@launch
                state = mapOf("status" to when (result.transportState) { "PLAYING" -> "playing"; "PAUSED_PLAYBACK" -> "paused"; else -> "idle" })
                message = if (result.isPlaying) text("Телевизор подтвердил воспроизведение. Экран телефона можно выключить.", "The TV confirmed playback. You can turn off the phone screen.")
                    else text("Ответ ТВ: ", "TV response: ") + result.transportState
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (visible && epoch.get() == ticket) message = text("ТВ не смог открыть видео или выполнить команду. Нужна прямая ссылка на поддерживаемый видеофайл, доступный самому телевизору.", "The TV could not open the video or perform the command. Use a direct supported video URL that the TV can access itself.") }
            finally { if (epoch.get() == ticket) { busy = false; drainPendingLink() } }
        }
    }

    private fun openHome() {
        startActivity(Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }

    @OptIn(ExperimentalMaterial3Api::class)
    @Composable private fun TvScreen() {
        var otherConnections by remember { mutableStateOf(false) }
        Scaffold(modifier = Modifier.semantics { testTagsAsResourceId = true },
            containerColor = MaterialTheme.colorScheme.background, contentColor = MaterialTheme.colorScheme.onBackground,
            topBar = { TopAppBar(title = { Text(text("Пульт", "Remote"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold) },
                navigationIcon = { IconButton(onClick = { finish() }, modifier = Modifier.testTag("tv_browser")) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, text("Назад", "Back"))
                } }, colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)) }) { insets ->
            Column(Modifier.fillMaxSize().padding(insets).imePadding()
                .verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp)
                .testTag("tv_port").semantics { testTagsAsResourceId = true }, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (connected || bluetoothState == "connected") Text(if (connected) title else bluetoothName,
                    modifier = Modifier.testTag("tv_intro_title"), style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold)
                if (message.isNotEmpty()) Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface,
                    contentColor = MaterialTheme.colorScheme.onSurface) {
                    Column(Modifier.fillMaxWidth().padding(16.dp)) {
                        val playback = stateLabel()
                        val hasSeparateMessage = !connected || message != playback
                        if (busy || discovering) LinearProgressIndicator(Modifier.fillMaxWidth().padding(bottom = 10.dp))
                        if (hasSeparateMessage) Text(message, modifier = Modifier.testTag("tv_status"), lineHeight = 21.sp)
                        if (connected) Text(playback, Modifier.padding(top = if (hasSeparateMessage) 8.dp else 0.dp).testTag("tv_playback_state"), fontWeight = FontWeight.Medium)
                    }
                }
                if (connected && selectedDlna == null || bluetoothState == "connected") RemoteControls()
                if (connected || mediaUrl.isNotBlank()) {
                    OutlinedTextField(mediaUrl, { mediaUrl = it.take(8192) }, Modifier.fillMaxWidth().testTag("tv_url"),
                        label = { Text(text("Ссылка для телевизора", "Link for the TV")) }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri), shape = RoundedCornerShape(18.dp))
                    if (selectedDlna == null && connected) Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(directMedia, { directMedia = it }, Modifier.testTag("tv_direct_media")); Text(text("Это прямая ссылка на видео", "This is a direct video link"), fontSize = 14.sp)
                    }
                    Button(onClick = ::sendUrl, enabled = !busy && mediaUrl.isNotBlank(), modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("tv_send_url")) {
                        Icon(Icons.Outlined.Tv, null); Spacer(Modifier.width(10.dp)); Text(text("Смотреть на ТВ", "Watch on TV"))
                    }
                }
                if (connected) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        FilledTonalButton({ mediaAction("play") }, Modifier.weight(1f).heightIn(min = 52.dp).testTag("tv_play"), enabled = !busy) {
                            Icon(Icons.Outlined.PlayArrow, text("Воспроизвести", "Play"))
                        }
                        FilledTonalButton({ mediaAction("pause") }, Modifier.weight(1f).heightIn(min = 52.dp).testTag("tv_pause"), enabled = !busy && selectedDlna?.supportsPause != false) {
                            Icon(Icons.Outlined.Pause, text("Пауза", "Pause"))
                        }
                        if (selectedDlna != null) FilledTonalButton({ selectedDlna?.let { dlnaAction { dlna.status(it).get() } } }, Modifier.weight(1f).heightIn(min = 52.dp), enabled = !busy) {
                            Icon(Icons.Outlined.Refresh, text("Проверить состояние", "Refresh status"))
                        }
                    }
                    TextButton(onClick = { disconnectControl(false); selectedDlna = null; message = text("Пульт отключён. Воспроизведение на телевизоре не останавливалось.", "Remote disconnected. TV playback was not stopped.") }, modifier = Modifier.testTag("tv_disconnect")) {
                        Text(text("Отключить пульт", "Disconnect remote"))
                    }
                    if (resumePair != null) TextButton(onClick = ::forget, enabled = !busy) { Text(text("Забыть этот телевизор", "Forget this TV")) }
                } else {
                    Text("Mouse TV", modifier = Modifier.testTag("tv_mouse_title"), fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium)
                    Text(text("На Android TV или Google TV открой Mouse TV → «Подключить телефон». Телефон и ТВ должны быть в одной сети.", "On Android TV or Google TV, open Mouse TV → Connect phone. The phone and TV must be on the same network."),
                        modifier = Modifier.testTag("tv_mouse_body"), lineHeight = 21.sp)
                    Button(onClick = ::scan, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("tv_scan")) {
                        Icon(Icons.Outlined.QrCodeScanner, null); Spacer(Modifier.width(10.dp)); Text(text("Сканировать QR на ТВ", "Scan TV QR"))
                    }
                    TextButton(onClick = { manual = !manual; pairingText = "" }, enabled = !busy, modifier = Modifier.testTag("tv_manual")) { Text(text("Вставить ссылку подключения", "Paste pairing link")) }
                    if (manual) {
                        var showPairingLink by remember { mutableStateOf(false) }
                        LaunchedEffect(showPairingLink) {
                            if (showPairingLink) { kotlinx.coroutines.delay(15000L); showPairingLink = false }
                        }
                        OutlinedTextField(pairingText, { pairingText = it.take(1024) }, Modifier.fillMaxWidth().testTag("tv_pairing_link"), singleLine = true,
                            label = { Text(text("Ссылка с экрана Mouse TV", "Link shown by Mouse TV")) }, visualTransformation = if (showPairingLink) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                IconButton(onClick = { showPairingLink = !showPairingLink }) {
                                    Icon(if (showPairingLink) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        if (showPairingLink) text("Скрыть ссылку", "Hide link") else text("Показать ссылку", "Show link"))
                                }
                            },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                        FilledTonalButton({ pair(pairingText) }, enabled = pairingText.isNotBlank() && !busy, modifier = Modifier.testTag("tv_pair")) { Text(text("Подключиться", "Connect")) }
                    }
                    saved.forEach { pair -> OutlinedButton({ connectSaved(pair) }, Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("tv_saved"), enabled = !busy) {
                        Icon(Icons.Outlined.Tv, null); Spacer(Modifier.width(10.dp)); Text(pair.name)
                    } }
                    found.filter { device -> saved.none { it.deviceId == device.id } }.forEach { device ->
                        Text(text("Найден: ", "Found: ") + device.name + text(". Для первого подключения отсканируй его QR.", ". Scan its QR to pair for the first time."), fontSize = 14.sp)
                    }
                    if (busy) TextButton(onClick = { disconnectControl(false); sendPending = false; message = text("Подключение отменено.", "Connection cancelled.") }) { Text(text("Отменить подключение", "Cancel connection")) }
                    HorizontalDivider(Modifier.padding(vertical = 4.dp), color = MaterialTheme.colorScheme.outlineVariant)
                }
                TextButton(onClick = { otherConnections = !otherConnections },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("tv_other_connections")) {
                    Text(text("Другие способы подключения", "Other connection methods"), Modifier.weight(1f))
                    Icon(if (otherConnections) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                }
                if (otherConnections) {
                    if (!connected) {
                        Text(text("Приёмник видео", "Video receiver"), modifier = Modifier.testTag("tv_other_title"),
                            fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleSmall)
                        Text(text("Для телевизоров с поддержкой прямых видеоссылок. Телефон и телевизор должны быть в одной сети.",
                            "For TVs that support direct video links. Your phone and TV must be on the same network."),
                            modifier = Modifier.testTag("tv_other_body"), style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        OutlinedButton(onClick = ::discoverMediaReceivers, enabled = !discovering && !busy,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("tv_find_dlna")) {
                            Icon(Icons.Outlined.WifiFind, null); Spacer(Modifier.width(10.dp)); Text(text("Найти приёмник видео", "Find a video receiver"))
                        }
                        renderers.forEach { device -> OutlinedButton({ chooseMediaReceiver(device) },
                            Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(device.name) } }
                    }
                    BluetoothPanel()
                }
                if (storageFailure) Text(text("Не удалось сохранить подключение в защищённом хранилище. Текущий сеанс работает; в следующий раз понадобится QR.", "Pairing could not be saved securely. This session still works; scan the QR again next time."), fontSize = 13.sp)
                Spacer(Modifier.height(8.dp))
            }
        }
    }

    @Composable private fun RemoteControls() {
        if (connected && selectedDlna == null && bluetoothState == "connected") Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = !controlViaBluetooth, onClick = { clearPointerLane(); stopAirMouse(); controlViaBluetooth = false; if (pointerSupported) pointer("show") }, label = { Text("Mouse TV") })
            FilterChip(selected = controlViaBluetooth, onClick = { clearPointerLane(); stopAirMouse(); controlViaBluetooth = true }, label = { Text("Bluetooth") })
        }
        Text(if (controlViaBluetooth) text("Пульт телевизора и его приложений", "TV and app remote") else text("Пульт Mouse TV", "Mouse TV remote"), fontWeight = FontWeight.SemiBold, fontSize = 19.sp)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = remoteMode == "touchpad", onClick = { remoteMode = "touchpad"; pointer("show") }, enabled = hasPointer(),
                label = { Text(text("Мышь", "Mouse")) }, leadingIcon = { Icon(Icons.Outlined.Mouse, null, Modifier.size(18.dp)) }, modifier = Modifier.testTag("tv_mode_touchpad"))
            FilterChip(selected = remoteMode == "buttons", onClick = { stopAirMouse(); remoteMode = "buttons" },
                label = { Text(text("Кнопки", "Buttons")) }, modifier = Modifier.testTag("tv_mode_buttons"))
            FilterChip(selected = airEnabled, onClick = ::toggleAirMouse, enabled = hasPointer() && airAvailable,
                label = { Text(text("Аэромышь", "Air mouse")) }, modifier = Modifier.testTag("tv_airmouse"))
        }
        if (remoteMode == "touchpad" && hasPointer()) {
            Touchpad()
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilledTonalButton({ pointer("click") }, Modifier.weight(1f).heightIn(min = 52.dp).testTag("tv_pointer_click")) {
                    Icon(Icons.Outlined.TouchApp, null, Modifier.size(20.dp)); Spacer(Modifier.width(6.dp)); Text(text("Нажать", "Click"))
                }
                FilledTonalButton({ pointer("scroll", dy = -3) }, Modifier.heightIn(min = 52.dp).testTag("tv_pointer_scroll_up")) { Icon(Icons.Outlined.KeyboardArrowUp, text("Прокрутить вверх", "Scroll up")) }
                FilledTonalButton({ pointer("scroll", dy = 3) }, Modifier.heightIn(min = 52.dp).testTag("tv_pointer_scroll_down")) { Icon(Icons.Outlined.KeyboardArrowDown, text("Прокрутить вниз", "Scroll down")) }
            }
            if (airEnabled) TextButton({ airMouse.recenter(); pointer("show") }, modifier = Modifier.testTag("tv_airmouse_reset")) {
                Text(text("Держи телефон удобно · Сбросить положение", "Hold the phone comfortably · Recenter"))
            }
            else if (!airAvailable) Text(text("На этом телефоне нет доступного гироскопа. Сенсорная панель работает без него.", "No gyroscope is available on this phone. The touchpad works without it."), fontSize = 13.sp, modifier = Modifier.testTag("tv_airmouse_unavailable"))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TextButton({ remoteKey("back") }, modifier = Modifier.testTag("tv_pointer_back")) { Text(text("Назад на ТВ", "TV back")) }
                TextButton({ remoteKey("home") }, modifier = Modifier.testTag("tv_pointer_home")) { Text(if (controlViaBluetooth) text("Домой", "Home") else "Mouse TV") }
            }
        } else RemotePad()
        if (!controlViaBluetooth && connected && !pointerSupported) Text(text("Для курсора обнови Mouse TV. Кнопки пульта уже доступны.", "Update Mouse TV to use the pointer. Remote buttons are available."), fontSize = 13.sp)
        if (controlViaBluetooth) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton({ bluetooth.media("volumeDown") }, Modifier.weight(1f)) { Text("−") }
            OutlinedButton({ bluetooth.media("mute") }, Modifier.weight(1f)) { Icon(Icons.Outlined.VolumeOff, text("Выключить звук", "Mute")) }
            OutlinedButton({ bluetooth.media("volumeUp") }, Modifier.weight(1f)) { Text("+") }
        }
    }

    @Composable private fun Touchpad() {
        Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .7f),
            contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().height(190.dp).testTag("tv_touchpad").pointerInput(controlViaBluetooth, connected) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    var travel = 0f; var twoFingers = false; var remainderX = 0f; var remainderY = 0f; var scroll = 0f
                    var releasedAt = down.uptimeMillis
                    do {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed && it.previousPressed }
                        releasedAt = event.changes.maxOfOrNull { it.uptimeMillis } ?: releasedAt
                        event.changes.forEach { change -> travel += change.positionChange().getDistance() }
                        if (pressed.size >= 2) {
                            twoFingers = true
                            scroll -= pressed.map { it.positionChange().y }.average().toFloat() / 22f
                            val amount = scroll.toInt().coerceIn(-20,20)
                            if (amount != 0) { pointer("scroll", dy = amount); scroll -= amount }
                        } else if (pressed.size == 1 && !twoFingers && size.width > 0 && size.height > 0) {
                            val delta = pressed.first().positionChange()
                            remainderX += delta.x / size.width * 1000f
                            remainderY += delta.y / size.height * 700f
                            val dx = remainderX.roundToInt(); val dy = remainderY.roundToInt()
                            if (dx != 0 || dy != 0) { pointer("move", dx, dy); remainderX -= dx; remainderY -= dy }
                        }
                        event.changes.forEach { it.consume() }
                    } while (event.changes.any { it.pressed })
                    if (!twoFingers && travel < viewConfiguration.touchSlop && releasedAt - down.uptimeMillis < 500) pointer("click")
                }
            }) {
            Column(Modifier.fillMaxSize().padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Icon(if (airEnabled) Icons.Outlined.ScreenRotation else Icons.Outlined.Mouse, null, Modifier.size(34.dp))
                Spacer(Modifier.height(12.dp))
                Text(if (airEnabled) text("Поворачивай телефон — курсор движется", "Turn the phone to move the pointer") else text("Веди пальцем — двигай курсор", "Slide a finger to move the pointer"), fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(6.dp))
                Text(text("Касание — нажать · Два пальца — прокрутить", "Tap to click · Two fingers to scroll"), fontSize = 13.sp)
            }
        }
    }

    @Composable private fun BluetoothPanel() {
        HorizontalDivider()
        TextButton({ bluetoothExpanded = !bluetoothExpanded }, modifier = Modifier.testTag("tv_bluetooth")) {
            Icon(Icons.Outlined.Bluetooth, null); Spacer(Modifier.width(8.dp)); Text(text("Пульт для всего телевизора", "Remote for the whole TV"))
        }
        if (!bluetoothExpanded) return
        Text(bluetoothLabel(), lineHeight = 21.sp, modifier = Modifier.testTag("tv_bluetooth_status"))
        if (bluetoothState == "connected") {
            if (!connected) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FilledTonalButton({ bluetooth.media("play") }) { Icon(Icons.Outlined.PlayArrow, text("Воспроизвести", "Play")) }
                FilledTonalButton({ bluetooth.media("pause") }) { Icon(Icons.Outlined.Pause, text("Пауза", "Pause")) }
            }
            TextButton({ stopAirMouse(); bluetoothRequested = false; bluetooth.close(); bluetoothState = "idle"; controlViaBluetooth = false }) { Text(text("Отключить Bluetooth-пульт", "Disconnect Bluetooth remote")) }
        } else {
            OutlinedButton(onClick = ::startBluetooth, enabled = bluetoothState !in listOf("starting", "connecting"), modifier = Modifier.fillMaxWidth().testTag("tv_bluetooth_start")) {
                Text(text("Подключить по Bluetooth", "Connect by Bluetooth"))
            }
            if (bluetoothState == "disabled") TextButton({ bluetoothEnable.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) }) { Text(text("Включить Bluetooth", "Enable Bluetooth")) }
            if (bluetoothState in listOf("ready", "failed")) {
                bluetoothDevices.forEach { device -> OutlinedButton({ bluetooth.connect(device) }, Modifier.fillMaxWidth()) { Text(device.name) } }
                TextButton({
                    try { bluetoothPairing.launch(Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION,120)) }
                    catch (_: Exception) { bluetoothState = "unavailable" }
                }, modifier = Modifier.testTag("tv_bluetooth_pair")) { Text(text("Добавить телевизор", "Add a TV")) }
                Text(text("На ТВ открой Bluetooth → Добавить устройство и выбери этот телефон. Подтверди сопряжение на обоих экранах.", "On the TV, open Bluetooth → Add device and choose this phone. Confirm pairing on both screens."), fontSize = 13.sp)
            }
        }
    }

    @Composable private fun RemotePad() {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            RemoteKey("up", Icons.Outlined.KeyboardArrowUp, text("Вверх", "Up"))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RemoteKey("left", Icons.Outlined.KeyboardArrowLeft, text("Влево", "Left"))
                FilledTonalButton({ remoteKey("ok") }, Modifier.size(76.dp).testTag("tv_key_ok"), enabled = !busy, contentPadding = PaddingValues(0.dp), shape = RoundedCornerShape(24.dp)) { Text("OK", fontWeight = FontWeight.Bold) }
                RemoteKey("right", Icons.Outlined.KeyboardArrowRight, text("Вправо", "Right"))
            }
            RemoteKey("down", Icons.Outlined.KeyboardArrowDown, text("Вниз", "Down"))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                RemoteKey("back", Icons.AutoMirrored.Outlined.ArrowBack, text("Назад на ТВ", "Back on TV"))
                RemoteKey("home", Icons.Outlined.Home, if (controlViaBluetooth) text("Главный экран ТВ", "TV home screen") else text("Дом Mouse TV", "Mouse TV Home"))
            }
        }
    }

    @Composable private fun RemoteKey(key: String, icon: ImageVector, label: String) {
        FilledTonalButton({ remoteKey(key) }, Modifier.size(64.dp).testTag("tv_key_$key"), enabled = !busy,
            contentPadding = PaddingValues(0.dp), shape = RoundedCornerShape(22.dp)) { Icon(icon, label, Modifier.size(30.dp)) }
    }
}
