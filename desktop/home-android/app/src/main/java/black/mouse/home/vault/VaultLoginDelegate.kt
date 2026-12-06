package black.mouse.home.vault

import android.app.AlertDialog
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.mozilla.geckoview.Autocomplete
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import java.net.URI
import java.util.UUID
import kotlin.coroutines.resume

/** Explicit native save/fill. Runtime fetch never exposes a password to Gecko. */
class VaultLoginDelegate(
    private val activity: FragmentActivity,
    private val scope: CoroutineScope,
    private val getVault: () -> LocalPasswordVault,
    private val getCurrentSession: () -> GeckoSession?,
    private val getCurrentUrl: () -> String,
    private val isPrivate: () -> Boolean,
    private val ensureUnlocked: suspend () -> Boolean,
    private val onStatus: (String) -> Unit = {},
    private val getDocumentEpoch: () -> Long = { 0L },
    private val canPresent: (GeckoSession) -> Boolean = { activity.lifecycle.currentState == Lifecycle.State.RESUMED }
) {
    private fun context(session: GeckoSession? = getCurrentSession()): String? = try {
        if (activity.isFinishing || activity.isDestroyed || isPrivate() || session == null || session !== getCurrentSession() || session.settings.usePrivateMode) null
        else LocalPasswordVault.canonicalOrigin(getCurrentUrl()).takeIf { it.startsWith("https://") }
    } catch (_: Exception) { null }
    private fun valid(session: GeckoSession?, origin: String, vault: LocalPasswordVault, ticket: Long, documentStable: Boolean = true): Boolean =
        (!documentStable || getDocumentEpoch() == ticket) && context(session) == origin && getVault() === vault
    val storageDelegate = object : Autocomplete.StorageDelegate {
        override fun onLoginFetch(domain: String): GeckoResult<Array<Autocomplete.LoginEntry>> {
            val result = GeckoResult<Array<Autocomplete.LoginEntry>>()
            val session = getCurrentSession(); val origin = context(session); val vault = getVault(); val ticket = getDocumentEpoch()
            if (origin == null || URI(origin).host.let { it != domain && !it.endsWith(".$domain") }) return GeckoResult.fromValue(emptyArray())
            scope.launch {
                try {
                    val metadata = vault.metadataForOrigin(origin)
                    if (!valid(session, origin, vault, ticket)) result.complete(emptyArray())
                    else result.complete(metadata.map { it.toGecko() }.toTypedArray())
                } catch (_: Exception) { result.complete(emptyArray()) }
            }
            return result
        }
        override fun onLoginFetch(): GeckoResult<Array<Autocomplete.LoginEntry>> = GeckoResult.fromValue(emptyArray())
        override fun onLoginSave(login: Autocomplete.LoginEntry) { /* Save occurs only in the per-session confirmed prompt below. */ }
    }
    fun onLoginSave(session: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSaveOption>): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        val result = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val origin = context(session); val vault = getVault(); val ticket = getDocumentEpoch()
        val entry = request.options.firstOrNull()?.value
        if (origin == null || entry == null || entry.origin != origin || !canPresent(session)) return GeckoResult.fromValue(request.dismiss())
        scope.launch {
            var answered = false
            try {
                val login = SiteLogin(entry.guid?.takeIf { it.matches(Regex("[a-f0-9-]{36}")) } ?: UUID.randomUUID().toString(), entry.origin, entry.formActionOrigin?.ifBlank { null }, entry.httpRealm, entry.username, entry.password)
                LocalPasswordVault.validate(login)
                if (vault.state.value.unlocked) {
                    val match = vault.list(origin).firstOrNull { it.username == login.username && it.formActionOrigin == login.formActionOrigin && it.httpRealm == login.httpRealm }
                    if (match != null && vault.readForOrigin(match.id, origin).password == login.password) {
                        result.complete(request.dismiss()); answered = true; return@launch
                    }
                }
                if (!valid(session, origin, vault, ticket, false) || !canPresent(session)) { result.complete(request.dismiss()); answered = true; return@launch }
                val accepted = confirm("Сохранить вход?", "$origin\n${entry.username}\nТолько на этом устройстве", "Сохранить")
                // Submission commonly navigates to a same-origin signed-in page.
                // Saving its explicit captured candidate is safe across that navigation;
                // filling below still requires the exact unchanged document epoch.
                if (!accepted || !valid(session, origin, vault, ticket, false)) { result.complete(request.dismiss()); answered = true; return@launch }
                if (!ensureUnlocked() || !valid(session, origin, vault, ticket, false)) { result.complete(request.dismiss()); answered = true; return@launch }
                vault.save(login)
                if (!valid(session, origin, vault, ticket, false)) { result.complete(request.dismiss()); answered = true; return@launch }
                // Confirm only after the durable encrypted write. Runtime storage callback is a no-op.
                result.complete(request.confirm(Autocomplete.LoginSaveOption(login.toGecko()))); answered = true
                onStatus("Вход сохранён на устройстве")
            } catch (_: Exception) { onStatus("Не удалось сохранить вход. Сохранённые пароли не изменены.") }
            finally { if (!answered) runCatching { result.complete(request.dismiss()) } }
        }
        return result
    }
    fun onLoginSelect(session: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSelectOption>): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        val result = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val origin = context(session); val vault = getVault(); val ticket = getDocumentEpoch()
        if (origin == null || !canPresent(session)) return GeckoResult.fromValue(request.dismiss())
        scope.launch {
            var answered = false
            try {
                // Gecko may offer related-site/subdomain credentials. Require its
                // actual form-origin match as well as our selected top-level origin;
                // otherwise a cross-origin frame could ask for the parent's login.
                val exactOptions = request.options.filter {
                    it.hint and Autocomplete.SelectOption.Hint.MATCHING_ORIGIN != 0 &&
                        it.hint and Autocomplete.SelectOption.Hint.INSECURE_FORM == 0
                }
                val offered = exactOptions.map { it.value }.filter { it.origin == origin && it.guid != null }.mapNotNull { it.guid }.toSet()
                val rows = vault.metadataForOrigin(origin).filter { it.id in offered }
                if (rows.isEmpty() || !valid(session, origin, vault, ticket) || !canPresent(session)) { result.complete(request.dismiss()); answered = true; return@launch }
                val index = choose("Вход на $origin", rows.map { it.username.ifBlank { "Без логина" } })
                if (index == null || !valid(session, origin, vault, ticket) || !ensureUnlocked()) { result.complete(request.dismiss()); answered = true; return@launch }
                if (!valid(session, origin, vault, ticket)) { result.complete(request.dismiss()); answered = true; return@launch }
                val selected = vault.readForOrigin(rows[index].id, origin)
                // A cross-origin frame cannot request credentials for the top-level origin:
                // it must also have received that exact origin in Gecko's matching options.
                val option = exactOptions.map { it.value }.firstOrNull { it.guid == selected.id && it.origin == origin && it.formActionOrigin == selected.formActionOrigin && it.httpRealm == selected.httpRealm }
                if (option == null || !valid(session, origin, vault, ticket)) { result.complete(request.dismiss()); answered = true; return@launch }
                result.complete(request.confirm(Autocomplete.LoginSelectOption(selected.toGecko()))); answered = true
            } catch (_: Exception) { onStatus("Заполнение отменено. Разблокируйте пароли и выберите поле ещё раз.") }
            finally { if (!answered) runCatching { result.complete(request.dismiss()) } }
        }
        return result
    }
    private suspend fun confirm(title: String, message: String, positive: String): Boolean = suspendCancellableCoroutine { c ->
        val dialog = AlertDialog.Builder(activity).setTitle(title).setMessage(message)
            .setPositiveButton(positive) { _, _ -> if (c.isActive) c.resume(true) }
            .setNegativeButton("Не сейчас") { _, _ -> if (c.isActive) c.resume(false) }
            .setOnCancelListener { if (c.isActive) c.resume(false) }.create()
        c.invokeOnCancellation { dialog.dismiss() }; dialog.show()
    }
    private suspend fun choose(title: String, choices: List<String>): Int? = suspendCancellableCoroutine { c ->
        val dialog = AlertDialog.Builder(activity).setTitle(title).setItems(choices.toTypedArray()) { _, index -> if (c.isActive) c.resume(index) }
            .setNegativeButton("Отмена") { _, _ -> if (c.isActive) c.resume(null) }.setOnCancelListener { if (c.isActive) c.resume(null) }.create()
        c.invokeOnCancellation { dialog.dismiss() }; dialog.show()
    }
    private fun SiteLogin.toGecko(): Autocomplete.LoginEntry = Autocomplete.LoginEntry.Builder().guid(id).origin(origin)
        .formActionOrigin(formActionOrigin).httpRealm(httpRealm).username(username).password(password).build()
}
