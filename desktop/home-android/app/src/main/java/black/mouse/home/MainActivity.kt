package black.mouse.home

import android.app.AlertDialog
import android.app.role.RoleManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import black.mouse.home.media.MediaSourceRoute
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.WindowManager
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import android.widget.EditText
import android.widget.Toast
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import black.mouse.home.engine.HomeController
import black.mouse.home.engine.HomePermissions
import black.mouse.home.engine.HomePrompts
import black.mouse.home.engine.HomeUploadStore
import black.mouse.home.engine.canPresentPagePrompt
import black.mouse.home.flash.FlashActivity
import black.mouse.home.flash.FlashDownloads
import black.mouse.home.flash.FlashService
import black.mouse.home.flash.HomeConnectionInbox
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import black.mouse.home.model.InstalledWebApp
import black.mouse.home.ui.HomeScreen
import black.mouse.home.update.HomeUpdater
import black.mouse.home.sync.HomeConfigSync
import black.mouse.home.sync.HomeWorkspaceAdapter
import black.mouse.home.vault.LocalPasswordVault
import black.mouse.home.vault.VaultLoginDelegate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.mozilla.geckoview.Autocomplete
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.WebResponse
import java.util.UUID
import kotlin.coroutines.resume

data class HomeDownload(val name: String, val written: Long = 0, val complete: Boolean = false, val error: String? = null, val uri: Uri? = null,
    val profileKey: String = "", val privateMode: Boolean = false, val privateSessionId: String? = null,
    val source: String = "browser", val flashTransferId: String? = null, val flashFileId: String? = null,
    val id: String = UUID.randomUUID().toString())

