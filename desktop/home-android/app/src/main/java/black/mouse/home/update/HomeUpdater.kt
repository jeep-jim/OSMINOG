package black.mouse.home.update

import android.app.Activity
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Looper
import android.provider.Settings
import android.util.AtomicFile
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import black.mouse.home.BuildConfig
import black.mouse.home.flash.Wire
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.ensureActive
import java.io.File
import java.lang.ref.WeakReference
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/** Owner-triggered update flow. It never checks, downloads, or installs from a timer or website. */
object HomeUpdater {
    @Volatile private var controller: Controller? = null
    private fun get(context: Context): Controller = controller ?: synchronized(this) {
        controller ?: Controller(context.applicationContext).also { controller = it }
    }
    fun state(context: Context): StateFlow<UpdateState> = get(context).state
    fun check(context: Context) = get(context).check()
    fun download(context: Context) = get(context).download()
    fun cancel(context: Context) = get(context).cancel()
    fun install(activity: Activity): Boolean = get(activity).install(activity)
    /** Reads local receipts/permission state only. Does not contact the feed or open an installer. */
    fun refresh(context: Context) = get(context).refresh()

    internal fun configureForTest(context: Context, feedUrl: String) {
        check(BuildConfig.DEBUG && context.packageName == BuildConfig.APPLICATION_ID && context.packageName.endsWith(".debug"))
        val origin = UpdatePolicy.debugOrigin(feedUrl)
        val installed = UpdateVerifier.installed(context)
        check(installed.signers.size == 1)
        val value = UpdateTrust(installed.applicationId, installed.signers.single(), feedUrl, origin)
        val instance = get(context)
        if (Looper.myLooper() == Looper.getMainLooper()) instance.configure(value)
        else runBlocking { withContext(Dispatchers.Main) { instance.configure(value) } }
    }
    internal fun serviceStart(service: HomeUpdateService, token: Long) = get(service).serviceStart(service, token)
    internal fun serviceFailed(service: HomeUpdateService, token: Long, code: String) = get(service).serviceFailed(service, token, code)
    internal fun serviceDestroyed(service: HomeUpdateService) = get(service).serviceDestroyed(service)

    private class Controller(private val context: Context) {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        private val mutable = MutableStateFlow(UpdateState())
        val state = mutable.asStateFlow()
        private val storage = Mutex()
        private val generation = AtomicLong()
        private var trust = UpdatePolicy.production
        private var job: Job? = null
        private var http: UpdateHttp? = null
        private var service: HomeUpdateService? = null
        private val root get() = File(context.filesDir, "updates")
        private val apkDirectory get() = File(root, "apk")
        private val stageDirectory get() = File(root, "staging")
        private val receipt get() = AtomicFile(File(root, "ready.json"))
        private fun apk(candidate: UpdateCandidate) = File(apkDirectory, "${candidate.code}-${candidate.sha256}.apk")
        private fun busy() = mutable.value.phase in setOf("checking", "downloading", "verifying")
        private fun alive(token: Long) { if (generation.get() != token) throw CancellationException("Update operation ended") }
        private fun errorCode(error: Exception) = when (error) {
            is UpdateFailure -> error.code
            is java.net.SocketTimeoutException -> "timeout"
            is java.io.IOException -> "network"
            else -> "verification_failed"
        }
        private fun begin(phase: String, candidate: UpdateCandidate? = null): Long {
            val token = generation.incrementAndGet()
            http?.cancel(); http = null; job?.cancel(); job = null
            mutable.value = UpdateState(phase, candidate, total = candidate?.size ?: 0)
            return token
        }
        private fun fail(token: Long, code: String) {
            if (generation.get() == token) mutable.value = mutable.value.copy(phase = "error", errorCode = code)
        }
        fun configure(value: UpdateTrust) {
            generation.incrementAndGet(); http?.cancel(); job?.cancel(); http = null; job = null
            service?.finishUpdate(); service = null
            trust = value; mutable.value = UpdateState()
        }
        private fun installed(selectedTrust: UpdateTrust) = UpdateVerifier.installed(context).also { UpdatePolicy.installedMatches(it, selectedTrust) }
        private fun permissionNeeded() = !context.packageManager.canRequestPackageInstalls()

