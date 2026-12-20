package black.mouse.home.engine

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import androidx.core.content.ContextCompat
import black.mouse.home.model.HomeState
import black.mouse.home.model.HomeUrls
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.Autocomplete
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession

/** Web prompts always name the requesting origin and stay outside page content. */
class HomePrompts(
    private val activity: Activity,
    private val state: HomeState,
    private val controller: HomeController,
    private val openFile: (GeckoSession, GeckoSession.PromptDelegate.FilePrompt, GeckoResult<GeckoSession.PromptDelegate.PromptResponse>) -> Unit,
    private val credentials: () -> GeckoSession.PromptDelegate?
) : GeckoSession.PromptDelegate {
    private data class PromptTicket(val session: GeckoSession, val epoch: Long)
    private val tickets = java.util.WeakHashMap<GeckoSession.PromptDelegate.BasePrompt, PromptTicket>()
    private fun active(session: GeckoSession) = controller.activeSession === session && !activity.isFinishing
    private fun title() = HomeUrls.origin(state.current?.url.orEmpty()) ?: "Mouse"
    private fun cancel() = state.text("Отмена", "Cancel")
    private fun <P : GeckoSession.PromptDelegate.BasePrompt> result(session: GeckoSession, prompt: P): GeckoResult<GeckoSession.PromptDelegate.PromptResponse>? {
        if (!active(session) || !canPresentPagePrompt(activity, controller, session)) return GeckoResult.fromValue(prompt.dismiss())
        tickets[prompt] = PromptTicket(session, controller.documentEpoch)
        return null
    }
    private fun complete(prompt: GeckoSession.PromptDelegate.BasePrompt, out: GeckoResult<GeckoSession.PromptDelegate.PromptResponse>, response: () -> GeckoSession.PromptDelegate.PromptResponse) {
        val ticket = tickets.remove(prompt)
        if (!prompt.isComplete) out.complete(if (ticket != null && (!active(ticket.session) || ticket.epoch != controller.documentEpoch)) prompt.dismiss() else response())
    }
    override fun onAlertPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.AlertPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        AlertDialog.Builder(activity).setTitle(title()).setMessage(prompt.message)
            .setPositiveButton("OK") { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onButtonPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.ButtonPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        AlertDialog.Builder(activity).setTitle(title()).setMessage(prompt.message)
            .setPositiveButton("OK") { _, _ -> complete(prompt, out) { if (active(session)) prompt.confirm(GeckoSession.PromptDelegate.ButtonPrompt.Type.POSITIVE) else prompt.dismiss() } }
            .setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onTextPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.TextPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val field = EditText(activity).apply { setText(prompt.defaultValue); setSingleLine(false) }
        AlertDialog.Builder(activity).setTitle(title()).setMessage(prompt.message).setView(field)
            .setPositiveButton("OK") { _, _ -> complete(prompt, out) { if (active(session)) prompt.confirm(field.text.toString()) else prompt.dismiss() } }
            .setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onAuthPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.AuthPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val user = EditText(activity).apply { hint = state.text("Логин", "Username"); setText(prompt.authOptions.username); setSingleLine() }
        val pass = EditText(activity).apply { hint = state.text("Пароль", "Password"); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; setSingleLine(); importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO }
        val eye = android.widget.ImageButton(activity).apply {
            setImageResource(android.R.drawable.ic_menu_view)
            setBackgroundColor(android.graphics.Color.TRANSPARENT)
            setColorFilter(pass.currentTextColor)
        }
        val edge = (48 * activity.resources.displayMetrics.density).toInt()
        val passwordRow = LinearLayout(activity).apply {
            gravity = android.view.Gravity.CENTER_VERTICAL
            addView(pass, LinearLayout.LayoutParams(0, -2, 1f)); addView(eye, edge, edge)
        }
        fun maskPassword(hidden: Boolean) {
            val caret = pass.selectionEnd.coerceIn(0, pass.length())
            pass.transformationMethod = if (hidden) android.text.method.PasswordTransformationMethod.getInstance() else null
            pass.setSelection(caret)
            eye.isSelected = !hidden
            eye.contentDescription = if (hidden) state.text("Показать пароль", "Show password") else state.text("Скрыть пароль", "Hide password")
        }
        val conceal = Runnable { maskPassword(true) }
        maskPassword(true)
        eye.setOnClickListener {
            eye.removeCallbacks(conceal)
            maskPassword(eye.isSelected)
            if (eye.isSelected) eye.postDelayed(conceal, 15000L)
        }
        val layout = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setPadding(28, 4, 28, 4); addView(user); addView(passwordRow) }
        val dialog = AlertDialog.Builder(activity).setTitle(HomeUrls.origin(prompt.authOptions.uri.orEmpty()) ?: title()).setView(layout)
            .setPositiveButton(state.text("Войти", "Sign in")) { _, _ ->
                complete(prompt, out) { if (active(session)) prompt.confirm(user.text.toString(), pass.text.toString()) else prompt.dismiss() }; pass.text.clear()
            }.setNegativeButton(cancel()) { _, _ -> pass.text.clear(); complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { pass.text.clear(); complete(prompt, out) { prompt.dismiss() } }.create()
        dialog.window?.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE); black.mouse.home.ui.showGlassDialog(activity, dialog)
        return out
    }
    override fun onChoicePrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.ChoicePrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val leaves = mutableListOf<GeckoSession.PromptDelegate.ChoicePrompt.Choice>()
        fun flatten(rows: Array<GeckoSession.PromptDelegate.ChoicePrompt.Choice>) {
            rows.forEach { c -> if (c.items != null) flatten(c.items!!) else if (!c.separator && !c.disabled) leaves.add(c) }
        }
        flatten(prompt.choices)
        val dialog = AlertDialog.Builder(activity).setTitle(title()).setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }
        if (prompt.type == GeckoSession.PromptDelegate.ChoicePrompt.Type.MULTIPLE) {
            val picked = BooleanArray(leaves.size) { leaves[it].selected }
            dialog.setMultiChoiceItems(leaves.map { it.label }.toTypedArray(), picked) { _, index, checked -> picked[index] = checked }
                .setPositiveButton("OK") { _, _ -> complete(prompt, out) { if (active(session)) prompt.confirm(leaves.filterIndexed { i, _ -> picked[i] }.map { it.id }.toTypedArray()) else prompt.dismiss() } }
        } else {
            dialog.setSingleChoiceItems(leaves.map { it.label }.toTypedArray(), leaves.indexOfFirst { it.selected }) { d, index ->
                complete(prompt, out) { if (active(session)) prompt.confirm(leaves[index].id) else prompt.dismiss() }; d.dismiss()
            }
        }
        black.mouse.home.ui.showGlassDialog(activity, dialog.create()); return out
    }
    override fun onDateTimePrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.DateTimePrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val initial = prompt.defaultValue.orEmpty()
        val time = runCatching { java.time.LocalTime.parse(initial.substringAfter('T')) }.getOrDefault(java.time.LocalTime.now())
        fun showTime(date: java.time.LocalDate?) {
            val picker = android.app.TimePickerDialog(activity, { _, hour, minute ->
                val value = String.format(java.util.Locale.ROOT, "%02d:%02d", hour, minute)
                complete(prompt, out) { prompt.confirm((date?.let { "${it}T" } ?: "") + value) }
            }, time.hour, time.minute, android.text.format.DateFormat.is24HourFormat(activity))
            picker.setTitle(title()); picker.setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }; black.mouse.home.ui.showGlassDialog(activity, picker)
        }
        if (prompt.type == GeckoSession.PromptDelegate.DateTimePrompt.Type.TIME) showTime(null)
        else {
            fun parseDate(value: String): java.time.LocalDate = when (prompt.type) {
                GeckoSession.PromptDelegate.DateTimePrompt.Type.MONTH -> java.time.YearMonth.parse(value).atDay(1)
                GeckoSession.PromptDelegate.DateTimePrompt.Type.WEEK -> java.time.LocalDate.parse("$value-1", java.time.format.DateTimeFormatter.ISO_WEEK_DATE)
                else -> java.time.LocalDate.parse(value.substringBefore('T'))
            }
            val initialDate = runCatching { parseDate(initial) }.getOrDefault(java.time.LocalDate.now())
            val picker = android.app.DatePickerDialog(activity, { _, year, month, day ->
                val date = java.time.LocalDate.of(year, month + 1, day)
                if (prompt.type == GeckoSession.PromptDelegate.DateTimePrompt.Type.DATETIME_LOCAL) showTime(date)
                else {
                    val value = when (prompt.type) {
                        GeckoSession.PromptDelegate.DateTimePrompt.Type.MONTH -> java.time.YearMonth.from(date).toString()
                        GeckoSession.PromptDelegate.DateTimePrompt.Type.WEEK -> String.format(java.util.Locale.ROOT, "%04d-W%02d", date.get(java.time.temporal.WeekFields.ISO.weekBasedYear()), date.get(java.time.temporal.WeekFields.ISO.weekOfWeekBasedYear()))
                        else -> date.toString()
                    }
                    complete(prompt, out) { prompt.confirm(value) }
                }
            }, initialDate.year, initialDate.monthValue - 1, initialDate.dayOfMonth)
            val zone = java.time.ZoneId.systemDefault()
            runCatching { picker.datePicker.minDate = parseDate(prompt.minValue.orEmpty()).atStartOfDay(zone).toInstant().toEpochMilli() }
            runCatching { picker.datePicker.maxDate = parseDate(prompt.maxValue.orEmpty()).atStartOfDay(zone).toInstant().toEpochMilli() }
            picker.setTitle(title()); picker.setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }; black.mouse.home.ui.showGlassDialog(activity, picker)
        }
        return out
    }
    override fun onColorPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.ColorPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        val colors = arrayOf("#ffffff", "#000000", "#2854ca", "#6fa48b", "#e25757", "#e7c46d", "#9966cc", "#808080")
        AlertDialog.Builder(activity).setTitle(title()).setItems(colors) { _, index -> complete(prompt, out) { prompt.confirm(colors[index]) } }
            .setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onFilePrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.FilePrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        openFile(session, prompt, out); return out
    }
    override fun onPopupPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.PopupPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        AlertDialog.Builder(activity).setTitle(title()).setMessage(state.text("Разрешить сайту открыть новое окно?", "Allow this site to open a new window?"))
            .setPositiveButton(state.text("Открыть", "Open")) { _, _ -> complete(prompt, out) { prompt.confirm(if (active(session)) AllowOrDeny.ALLOW else AllowOrDeny.DENY) } }
            .setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.dismiss() } }
            .setOnCancelListener { complete(prompt, out) { prompt.dismiss() } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onBeforeUnloadPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.BeforeUnloadPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        AlertDialog.Builder(activity).setTitle(title()).setMessage(state.text("Уйти со страницы? Несохранённые изменения могут потеряться.", "Leave this page? Unsaved changes may be lost."))
            .setPositiveButton(state.text("Уйти", "Leave")) { _, _ -> complete(prompt, out) { prompt.confirm(AllowOrDeny.ALLOW) } }
            .setNegativeButton(state.text("Остаться", "Stay")) { _, _ -> complete(prompt, out) { prompt.confirm(AllowOrDeny.DENY) } }
            .setOnCancelListener { complete(prompt, out) { prompt.confirm(AllowOrDeny.DENY) } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onRepostConfirmPrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.RepostConfirmPrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        val out = GeckoResult<GeckoSession.PromptDelegate.PromptResponse>()
        AlertDialog.Builder(activity).setTitle(title()).setMessage(state.text("Отправить данные формы повторно?", "Submit this form again?"))
            .setPositiveButton(state.text("Отправить", "Submit")) { _, _ -> complete(prompt, out) { prompt.confirm(AllowOrDeny.ALLOW) } }
            .setNegativeButton(cancel()) { _, _ -> complete(prompt, out) { prompt.confirm(AllowOrDeny.DENY) } }
            .setOnCancelListener { complete(prompt, out) { prompt.confirm(AllowOrDeny.DENY) } }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onSharePrompt(session: GeckoSession, prompt: GeckoSession.PromptDelegate.SharePrompt): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
        result(session, prompt)?.let { return it }
        return try {
            val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, listOfNotNull(prompt.text, prompt.uri).joinToString("\n"))
            activity.startActivity(Intent.createChooser(intent, state.text("Поделиться", "Share")))
            GeckoResult.fromValue(prompt.confirm(GeckoSession.PromptDelegate.SharePrompt.Result.SUCCESS))
        } catch (_: Exception) { GeckoResult.fromValue(prompt.dismiss()) }
    }
    override fun onLoginSave(session: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSaveOption>) =
        if (canPresentPagePrompt(activity, controller, session)) credentials()?.onLoginSave(session, request) ?: GeckoResult.fromValue(request.dismiss())
        else GeckoResult.fromValue(request.dismiss())
    override fun onLoginSelect(session: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSelectOption>) =
        if (canPresentPagePrompt(activity, controller, session)) credentials()?.onLoginSelect(session, request) ?: GeckoResult.fromValue(request.dismiss())
        else GeckoResult.fromValue(request.dismiss())
}