class MainActivity : FragmentActivity() {
    lateinit var home: HomeState
        private set
    lateinit var controller: HomeController
        private set
    lateinit var account: HomeAccountRepository
        private set
    var vault by mutableStateOf<LocalPasswordVault?>(null)
        private set
    var accountReady by mutableStateOf(false)
        private set
    var startupLocked by mutableStateOf(false)
        private set
    var restorationError by mutableStateOf<String?>(null)
        private set
    var syncEngine by mutableStateOf<HomeConfigSync?>(null)
        private set
    var downloads by mutableStateOf<List<HomeDownload>>(emptyList())
        private set
    var flashDownloads by mutableStateOf<List<HomeDownload>>(emptyList())
        private set
    private var flashDownloadsJob: Job? = null
    private var flashDownloadsLoadingProfile: String? = null
    private var flashDownloadsRefreshPending = false
    private var flashDownloadsEpoch = 0L
    private val flashDownloadsChanged = Runnable { runOnUiThread { if (!isDestroyed) refreshFlashDownloads() } }
    var notice by mutableStateOf<String?>(null)
    var openUpdatesRequested by mutableStateOf(false)
        private set
    private var connectionInbox: HomeConnectionInbox? = null
    private lateinit var loginDelegate: VaultLoginDelegate
    private data class PendingUpload(val session: GeckoSession, val prompt: GeckoSession.PromptDelegate.FilePrompt,
        val output: GeckoResult<GeckoSession.PromptDelegate.PromptResponse>, val origin: String?, val epoch: Long,
        val profileKey: String, val privateMode: Boolean, val privateSessionId: String?)
    private var pendingFile: PendingUpload? = null
    private var preparingUpload: PendingUpload? = null
    private var uploadPreparation: HomeUploadStore.Preparation? = null
    private var uploadJob: Job? = null
    private var pendingAndroid: Pair<() -> Boolean, GeckoSession.PermissionDelegate.Callback>? = null
    private var pendingDownload: WebResponse? = null
    private var pendingDownloadName = ""
    private var pendingDownloadProfile = ""
    private var pendingDownloadPrivate = false
    private var pendingDownloadSession: String? = null
    private val jobs = mutableMapOf<String, Job>()
    private val downloadResponses = mutableMapOf<String, WebResponse>()
    private val androidPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        pendingAndroid?.let { (valid, callback) -> if (valid() && grants.isNotEmpty() && grants.values.all { it }) callback.grant() else callback.reject() }
        pendingAndroid = null
    }
    private val chooseFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val pending = pendingFile; pendingFile = null
        if (pending != null) {
            val prompt = pending.prompt; val output = pending.output
            if (!prompt.isComplete) {
                val uris = mutableListOf<Uri>()
                if (result.resultCode == RESULT_OK) {
                    result.data?.clipData?.let { clip -> for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri) }
                    result.data?.data?.let { if (it !in uris) uris.add(it) }
                }
                if (uris.isNotEmpty() && validUpload(pending)) prepareUpload(pending, uris)
                else output.complete(prompt.dismiss())
            }
        }
    }
    private val createDownload = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val response = pendingDownload; pendingDownload = null
        val uri = result.data?.data
        if (response != null) {
            if (result.resultCode != RESULT_OK || uri == null || uri.scheme != "content" || !accountReady || startupLocked || pendingDownloadProfile != home.profileKey || pendingDownloadPrivate != home.privateMode ||
                (pendingDownloadPrivate && pendingDownloadSession != controller.privateSessionId)) {
                response.body?.close()
            } else writeDownload(response, uri, pendingDownloadName, pendingDownloadProfile, pendingDownloadPrivate, pendingDownloadSession)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val selectedTheme = getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE).getString("theme", "system") ?: "system"
        setTheme(if (isDarkTheme(selectedTheme)) R.style.HomeThemeDark else R.style.HomeTheme)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        home = HomeState(this)
        applyAppearance()
        FlashDownloads.addChangeListener(flashDownloadsChanged)
        HomeUpdater.state(this)
        account = HomeAccountRepository(this)
        controller = HomeController(this, home)
        controller.media.onNotice = {
            notify(home.text("Не удалось включить фоновое воспроизведение. Проверь настройки батареи Mouse.",
                "Background playback could not start. Check Mouse's battery settings."))
        }
        controller.onPrivacyChanged = ::privacyChanged
        controller.onDocumentChanged = {
            cancelStaleUpload()
        }
        controller.onNotice = ::notify
        vault = LocalPasswordVault(this, home.profileKey)
        loginDelegate = VaultLoginDelegate(this, lifecycleScope, { requireNotNull(vault) }, { controller.activeSession },
            { home.current?.url.orEmpty() }, { home.privateMode }, { unlockPasswords() }, { notify(it) }, { controller.documentEpoch },
            { canPresentPagePrompt(this, controller, it) })
        controller.runtime.autocompleteStorageDelegate = loginDelegate.storageDelegate
        val credentialPrompts = object : GeckoSession.PromptDelegate {
            override fun onLoginSave(s: GeckoSession, p: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSaveOption>) = loginDelegate.onLoginSave(s, p)
            override fun onLoginSelect(s: GeckoSession, p: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSelectOption>) = loginDelegate.onLoginSelect(s, p)
        }
        controller.promptDelegate = HomePrompts(this, home, controller, ::selectUpload) { credentialPrompts }
        controller.permissionDelegate = HomePermissions(this, home, controller) { permissions, valid, callback ->
            if (pendingAndroid != null) callback.reject()
            else if (permissions.all { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED }) callback.grant()
            else { pendingAndroid = valid to callback; androidPermission.launch(permissions) }
        }
        controller.onDownload = ::requestDownload
        controller.onExternalLink = ::externalLink
        controller.onContextMenu = { _, element -> showContextMenu(element) }
        setContent { HomeScreen(this) }
        connectionInbox = HomeConnectionInbox(this).also { it.start() }
        lifecycleScope.launch { restoreHome() }
    }
    /** An expired historical certificate identifies recovery data; it never opens cookies/windows. */
    suspend fun restoreHome(retry: Boolean = false) {
        connectionInbox?.invalidate()
        accountReady = false; startupLocked = true; restorationError = null
        cancelStaleUpload()
        vault?.lock(); syncEngine?.pause(); syncEngine = null
        try {
            val restored = if (retry) account.refresh() else account.initialize()
            val authenticated = restored.phase == "authenticated" && restored.accountId != null &&
                account.certificate()?.optJSONObject("claims")?.optLong("accountId") == restored.accountId
            val target = when {
                authenticated -> "account-${restored.accountId}"
                restored.phase == "guest" && home.profileKey.startsWith("guest-") -> home.profileKey
                else -> null
            }
            if (target == null) {
                restorationError = restored.error.ifBlank { home.text("Подтверди вход в Mouse ID. Данные твоего Дома сохранены на устройстве.", "Confirm your Mouse ID sign-in. Your Home data is preserved on this device.") }
                accountReady = true
                return
            }
            if (target != home.profileKey) controller.switchProfile(target)
            vault = LocalPasswordVault(this, target)
            initializeVaultSafely()
            if (authenticated) {
                check(account.certificate()?.optJSONObject("claims")?.optLong("accountId") == restored.accountId) { "Подтверди вход в Mouse ID" }
                syncEngine = HomeConfigSync(this, account, target)
            }
            finishRestoration()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            vault?.lock(); syncEngine = null
            restorationError = HomeAccountRepository.userMessage(error)
            accountReady = true
        }
    }
    private suspend fun initializeVaultSafely() {
        try { vault?.initialize() }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { notify(home.text("Не удалось открыть сохранённые пароли. Данные оставлены на устройстве.", "Saved passwords could not be opened. Their data is preserved on this device.")) }
    }
    private fun finishRestoration() {
        startupLocked = false; restorationError = null; accountReady = true
        refreshFlashDownloads()
        if (home.welcomeComplete) { controller.start(); handleIntent(intent) }
    }
    fun completeWelcome() {
        try {
            home.completeWelcome()
            if (accountReady && !startupLocked) { controller.start(); handleIntent(intent) }
        } catch (_: Exception) { notify(home.text("Не удалось сохранить выбор. Проверь свободное место.", "Could not save your choice. Check available storage.")) }
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); if (home.welcomeComplete && accountReady && !startupLocked) handleIntent(intent) }
    private fun handleIntent(intent: Intent?) {
        if (intent?.action == MediaSourceRoute.ACTION_OPEN) {
            MediaSourceRoute.sourceId(intent, controller.media.ownerId)?.let(controller::openMediaSource)
            // Consume even an expired token; it is never a navigation URL or autoplay request.
            setIntent(Intent(Intent.ACTION_MAIN))
            return
        }
        if (intent?.getBooleanExtra("openUpdates", false) == true) {
            openUpdatesRequested = true
            intent.removeExtra("openUpdates")
        }
        val input = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.dataString?.takeIf { HomeUrls.origin(it) != null }
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)?.take(8192)
            else -> null
        }
        if (input != null) { controller.open(input, newWindow = true, isPrivate = false); setIntent(Intent(Intent.ACTION_MAIN)) }
    }
    fun consumeUpdatePanelRequest() { openUpdatesRequested = false }
    override fun onConfigurationChanged(configuration: android.content.res.Configuration) {
        super.onConfigurationChanged(configuration)
        if (::home.isInitialized) applyAppearance()
        if (::controller.isInitialized) controller.applyTheme()
    }
    override fun onStop() {
        if (::controller.isInitialized) controller.media.onForegroundChanged(false)
        super.onStop()
        vault?.lock()
        syncEngine?.pause()
        home.persist()
    }
    override fun onPause() {
        connectionInbox?.pause()
        super.onPause()
    }
    override fun onResume() {
        super.onResume()
        if (::controller.isInitialized) controller.media.onForegroundChanged(true)
        if (::home.isInitialized) HomeUpdater.refresh(this)
        if (::home.isInitialized && !home.privateMode) syncEngine?.resume()
        if (::home.isInitialized) refreshFlashDownloads()
    }
    override fun onDestroy() {
        connectionInbox?.close(); connectionInbox = null
        FlashDownloads.removeChangeListener(flashDownloadsChanged)
        flashDownloadsJob?.cancel()
        // A blocking HTTPS response from this Activity must not revive a signed-out replacement.
        if (::account.isInitialized) account.setPrivateMode(true)
        pendingDownload?.body?.close(); pendingDownload = null
        uploadPreparation?.cancel(); uploadJob?.cancel()
        pendingFile?.let { if (!it.prompt.isComplete) it.output.complete(it.prompt.dismiss()) }
        pendingAndroid?.second?.reject(); pendingAndroid = null
        downloadResponses.values.toList().forEach { runCatching { it.body?.close() } }; downloadResponses.clear()
        jobs.values.toList().forEach { it.cancel() }
        vault?.lock()
        if (::controller.isInitialized) controller.dispose()
        super.onDestroy()
    }
    fun privacyChanged() {
        connectionInbox?.invalidate()
        cancelStaleUpload()
        forgetEndedPrivateDownloads()
        account.setPrivateMode(home.privateMode)
        if (home.privateMode) { FlashService.stopForPrivacy(this); vault?.lock(); syncEngine?.pause(); window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }
        else { syncEngine?.resume(); window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
        refreshFlashDownloads()
    }
    private fun forgetEndedPrivateDownloads() {
        val expired = downloads.filter { it.privateMode &&
            (it.privateSessionId != controller.privateSessionId || it.profileKey != home.profileKey) }
        if (expired.isNotEmpty()) {
            val ids = expired.map { it.id }.toSet()
            downloads = downloads.filterNot { it.id in ids }
            ids.forEach { id ->
                runCatching { downloadResponses.remove(id)?.body?.close() }
                jobs.remove(id)?.cancel()
            }
            notice = null
        }
        if (pendingDownloadPrivate && (pendingDownloadSession != controller.privateSessionId ||
                pendingDownloadProfile != home.profileKey)) {
            pendingDownload?.body?.close(); pendingDownload = null
            pendingDownloadName = ""; pendingDownloadProfile = ""; pendingDownloadSession = null
            pendingDownloadPrivate = false
        }
    }
    fun refreshFlashDownloads() {
        if (!accountReady || startupLocked || home.privateMode) {
            flashDownloadsEpoch++; flashDownloadsJob?.cancel(); flashDownloadsJob = null
            flashDownloadsLoadingProfile = null; flashDownloadsRefreshPending = false; flashDownloads = emptyList(); return
        }
        val profile = home.profileKey
        if (flashDownloadsJob?.isActive == true && flashDownloadsLoadingProfile == profile) { flashDownloadsRefreshPending = true; return }
        flashDownloadsJob?.cancel()
        val epoch = ++flashDownloadsEpoch
        flashDownloadsLoadingProfile = profile; flashDownloadsRefreshPending = false
        // Browser downloads keep their existing session-owned list and stable IDs.
        flashDownloads = flashDownloads.filter { it.profileKey == profile }
        flashDownloadsJob = lifecycleScope.launch {
            try {
                val saved = withContext(Dispatchers.IO) { FlashDownloads(this@MainActivity, profile).refresh() }
                if (accountReady && !startupLocked && !home.privateMode && home.profileKey == profile) {
                    flashDownloads = saved.map { HomeDownload(it.name, written = it.size, complete = true, uri = it.uri,
                        profileKey = profile, source = "Flash", flashTransferId = it.transferId, flashFileId = it.fileId) }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { /* Retain the last readable history; files and receipts are not removed. */ }
            finally {
                if (flashDownloadsEpoch == epoch) {
                    flashDownloadsJob = null; flashDownloadsLoadingProfile = null
                    if (flashDownloadsRefreshPending) { flashDownloadsRefreshPending = false; refreshFlashDownloads() }
                }
            }
        }
    }
    fun openFlashDownload(item: HomeDownload, folder: Boolean) {
        if (item.source != "Flash" || item.flashTransferId == null || item.flashFileId == null ||
            !accountReady || startupLocked || home.privateMode || home.profileKey != item.profileKey) return
        lifecycleScope.launch {
            try {
                val intent = withContext(Dispatchers.IO) {
                    val history = FlashDownloads(this@MainActivity, item.profileKey)
                    if (folder) history.folderIntent(item.flashTransferId, item.flashFileId)
                    else history.fileIntent(item.flashTransferId, item.flashFileId)
                }
                if (!accountReady || startupLocked || home.privateMode || home.profileKey != item.profileKey || isFinishing || isDestroyed) return@launch
                if (folder) FlashDownloads.openFolder(this@MainActivity, intent) else startActivity(intent)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { notify(home.text("Файл или папка недоступны. Проверь доступ через приложение «Файлы».", "The file or folder is unavailable. Check access in your Files app.")) }
        }
    }
    fun notify(message: String) { notice = message; Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
    private fun isDarkTheme(selected: String) = selected == "dark" || (selected == "system" && resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES)
    fun applyAppearance() {
        val dark = isDarkTheme(home.theme)
        setTheme(if (dark) R.style.HomeThemeDark else R.style.HomeTheme)
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        applyBarIcons()
    }
    // Preserve independent icon contrast across configuration changes. The
    // Compose page owns this override and releases it when returning Home.
    internal var pageBarIcons: Pair<Boolean, Boolean>? = null
        set(value) {
            if (field == value) return
            field = value
            applyBarIcons()
        }
    private fun applyBarIcons() {
        val useDarkIcons = !isDarkTheme(home.theme)
        androidx.core.view.WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = pageBarIcons?.first ?: useDarkIcons
            isAppearanceLightNavigationBars = pageBarIcons?.second ?: useDarkIcons
        }
    }
    suspend fun authenticate(id: Long?, name: String?, password: CharArray) {
        connectionInbox?.invalidate()
        try {
            val result = if (id != null) account.signIn(id, password) else account.register(name.orEmpty(), password)
            val target = "account-${result.accountId}"
            FlashService.stopForPrivacy(this)
            vault?.lock()
            syncEngine?.pause()
            controller.switchProfile(target)
            val next = LocalPasswordVault(this, target); vault = next
            syncEngine = HomeConfigSync(this, account, target)
            initializeVaultSafely()
            try { next.initializeFromVerifiedAccountPassword(password) }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { notify(home.text("Вход выполнен. Для старых сохранённых паролей потребуется прежний пароль Mouse ID.", "Signed in. Existing saved passwords still require your previous Mouse ID password.")) }
            finishRestoration()
        } finally { password.fill('\u0000') }
    }
    suspend fun signOut() {
        connectionInbox?.invalidate()
        FlashService.stopForPrivacy(this)
        syncEngine?.pause(); syncEngine = null; vault?.lock()
        account.logout()
        controller.switchProfile(home.newGuest())
        vault = LocalPasswordVault(this, home.profileKey)
        initializeVaultSafely()
        finishRestoration()
        privacyChanged()
    }
    suspend fun synchronize(apply: Boolean = false, announce: Boolean = true) {
        val sync = syncEngine ?: return
        if (!accountReady || startupLocked || home.privateMode) return
        try {
            val result = sync.sync(HomeWorkspaceAdapter(home).export(), apply)
            if (sync !== syncEngine || home.privateMode) return
            if (apply) {
                HomeWorkspaceAdapter(home).apply(result.merged)
                controller.switchProfile(home.profileKey)
                controller.applyTheme()
            }
            if (announce) notify(if (result.pendingRemote) home.text("Есть изменения с других устройств. Примени их в настройках синхронизации.", "Changes from another device are ready. Apply them in Sync settings.")
                else home.text("Дом синхронизирован", "Home is synced"))
        } catch (_: Exception) {
            if (announce) notify(home.text("Синхронизация сейчас недоступна. Данные на устройстве сохранены.", "Sync is unavailable. Your local data is preserved."))
        }
    }
    suspend fun unlockPasswords(): Boolean {
        if (!accountReady || startupLocked || home.privateMode) return false
        val current = vault ?: return false
        try {
            current.initialize()
            if (current.state.value.unlocked) return true
            if (!current.state.value.configured && home.profileKey.startsWith("guest-")) {
                if (!current.biometricAvailable()) { notify(home.text("Для сохранения паролей войди в Mouse ID или настрой отпечаток на устройстве.", "Sign in to Mouse ID or set up device biometrics to save passwords.")); return false }
                current.initializeGuestWithBiometrics(this); return current === vault && !home.privateMode && current.state.value.unlocked
            }
            if (current.state.value.biometricEnabled) {
                try { current.unlockWithBiometrics(this); return current === vault && !home.privateMode && current.state.value.unlocked }
                catch (_: Exception) { if (!current.state.value.passwordBased) return false }
            }
            val password = askPassword(home.text("Пароль Mouse ID", "Mouse ID password")) ?: return false
            try {
                if (!current.state.value.configured) {
                    val accountId = account.state.value.accountId ?: return false
                    account.signIn(accountId, password)
                    current.initializeFromVerifiedAccountPassword(password)
                } else current.unlock(password)
            } finally { password.fill('\u0000') }
            return current === vault && current.state.value.unlocked && !home.privateMode
        } catch (_: Exception) { notify(home.text("Не удалось разблокировать пароли. Проверь пароль Mouse ID.", "Could not unlock saved passwords. Check your Mouse ID password.")); return false }
    }
    private suspend fun askPassword(title: String): CharArray? = suspendCancellableCoroutine { continuation ->
        val field = EditText(this).apply { setSingleLine(); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO }
        val container = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            val margin = (16 * resources.displayMetrics.density).toInt()
            setPadding(margin, 0, margin, 0)
        }
        val eye = android.widget.ImageButton(this).apply {
            setImageResource(android.R.drawable.ic_menu_view)
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
            setColorFilter(field.currentTextColor)
        }
        val edge = (48 * resources.displayMetrics.density).toInt()
        container.addView(field, android.widget.LinearLayout.LayoutParams(0, -2, 1f))
        container.addView(eye, edge, edge)
        fun setVisiblePassword(show: Boolean) {
            val caret = field.selectionEnd.coerceIn(0, field.length())
            field.transformationMethod = if (show) null else android.text.method.PasswordTransformationMethod.getInstance()
            field.setSelection(caret)
            eye.contentDescription = if (show) home.text("Скрыть пароль", "Hide password") else home.text("Показать пароль", "Show password")
            eye.isSelected = show
        }
        val mask = Runnable { setVisiblePassword(false) }
        setVisiblePassword(false)
        eye.setOnClickListener {
            eye.removeCallbacks(mask)
            setVisiblePassword(!eye.isSelected)
            if (eye.isSelected) eye.postDelayed(mask, 15000L)
        }
        val dialog = AlertDialog.Builder(this).setTitle(title).setMessage(home.text("Тот же пароль, который ты используешь для входа в Mouse.", "Use the same password as your Mouse sign-in."))
            .setView(container).setPositiveButton(home.text("Разблокировать", "Unlock")) { _, _ -> val chars = field.text.toString().toCharArray(); field.text.clear(); if (continuation.isActive) continuation.resume(chars) else chars.fill('\u0000') }
            .setNegativeButton(home.text("Отмена", "Cancel")) { _, _ -> field.text.clear(); if (continuation.isActive) continuation.resume(null) }
            .setOnCancelListener { field.text.clear(); if (continuation.isActive) continuation.resume(null) }.create()
        dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        dialog.setOnDismissListener { eye.removeCallbacks(mask); field.text.clear() }
        continuation.invokeOnCancellation { field.text.clear(); dialog.dismiss() }; black.mouse.home.ui.showGlassDialog(this@MainActivity, dialog)
    }
    fun openFlash() {
        if (home.privateMode || !accountReady || startupLocked) return
        val dark = isDarkTheme(home.theme)
        startActivity(Intent(this, FlashActivity::class.java).putExtra("theme", if (dark) "dark" else "light").putExtra("profileKey", home.profileKey))
    }
    fun openTv(includeCurrentPage: Boolean = false) {
        if (home.privateMode || !accountReady || startupLocked) return
        startActivity(Intent(this, black.mouse.home.tv.TvActivity::class.java)
            .putExtra("profileKey", home.profileKey)
            .putExtra("theme", if (isDarkTheme(home.theme)) "dark" else "light")
            .putExtra("url", if (includeCurrentPage) home.current?.url?.takeIf { HomeUrls.origin(it) != null }.orEmpty() else ""))
    }
    fun shareCurrent() {
        val url = home.current?.url?.takeIf { HomeUrls.origin(it) != null } ?: return
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url), home.text("Поделиться", "Share")))
    }
    /** OEM battery controls live under the system's own app details page. */
    fun openBackgroundAudioSettings() {
        val target = Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", packageName, null))
        try { startActivity(target) }
        catch (_: android.content.ActivityNotFoundException) {
            notify(home.text("Открой настройки телефона → Приложения → Mouse → Батарея.",
                "Open phone settings → Apps → Mouse → Battery."))
        } catch (_: SecurityException) {
            notify(home.text("Открой настройки телефона → Приложения → Mouse → Батарея.",
                "Open phone settings → Apps → Mouse → Battery."))
        }
    }
    /** The user chooses the exemption in Android's own settings; no silent grant. */
    fun openBatteryOptimizationSettings() {
        try { startActivity(Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
        catch (_: android.content.ActivityNotFoundException) { openBackgroundAudioSettings() }
        catch (_: SecurityException) { openBackgroundAudioSettings() }
    }
    fun makeDefault() {
        if (Build.VERSION.SDK_INT >= 29) {
            val roles = getSystemService(RoleManager::class.java)
            if (roles.isRoleAvailable(RoleManager.ROLE_BROWSER) && !roles.isRoleHeld(RoleManager.ROLE_BROWSER)) startActivity(roles.createRequestRoleIntent(RoleManager.ROLE_BROWSER))
            else notify(home.text("Mouse уже открывает ссылки по умолчанию", "Mouse already opens links by default"))
        } else startActivity(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
    }
    fun installCurrentApp() {
        if (home.privateMode) return
        val url = home.current?.url ?: return
        val manifest = controller.manifests[home.activeWindowId] ?: return
        try {
            val base = java.net.URI(url)
            val start = base.resolve(manifest.optString("start_url", url)).toString()
            val scope = base.resolve(manifest.optString("scope", "./")).toString()
            require(start.startsWith("https://") && HomeUrls.origin(start) == HomeUrls.origin(url) && HomeUrls.origin(scope) == HomeUrls.origin(url) && start.startsWith(scope) && HomeUrls.safeToRemember(start) && HomeUrls.safeToRemember(scope))
            val name = manifest.optString("short_name", manifest.optString("name", HomeUrls.host(start))).take(100)
            val id = UUID.nameUUIDFromBytes((HomeUrls.origin(start) + manifest.optString("id", start)).toByteArray()).toString()
            val app = InstalledWebApp(id, name, start, scope)
            AlertDialog.Builder(this).setTitle(home.text("Добавить приложение", "Add web app")).setMessage("$name\n${HomeUrls.origin(start)}")
                .setPositiveButton(home.text("Добавить в Дом", "Add to Home")) { _, _ ->
                    home.saveWebApp(app); home.bookmark(start, name)
                    val manager = getSystemService(ShortcutManager::class.java)
                    if (manager.isRequestPinShortcutSupported) {
                        val shortcut = ShortcutInfo.Builder(this, "pwa-$id").setShortLabel(name).setIcon(Icon.createWithResource(this, R.drawable.mouse_launcher))
                            .setIntent(Intent(this, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.parse(start))).build()
                        manager.requestPinShortcut(shortcut, null)
                    }
                    notify(home.text("Приложение добавлено в Дом", "Web app added to Home"))
                }.setNegativeButton(home.text("Отмена", "Cancel"), null).create().also { black.mouse.home.ui.showGlassDialog(this@MainActivity, it) }
        } catch (_: Exception) { notify(home.text("У этого приложения некорректный адрес установки", "This app has an invalid installation address")) }
    }
    private fun selectUpload(session: GeckoSession, prompt: GeckoSession.PromptDelegate.FilePrompt, result: GeckoResult<GeckoSession.PromptDelegate.PromptResponse>) {
        if (!accountReady || startupLocked || !canPresentPagePrompt(this, controller, session) || pendingFile != null || preparingUpload != null || prompt.type == GeckoSession.PromptDelegate.FilePrompt.Type.FOLDER) { result.complete(prompt.dismiss()); return }
        val types = prompt.mimeTypes.orEmpty().mapNotNull { raw ->
            if (raw.startsWith('.')) MimeTypeMap.getSingleton().getMimeTypeFromExtension(raw.removePrefix("."))
            else raw.takeIf { Regex("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.*+-]+").matches(it) }
        }.distinct()
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (types.size == 1) types[0] else "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, prompt.type == GeckoSession.PromptDelegate.FilePrompt.Type.MULTIPLE)
        if (types.size > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
        pendingFile = PendingUpload(session, prompt, result, HomeUrls.origin(home.current?.url.orEmpty()), controller.documentEpoch,
            home.profileKey, home.privateMode, if (home.privateMode) controller.privateSessionId else null)
        try { chooseFile.launch(intent) } catch (_: Exception) { pendingFile = null; result.complete(prompt.dismiss()) }
    }
    private fun validUpload(pending: PendingUpload) = !isFinishing && !isDestroyed && accountReady && !startupLocked &&
        controller.activeSession === pending.session && controller.documentEpoch == pending.epoch &&
        home.profileKey == pending.profileKey && home.privateMode == pending.privateMode &&
        (!pending.privateMode || controller.privateSessionId == pending.privateSessionId) &&
        HomeUrls.origin(home.current?.url.orEmpty()) == pending.origin
    private fun cancelStaleUpload() {
        preparingUpload?.let { if (!validUpload(it)) { uploadPreparation?.cancel(); uploadJob?.cancel() } }
    }
    private fun prepareUpload(pending: PendingUpload, selected: List<Uri>) {
        val store = (application as HomeApplication).uploads
        val preparation = HomeUploadStore.Preparation()
        preparingUpload = pending
        uploadPreparation = preparation
        uploadJob = lifecycleScope.launch {
            var prepared: HomeUploadStore.PreparedFiles? = null
            try {
                val batch = store.prepare(selected, pending.privateMode, preparation)
                prepared = batch
                if (!pending.prompt.isComplete) {
                    if (validUpload(pending)) {
                        val response = pending.prompt.confirm(this@MainActivity, batch.uris)
                        store.retain(pending.session, batch)
                        prepared = null // Gecko may read the selected File much later.
                        pending.output.complete(response)
                    } else pending.output.complete(pending.prompt.dismiss())
                }
            } catch (cancelled: CancellationException) {
                if (!pending.prompt.isComplete) pending.output.complete(pending.prompt.dismiss())
                throw cancelled
            } catch (error: Exception) {
                if (!pending.prompt.isComplete) pending.output.complete(pending.prompt.dismiss())
                if (validUpload(pending)) notify(if (error is HomeUploadStore.SelectionTooLarge)
                    home.text("Для выбранных файлов не хватает временного места или их общий размер превышает 2 ГБ.", "The selected files exceed the available temporary space or the 2 GB selection limit.")
                    else home.text("Не удалось прочитать выбранные файлы. Выбери их снова.", "The selected files could not be read. Please choose them again."))
            } finally {
                prepared?.let(store::discard)
                preparation.cancel()
                if (uploadPreparation === preparation) {
                    preparingUpload = null; uploadPreparation = null; uploadJob = null
                }
            }
        }
    }
    private fun requestDownload(session: GeckoSession, response: WebResponse) {
        if (!accountReady || startupLocked || pendingDownload != null || controller.activeSession !== session || response.body == null) { response.body?.close(); return }
        val disposition = response.headers.entries.firstOrNull { it.key.equals("content-disposition", true) }?.value
        val mime = response.headers.entries.firstOrNull { it.key.equals("content-type", true) }?.value?.substringBefore(';') ?: "application/octet-stream"
        val name = URLUtil.guessFileName(response.uri, disposition, mime).replace(Regex("[\\\\/\\u0000-\\u001f]"), "_").take(180).ifBlank { "download" }
        pendingDownload = response; pendingDownloadName = name; pendingDownloadProfile = home.profileKey; pendingDownloadPrivate = home.privateMode
        pendingDownloadSession = if (home.privateMode) controller.privateSessionId else null
        response.setReadTimeoutMillis(120_000)
        try { createDownload.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name)) }
        catch (_: Exception) { response.body?.close(); pendingDownload = null; notify(home.text("Не удалось выбрать место сохранения", "Could not choose a save location")) }
    }
    private fun writeDownload(response: WebResponse, uri: Uri, name: String, profileKey: String, privateMode: Boolean, privateSessionId: String?) {
        if (uri.scheme != "content") { response.body?.close(); return }
        val key = UUID.randomUUID().toString()
        downloads = downloads + HomeDownload(name, uri = uri, profileKey = profileKey, privateMode = privateMode, privateSessionId = privateSessionId, id = key)
        downloadResponses[key] = response
        jobs[key] = lifecycleScope.launch {
            try {
                val count = withContext(Dispatchers.IO) {
                    var total = 0L; var lastReport = 0L
                    requireNotNull(response.body).use { input -> requireNotNull(contentResolver.openOutputStream(uri, "wt")).use { output ->
                        val bytes = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(bytes); if (n < 0) break
                            output.write(bytes, 0, n); total += n
                            if (System.currentTimeMillis() - lastReport > 500) {
                                lastReport = System.currentTimeMillis()
                                withContext(Dispatchers.Main) { downloads = downloads.map { d -> if (d.id == key) d.copy(written = total) else d } }
                            }
                        }
                        output.flush()
                    } }; total
                }
                downloads = downloads.map { d -> if (d.id == key) d.copy(written = count, complete = true) else d }
                if (home.profileKey == profileKey && home.privateMode == privateMode && (!privateMode || privateSessionId == controller.privateSessionId)) notify(home.text("Сохранено: $name", "Saved: $name"))
            } catch (_: Exception) {
                response.body?.close()
                runCatching { android.provider.DocumentsContract.deleteDocument(contentResolver, uri) }
                downloads = downloads.map { d -> if (d.id == key) d.copy(error = home.text("Загрузка прервана", "Download interrupted")) else d }
            } finally { downloadResponses.remove(key); jobs.remove(key) }
        }
    }
    private fun externalLink(uri: String) {
        AlertDialog.Builder(this).setTitle(home.text("Открыть приложение?", "Open another app?")).setMessage(uri.take(240))
            .setPositiveButton(home.text("Открыть", "Open")) { _, _ -> try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri))) } catch (_: Exception) { notify(home.text("Подходящее приложение не найдено", "No matching app found")) } }
            .setNegativeButton(home.text("Отмена", "Cancel"), null).create().also { black.mouse.home.ui.showGlassDialog(this@MainActivity, it) }
    }
    private fun showContextMenu(element: GeckoSession.ContentDelegate.ContextElement) {
        val url = element.linkUri ?: element.srcUri ?: return
        if (HomeUrls.origin(url) == null) return
        val choices = arrayOf(home.text("Открыть в новом окне", "Open in new window"), home.text("Скопировать ссылку", "Copy link"), home.text("Поделиться", "Share"))
        AlertDialog.Builder(this).setTitle(HomeUrls.host(url)).setItems(choices) { _, index -> when (index) {
            0 -> controller.open(url, true)
            1 -> (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("URL", url))
            2 -> startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url), home.text("Поделиться", "Share")))
        } }.create().also { black.mouse.home.ui.showGlassDialog(this@MainActivity, it) }
    }
}