        fun check() { scope.launch {
            if (busy()) return@launch
            val token = begin("checking"); val selectedTrust = trust
            val client = UpdateHttp(selectedTrust); http = client
            job = scope.launch {
                try {
                    val result = withContext(Dispatchers.IO) {
                        val current = installed(selectedTrust)
                        val candidate = UpdatePolicy.parse(client.feed { alive(token) }, selectedTrust)
                        alive(token)
                        if (candidate.code <= current.code) UpdateState("current")
                        else {
                            UpdatePolicy.upgrade(candidate, current, android.os.Build.VERSION.SDK_INT)
                            storage.withLock {
                                alive(token)
                                val target = apk(candidate)
                                if (target.isFile && receipt.baseFile.isFile) {
                                    try {
                                        UpdateVerifier.verify(context, target, candidate, current) { alive(token) }
                                        UpdateState("ready", candidate, candidate.size, candidate.size, installPermissionRequired = permissionNeeded())
                                    } catch (error: CancellationException) { throw error }
                                    catch (_: Exception) {
                                        alive(token)
                                        // An invalid cached APK must not trap the Settings button in
                                        // an error/check loop. Only this private update cache is removed.
                                        updateRequire(!target.exists() || target.delete(), "storage")
                                        receipt.delete()
                                        updateRequire(!receipt.baseFile.exists(), "storage")
                                        UpdateState("available", candidate, total = candidate.size)
                                    }
                                } else UpdateState("available", candidate, total = candidate.size)
                            }
                        }
                    }
                    alive(token); mutable.value = result
                } catch (_: CancellationException) { }
                catch (error: Exception) { fail(token, errorCode(error)) }
                finally { if (generation.get() == token) { http = null; job = null } }
            }
        } }

        fun download() { scope.launch {
            if (busy()) return@launch
            val candidate = mutable.value.candidate ?: return@launch
            if (mutable.value.phase == "ready") return@launch
            val token = begin("downloading", candidate)
            try {
                ContextCompat.startForegroundService(context, Intent(context, HomeUpdateService::class.java)
                    .setAction(HomeUpdateService.ACTION_DOWNLOAD).putExtra("operation", token))
            } catch (_: RuntimeException) { fail(token, "foreground_unavailable") }
        } }

        fun serviceStart(host: HomeUpdateService, token: Long): Boolean {
            if (generation.get() != token || mutable.value.phase != "downloading" || job != null || service != null) return false
            val candidate = mutable.value.candidate ?: return false
            val selectedTrust = trust
            service = host
            val client = UpdateHttp(selectedTrust); http = client
            job = scope.launch {
                try {
                    withTimeout(15 * 60 * 1000L) {
                        withContext(Dispatchers.IO) {
                            val operationContext = kotlin.coroutines.coroutineContext
                            fun checkActive() { alive(token); operationContext.ensureActive() }
                            storage.withLock {
                                checkActive()
                                val current = installed(selectedTrust)
                                UpdatePolicy.upgrade(candidate, current, android.os.Build.VERSION.SDK_INT)
                                updateRequire(stageDirectory.mkdirs() || stageDirectory.isDirectory, "storage")
                                updateRequire(apkDirectory.mkdirs() || apkDirectory.isDirectory, "storage")
                                updateRequire(root.usableSpace >= candidate.size + 32L * 1024 * 1024, "storage")
                                stageDirectory.listFiles().orEmpty().filter { it.isFile }.forEach { it.delete() }
                                val partial = File(stageDirectory, "${UUID.randomUUID()}.part")
                                try {
                                    var lastReport = 0L
                                    client.download(candidate, partial, ::checkActive) { count ->
                                        val now = android.os.SystemClock.elapsedRealtime()
                                        if (now - lastReport >= 250 || count == candidate.size) {
                                            lastReport = now
                                            scope.launch { if (generation.get() == token) mutable.value = mutable.value.copy(received = count) }
                                        }
                                    }
                                    withContext(Dispatchers.Main) { alive(token); mutable.value = mutable.value.copy(phase = "verifying", received = candidate.size) }
                                    UpdateVerifier.verify(context, partial, candidate, installed(selectedTrust), ::checkActive)
                                    checkActive()
                                    val target = apk(candidate)
                                    updateRequire(!target.exists() || target.delete(), "storage")
                                    updateRequire(partial.renameTo(target), "storage")
                                    updateRequire(target.setReadOnly(), "storage")
                                    saveReceipt(candidate)
                                    apkDirectory.listFiles().orEmpty().filter { it.isFile && it != target }.forEach { it.delete() }
                                } finally { partial.delete() }
                            }
                        }
                    }
                    alive(token)
                    mutable.value = UpdateState("ready", candidate, candidate.size, candidate.size, installPermissionRequired = permissionNeeded())
                } catch (error: kotlinx.coroutines.TimeoutCancellationException) {
                    client.cancel(); fail(token, "timeout")
                } catch (_: CancellationException) { }
                catch (error: Exception) { fail(token, errorCode(error)) }
                finally {
                    client.cancel()
                    if (generation.get() == token) { http = null; job = null }
                    if (service === host) { service = null; host.finishUpdate() }
                }
            }
            return true
        }

