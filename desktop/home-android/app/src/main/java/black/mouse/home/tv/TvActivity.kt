package black.mouse.home.tv

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.wifi.WifiManager
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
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
import java.util.concurrent.atomic.AtomicLong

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
        mediaUrl = intent.getStringExtra("url").orEmpty().take(8192)
        sendPending = intent.getBooleanExtra("sendOnConnect", false) && mediaUrl.isNotBlank()
        intent.removeExtra("sendOnConnect")
        enableEdgeToEdge()
        setContent { MaterialTheme(colorScheme = if (dark) darkColorScheme(primary = Color(0xFFBFB2EA)) else lightColorScheme(primary = Color(0xFF665483))) { TvScreen() } }
        lifecycleScope.launch {
            saved = try { withContext(Dispatchers.IO) { store.read() } } catch (_: Exception) { storageFailure = true; emptyList() }
            initialized = true
            if (visible) { startDiscovery(); if (sendPending) saved.firstOrNull()?.let(::connectSaved) }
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
        if (initialized) {
            startDiscovery()
            val remembered = resumePair
            if (remembered != null) { resumePair = null; connectSaved(remembered) }
            else selectedDlna?.let { receiver ->
                connected = true; state = emptyMap()
                message = text("Проверяем состояние телевизора…", "Checking TV status…")
                dlnaAction { dlna.status(receiver).get() }
            }
        }
    }

    override fun onStop() {
        visible = false
        disconnectControl(remember = true)
        discovery?.close(); discovery = null
        releaseMulticast()
        super.onStop()
    }

    override fun onDestroy() { dlna.close(); super.onDestroy() }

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
        selectedDlna = null; directMedia = false; resumePair = null
        busy = true; title = previous?.name ?: "Mouse TV"
        message = text("Подключаемся к телевизору…", "Connecting to the TV…")
        val ticket = epoch.get()
        lifecycleScope.launch {
            try {
                val connection = withContext(Dispatchers.IO) {
                    TvClient.connect(endpoint, "Mouse Android", object : TvClient.Listener {
                        override fun onConnecting(pending: TvClient) {
                            if (epoch.get() == ticket && visible) client = pending else pending.close()
                        }
                        override fun onEvent(event: Map<String, Any>) { runOnUiThread {
                            if (epoch.get() != ticket || !visible) return@runOnUiThread
                            when (event["type"]) {
                                "pairing" -> message = text("Подтверди подключение на телевизоре.", "Approve this connection on the TV.")
                                "state", "ready" -> updateState(event["state"])
                                "disconnected", "error" -> { connected = false; busy = false; message = text("Связь с пультом прервалась. Просмотр на ТВ продолжает работать самостоятельно.", "Remote connection lost. Playback on the TV runs independently.") }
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
                client = connection; title = name; connected = true; busy = false; updateState(connection.state())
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
        client?.close(); client = null
        connected = false; busy = false; pollInFlight = false
        if (!remember) resumePair = null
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

    @OptIn(ExperimentalMaterial3Api::class)
    @Composable private fun TvScreen() {
        val dark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val background = if (dark) listOf(Color(0xFF25272B), Color(0xFF292534)) else listOf(Color(0xFFF8ECEE), Color(0xFFD2DFEC))
        Scaffold(containerColor = Color.Transparent, topBar = { TopAppBar(title = { Text("Mouse Port · TV") }, navigationIcon = {
            IconButton(onClick = { finish() }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, text("Назад", "Back")) }
        }, colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent)) }) { insets ->
            Column(Modifier.fillMaxSize().background(Brush.verticalGradient(background)).padding(insets).imePadding()
                .verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 14.dp).testTag("tv_port").semantics { testTagsAsResourceId = true }, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(if (connected) title else text("Телевизор — в один клик", "Your TV, one tap away"), fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
                Text(text("Найди фильм в Mouse и открой его на ТВ. Телевизор воспроизводит сам — телефон остаётся пультом.", "Find a film in Mouse and open it on TV. The TV handles playback; your phone is the remote."), lineHeight = 22.sp)
                if (message.isNotEmpty()) Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface.copy(alpha = .65f)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp)) {
                        if (busy || discovering) LinearProgressIndicator(Modifier.fillMaxWidth().padding(bottom = 10.dp))
                        Text(message, modifier = Modifier.testTag("tv_status"), lineHeight = 21.sp)
                        if (connected) Text(stateLabel(), Modifier.padding(top = 8.dp).testTag("tv_playback_state"), fontWeight = FontWeight.Medium)
                    }
                }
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
                    if (selectedDlna == null) RemotePad()
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        FilledTonalButton({ selectedDlna?.let { dlnaAction { dlna.play(it).get() } } ?: send("media", mapOf("operation" to "play")) }, Modifier.weight(1f).heightIn(min = 52.dp).testTag("tv_play"), enabled = !busy) {
                            Icon(Icons.Outlined.PlayArrow, text("Воспроизвести", "Play"))
                        }
                        FilledTonalButton({ selectedDlna?.let { dlnaAction { dlna.pause(it).get() } } ?: send("media", mapOf("operation" to "pause")) }, Modifier.weight(1f).heightIn(min = 52.dp).testTag("tv_pause"), enabled = !busy && selectedDlna?.supportsPause != false) {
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
                    Text("Mouse TV", fontWeight = FontWeight.SemiBold, fontSize = 20.sp)
                    Text(text("На Android TV или Google TV открой Mouse TV → «Подключить телефон». Телефон и ТВ должны быть в одной сети.", "On Android TV or Google TV, open Mouse TV → Connect phone. The phone and TV must be on the same network."), lineHeight = 21.sp)
                    Button(onClick = ::scan, enabled = !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("tv_scan")) {
                        Icon(Icons.Outlined.QrCodeScanner, null); Spacer(Modifier.width(10.dp)); Text(text("Сканировать QR на ТВ", "Scan TV QR"))
                    }
                    TextButton(onClick = { manual = !manual; pairingText = "" }, enabled = !busy, modifier = Modifier.testTag("tv_manual")) { Text(text("Вставить ссылку подключения", "Paste pairing link")) }
                    if (manual) {
                        OutlinedTextField(pairingText, { pairingText = it.take(1024) }, Modifier.fillMaxWidth().testTag("tv_pairing_link"), singleLine = true,
                            label = { Text(text("Ссылка с экрана Mouse TV", "Link shown by Mouse TV")) }, visualTransformation = PasswordVisualTransformation(),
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
                    HorizontalDivider()
                    Text(text("Другой телевизор", "Another TV"), fontWeight = FontWeight.SemiBold, fontSize = 20.sp)
                    Text(text("Найти встроенный приёмник видео в этой сети. Он принимает прямые видеоссылки; открытие сайтов и пульт Mouse TV доступны через приложение Mouse TV.", "Find a built-in video receiver on this network. It accepts direct video links. Website opening and the Mouse TV remote use the Mouse TV app."), lineHeight = 21.sp)
                    OutlinedButton(onClick = ::discoverMediaReceivers, enabled = !discovering && !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("tv_find_dlna")) {
                        Icon(Icons.Outlined.WifiFind, null); Spacer(Modifier.width(10.dp)); Text(text("Найти приёмник видео", "Find a video receiver"))
                    }
                    renderers.forEach { device -> OutlinedButton({ chooseMediaReceiver(device) }, Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text(device.name) } }
                }
                if (storageFailure) Text(text("Не удалось сохранить подключение в защищённом хранилище. Текущий сеанс работает; в следующий раз понадобится QR.", "Pairing could not be saved securely. This session still works; scan the QR again next time."), fontSize = 13.sp)
                Spacer(Modifier.height(8.dp))
            }
        }
    }

    @Composable private fun RemotePad() {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            RemoteKey("up", Icons.Outlined.KeyboardArrowUp, text("Вверх", "Up"))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RemoteKey("left", Icons.Outlined.KeyboardArrowLeft, text("Влево", "Left"))
                FilledTonalButton({ send("key", mapOf("key" to "ok")) }, Modifier.size(76.dp).testTag("tv_key_ok"), enabled = !busy, contentPadding = PaddingValues(0.dp), shape = RoundedCornerShape(24.dp)) { Text("OK", fontWeight = FontWeight.Bold) }
                RemoteKey("right", Icons.Outlined.KeyboardArrowRight, text("Вправо", "Right"))
            }
            RemoteKey("down", Icons.Outlined.KeyboardArrowDown, text("Вниз", "Down"))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                RemoteKey("back", Icons.AutoMirrored.Outlined.ArrowBack, text("Назад на ТВ", "Back on TV"))
                RemoteKey("home", Icons.Outlined.Home, text("Главная Mouse TV", "Mouse TV home"))
            }
        }
    }

    @Composable private fun RemoteKey(key: String, icon: ImageVector, label: String) {
        FilledTonalButton({ send("key", mapOf("key" to key)) }, Modifier.size(64.dp).testTag("tv_key_$key"), enabled = !busy,
            contentPadding = PaddingValues(0.dp), shape = RoundedCornerShape(22.dp)) { Icon(icon, label, Modifier.size(30.dp)) }
    }
}
