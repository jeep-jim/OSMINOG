package black.mouse.home.flash

import android.app.AlertDialog
import android.content.Intent
import android.content.res.Configuration
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.port.PortActivity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Foreground-only account inbox. A notice opens the proper surface; it never accepts or starts capture. */
internal class HomeConnectionInbox(private val activity: MainActivity) {
    private val signal = SignalClient()
    private val accounts = FlashAccounts(activity, activity.account, signal)
    private var job: Job? = null
    private var dialog: AlertDialog? = null
    private var generation = 0L
    private val shown = mutableMapOf<String, Long>()
    private fun allowed(): Boolean = !activity.isFinishing && !activity.isDestroyed && activity.accountReady && !activity.startupLocked &&
        activity.home.welcomeComplete && !activity.home.privateMode && activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) &&
        activity.account.state.value.phase == "authenticated" && activity.account.state.value.accountId?.let { activity.home.profileKey == "account-$it" } == true

    fun start() {
        check(job == null)
        job = activity.lifecycleScope.launch {
            activity.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                try {
                    while (currentCoroutineContext().isActive) {
                        var pause = 2500L
                        if (!allowed()) { dismiss(); delay(pause); continue }
                        val profile = activity.home.profileKey; val epoch = generation
                        try {
                            val incoming = withContext(Dispatchers.IO) { accounts.presence(); accounts.requests().getJSONArray("incoming") }
                            if (allowed() && generation == epoch && activity.home.profileKey == profile) {
                                val now = System.currentTimeMillis(); shown.entries.removeAll { it.value <= now }
                                if (dialog == null && activity.hasWindowFocus()) {
                                    for (index in 0 until incoming.length()) {
                                        val request = incoming.getJSONObject(index)
                                        if (request.getLong("expiresAt") > now && request.getString("requestId") !in shown) { present(request, profile); break }
                                    }
                                }
                            }
                            pause = 5000L
                        } catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { pause = 10000L /* The feature surfaces keep the explicit code fallback available. */ }
                        delay(pause)
                    }
                } finally { dismiss() }
            }
        }
    }
    private fun present(request: JSONObject, profile: String) {
        val id = request.getString("requestId"); val peer = request.getJSONObject("peer"); val screen = request.getString("purpose") == "screen"
        val receive = request.getString("intent") == "receive"
        val description = when {
            screen -> activity.home.text("предлагает сеанс показа Дома", "invites you to a Home-sharing session")
            receive -> activity.home.text("просит отправить файлы", "asks you to send files")
            else -> activity.home.text("хочет отправить файлы", "wants to send files")
        }
        val label = if (screen) activity.home.text("Открыть Порт", "Open Port") else activity.home.text("Открыть Флэш", "Open Flash")
        shown[id] = request.getLong("expiresAt")
        val notice = AlertDialog.Builder(activity).setTitle(activity.home.text("Запрос подключения", "Connection request"))
            .setMessage("${peer.getString("name")} · Mouse ID ${peer.getLong("accountId")}\n$description")
            .setPositiveButton(label) { _, _ ->
                if (allowed() && activity.home.profileKey == profile) {
                    val dark = activity.home.theme == "dark" || (activity.home.theme == "system" &&
                        activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)
                    activity.startActivity(Intent(activity, if (screen) PortActivity::class.java else FlashActivity::class.java)
                        .putExtra("profileKey", profile).putExtra("theme", if (dark) "dark" else "light"))
                }
            }
            .setNegativeButton(activity.home.text("Отклонить", "Decline")) { _, _ ->
                if (allowed() && activity.home.profileKey == profile) activity.lifecycleScope.launch {
                    try { withContext(Dispatchers.IO) { accounts.requestDecision(JSONObject().put("requestId", id).put("decision", "decline")) } }
                    catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) {
                        if (allowed() && activity.home.profileKey == profile) {
                            shown.remove(id)
                            activity.notify(activity.home.text("Не удалось отправить отказ. Запрос не принят.", "Could not send the decline. The request has not been accepted."))
                        }
                    }
                }
            }.create()
        notice.setOnDismissListener { if (dialog === notice) dialog = null }
        dialog = notice; notice.show()
    }
    private fun dismiss() { dialog?.dismiss(); dialog = null }
    fun pause() { generation++; dismiss() }
    fun invalidate() { generation++; dismiss(); shown.clear(); FlashAccounts.invalidateRequests() }
    fun close() { invalidate(); job?.cancel(); job = null; signal.close() }
}