        private fun saveReceipt(candidate: UpdateCandidate) {
            var output: java.io.FileOutputStream? = null
            try {
                output = receipt.startWrite(); output.write(candidate.rawFeed.toByteArray(Charsets.UTF_8)); output.fd.sync()
                receipt.finishWrite(output)
            } catch (error: Exception) { if (output != null) receipt.failWrite(output); throw UpdateFailure("storage") }
        }
        fun cancel() { scope.launch {
            generation.incrementAndGet(); http?.cancel(); job?.cancel(); http = null; job = null
            service?.finishUpdate(); service = null
            mutable.value = mutable.value.copy(phase = "cancelled", received = 0, errorCode = null)
        } }
        fun serviceFailed(host: HomeUpdateService, token: Long, code: String) {
            if (generation.get() == token) {
                http?.cancel(); job?.cancel(); http = null; job = null
                generation.incrementAndGet()
                mutable.value = mutable.value.copy(phase = "error", errorCode = code)
            }
            if (service === host) service = null
            host.finishUpdate()
        }
        fun serviceDestroyed(host: HomeUpdateService) {
            if (service === host) serviceFailed(host, generation.get(), "interrupted")
        }

        fun refresh() { scope.launch {
            if (busy()) return@launch
            if (mutable.value.phase == "ready") {
                mutable.value = mutable.value.copy(installPermissionRequired = permissionNeeded(), errorCode = null)
                return@launch
            }
            val token = generation.incrementAndGet(); val selectedTrust = trust
            job = scope.launch {
                try {
                    val restored = withContext(Dispatchers.IO) {
                        storage.withLock {
                            alive(token)
                            stageDirectory.listFiles().orEmpty().filter { it.isFile }.forEach { it.delete() }
                            if (!receipt.baseFile.isFile) return@withLock null
                            updateRequire(receipt.baseFile.length() in 1..UpdatePolicy.MAX_FEED.toLong(), "feed_invalid")
                            val candidate = UpdatePolicy.parse(Wire.utf8(receipt.openRead().use { it.readBytes() }), selectedTrust)
                            val current = installed(selectedTrust)
                            if (candidate.code <= current.code) {
                                receipt.delete(); apkDirectory.listFiles().orEmpty().filter { it.isFile }.forEach { it.delete() }
                                return@withLock UpdateState("current")
                            }
                            withContext(Dispatchers.Main) { alive(token); mutable.value = UpdateState("verifying", candidate, candidate.size, candidate.size) }
                            UpdateVerifier.verify(context, apk(candidate), candidate, current) { alive(token) }
                            UpdateState("ready", candidate, candidate.size, candidate.size, installPermissionRequired = permissionNeeded())
                        }
                    }
                    alive(token); if (restored != null) mutable.value = restored
                } catch (_: CancellationException) { }
                catch (error: Exception) { fail(token, errorCode(error)) }
                finally { if (generation.get() == token) job = null }
            }
        } }

        fun install(activity: Activity): Boolean {
            if (Looper.myLooper() != Looper.getMainLooper()) return false
            val candidate = mutable.value.candidate ?: return false
            if (mutable.value.phase != "ready" || activity.isFinishing || activity.isDestroyed) return false
            val selectedTrust = trust
            val token = begin("verifying", candidate)
            val owner = WeakReference(activity)
            job = scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        storage.withLock { UpdateVerifier.verify(context, apk(candidate), candidate, installed(selectedTrust)) { alive(token) } }
                    }
                    alive(token)
                    val current = owner.get()
                    mutable.value = UpdateState("ready", candidate, candidate.size, candidate.size, installPermissionRequired = permissionNeeded())
                    if (current == null || current.isFinishing || current.isDestroyed ||
                        (current as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) != true) {
                        mutable.value = mutable.value.copy(errorCode = "open_app"); return@launch
                    }
                    if (permissionNeeded()) {
                        current.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")))
                        mutable.value = mutable.value.copy(errorCode = "install_permission", installPermissionRequired = true)
                    } else {
                        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk(candidate))
                        val request = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri("Mouse update", uri) }
                        @Suppress("DEPRECATION")
                        val handlers = context.packageManager.queryIntentActivities(request, PackageManager.MATCH_DEFAULT_ONLY)
                            .map { it.activityInfo }.filter { (it.applicationInfo.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0 }
                        updateRequire(handlers.isNotEmpty(), "installer_unavailable")
                        @Suppress("DEPRECATION")
                        val preferred = context.packageManager.resolveActivity(request, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo
                        val target = handlers.firstOrNull { it.packageName == preferred?.packageName && it.name == preferred?.name } ?: handlers.first()
                        request.component = ComponentName(target.packageName, target.name)
                        current.startActivity(request)
                    }
                } catch (_: CancellationException) { }
                catch (error: Exception) { fail(token, if (error is android.content.ActivityNotFoundException) "installer_unavailable" else errorCode(error)) }
                finally { if (generation.get() == token) job = null }
            }
            return true
        }
    }
}