class HomePermissions(
    private val activity: Activity,
    private val state: HomeState,
    private val controller: HomeController,
    private val requestAndroid: (Array<String>, () -> Boolean, GeckoSession.PermissionDelegate.Callback) -> Unit
) : GeckoSession.PermissionDelegate {
    private fun active(session: GeckoSession, origin: String? = null): Boolean =
        controller.activeSession === session && !activity.isFinishing && (origin == null || origin == HomeUrls.origin(state.current?.url.orEmpty()))
    override fun onAndroidPermissionsRequest(session: GeckoSession, permissions: Array<out String>?, callback: GeckoSession.PermissionDelegate.Callback) {
        val allowed = setOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION)
        if (!active(session) || !canPresentPagePrompt(activity, controller, session) || permissions == null || permissions.any { it !in allowed }) { callback.reject(); return }
        val origin = HomeUrls.origin(state.current?.url.orEmpty())
        val epoch = controller.documentEpoch
        requestAndroid(permissions.toList().toTypedArray(), { active(session, origin) && controller.documentEpoch == epoch }, callback)
    }
    override fun onContentPermissionRequest(session: GeckoSession, perm: GeckoSession.PermissionDelegate.ContentPermission): GeckoResult<Int> {
        val deny = GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY
        val allow = GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW
        if (!active(session)) return GeckoResult.fromValue(deny)
        if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE) return GeckoResult.fromValue(allow)
        // Autoplay is an engine policy query, not microphone consent. Silent media is
        // allowed; sound waits for the owner's ordinary play gesture without a modal.
        if (perm.permission == GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE) return GeckoResult.fromValue(deny)
        if (!canPresentPagePrompt(activity, controller, session)) return GeckoResult.fromValue(deny)
        val label = when (perm.permission) {
            GeckoSession.PermissionDelegate.PERMISSION_GEOLOCATION -> state.text("доступ к местоположению", "location access")
            GeckoSession.PermissionDelegate.PERMISSION_DESKTOP_NOTIFICATION -> return GeckoResult.fromValue(deny)
            GeckoSession.PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> state.text("воспроизведение защищённых аудио и видео", "protected audio and video playback")
            GeckoSession.PermissionDelegate.PERMISSION_PERSISTENT_STORAGE -> state.text("хранение данных сайта на устройстве", "persistent storage on this device")
            GeckoSession.PermissionDelegate.PERMISSION_STORAGE_ACCESS -> state.text("использование данных для входа на этот сайт", "site data access for sign-in")
            else -> return GeckoResult.fromValue(deny)
        }
        val out = GeckoResult<Int>(); val origin = HomeUrls.origin(state.current?.url.orEmpty()); val epoch = controller.documentEpoch
        AlertDialog.Builder(activity).setTitle(HomeUrls.origin(perm.uri) ?: origin).setMessage(state.text("Разрешить $label?", "Allow $label?"))
            .setPositiveButton(state.text("Разрешить", "Allow")) { _, _ -> out.complete(if (active(session, origin) && controller.documentEpoch == epoch) allow else deny) }
            .setNegativeButton(state.text("Запретить", "Deny")) { _, _ -> out.complete(deny) }
            .setOnCancelListener { out.complete(deny) }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
        return out
    }
    override fun onMediaPermissionRequest(session: GeckoSession, uri: String, video: Array<out GeckoSession.PermissionDelegate.MediaSource>?, audio: Array<out GeckoSession.PermissionDelegate.MediaSource>?, callback: GeckoSession.PermissionDelegate.MediaCallback) {
        val origin = HomeUrls.origin(state.current?.url.orEmpty())
        val epoch = controller.documentEpoch
        val camera = video?.firstOrNull { it.source == GeckoSession.PermissionDelegate.MediaSource.SOURCE_CAMERA }
        val mic = audio?.firstOrNull { it.source == GeckoSession.PermissionDelegate.MediaSource.SOURCE_MICROPHONE }
        if (!active(session) || !canPresentPagePrompt(activity, controller, session) || (video == null && audio == null) || (video != null && (camera == null || ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)) ||
            (audio != null && (mic == null || ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED))) { callback.reject(); return }
        val need = listOfNotNull(if (video != null) state.text("камере", "camera") else null, if (audio != null) state.text("микрофону", "microphone") else null).joinToString(state.text(" и ", " and "))
        AlertDialog.Builder(activity).setTitle(HomeUrls.origin(uri)).setMessage(state.text("Разрешить доступ к $need?", "Allow access to $need?"))
            .setPositiveButton(state.text("Разрешить", "Allow")) { _, _ -> if (active(session, origin) && controller.documentEpoch == epoch) callback.grant(camera, mic) else callback.reject() }
            .setNegativeButton(state.text("Запретить", "Deny")) { _, _ -> callback.reject() }
            .setOnCancelListener { callback.reject() }.create().also { black.mouse.home.ui.showGlassDialog(activity, it) }
    }
}
