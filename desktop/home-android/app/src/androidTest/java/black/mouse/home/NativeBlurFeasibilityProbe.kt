package black.mouse.home

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Instrumentation
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityWindowInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.TextView
import androidx.annotation.RequiresApi
import androidx.lifecycle.Lifecycle
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import black.mouse.home.ui.GlassDiagnostics
import black.mouse.home.ui.OwnedNativeBlurCapsules
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/** Must escape the caller's runCatching: no subsequent profile/private UI is safe. */
internal class NativeBlurCaptureCleanupUnconfirmed : IllegalStateException(
    "Native blur diagnostic capture cleanup is unconfirmed; abort own instrumentation before UI transitions")

/** Failure-only, Android-test-only feasibility observation. Never a replacement acceptance gate. */
internal object NativeBlurFeasibilityProbe {
    fun collect(instrumentation: Instrumentation, activity: MainActivity, output: File,
        theme: String, profile: String, fixtureUrl: String, windowId: String,
        originalFailure: AssertionError, latestSource: () -> JSONObject?) {
        require(theme in setOf("light", "dark"))
        val uri = Uri.parse(fixtureUrl)
        require(uri.scheme == "http" && uri.host == "127.0.0.1" && uri.port in 1..65535 &&
            uri.path == "/motion" && uri.query == null && uri.fragment == null)
        output.mkdirs()
        val trace = JSONObject().put("schema", "mouse-home63-native-blur-feasibility/v1")
            .put("diagnosticOnly", true).put("fullAcceptance", false).put("fixture", true)
            .put("physicalPhoneVerified", false).put("originalMotionFailurePreserved", true)
            .put("originalAssertionClass", originalFailure.javaClass.name)
            .put("theme", theme).put("sdk", Build.VERSION.SDK_INT).put("completed", false)
            .put("completedMeaning", "Diagnostic steps returned; feasibility still requires the recorded flags, geometry and actual pixels")
            .put("ink", "Fixed diagnostic colors; adaptive ink and its freshness are not tested")
            .put("frameEvidence", "No callback, timestamp, PNG count or codec PTS is a glass frame/signature")
            .put("blurRadiusReadback", "Window exposes a public setter, no public getter; pixels require visual review")
            .put("nativeVisibleMeaning", "Controller ownership/layout eligibility; not compositor presentation")
            .put("captureStateAndPixelsAreAtomic", false)
        val report = File(output, "home63-native-blur-$theme.json")
        fun persist() {
            val bytes = trace.toString(2).toByteArray(Charsets.UTF_8)
            check(bytes.size <= 512 * 1024)
            report.writeBytes(bytes)
        }
        if (Build.VERSION.SDK_INT < 31) {
            trace.put("notAttempted", "API below 31"); persist(); return
        }
        val probe = Probe(instrumentation, activity, output, theme, profile, fixtureUrl, windowId,
            latestSource, trace)
        try { probe.run() }
        catch (fatal: NativeBlurCaptureCleanupUnconfirmed) { throw fatal }
        catch (failure: Throwable) {
            if (probe.fatalCapture) throw NativeBlurCaptureCleanupUnconfirmed()
            trace.put("diagnosticErrorClass", failure.javaClass.name)
                .put("diagnosticErrorMessage", failure.message?.take(240) ?: JSONObject.NULL)
        // A filesystem failure must never disguise the fatal capture exception
        // and let the caller restore another profile under a possibly live recorder.
        } finally { runCatching { persist() } }
    }

    @RequiresApi(31)
    private class Probe(val instrumentation: Instrumentation, val activity: MainActivity,
        val output: File, val theme: String, val profile: String, val url: String, val windowId: String,
        val latestSource: () -> JSONObject?, val trace: JSONObject) {
        val main = Handler(Looper.getMainLooper())
        val device = UiDevice.getInstance(instrumentation)
        val io = Executors.newSingleThreadExecutor { r -> Thread(r, "MouseBlurProbeIO").apply { isDaemon = true } }
        val began = SystemClock.elapsedRealtimeNanos()
        val deadline = began + 35_000_000_000L
        val workDeadline = deadline - 5_000_000_000L
        val events = JSONArray()
        val observations = JSONArray()
        val captureAllowed = AtomicBoolean(false)
        val running = AtomicBoolean(true)
        var controller: OwnedNativeBlurCapsules? = null
        var expected: OwnedNativeBlurCapsules.Owner? = null
        var shapes = emptyList<OwnedNativeBlurCapsules.Shape>()
        val panels = linkedMapOf<OwnedNativeBlurCapsules.Slot, PanelContent>()
        var nativeVisible = false
        @Volatile var fatalCapture = false
        @Volatile var callbackFailure: String? = null
        @Volatile var ioInFlight = false
        var recording: NativeBlurDiagnosticRecorder.Recording? = null
        var originalAccessibilityFlags: Int? = null
        var originalGlassScreen = Rect()
        var draft = "native-blur-fixture"
        var draftSelection = draft.length
        var geometryRevision = 0
        var freshRequests = 0
        var sourceSessionId = 0
        var ownerHeartbeat: Runnable? = null
        var finishReason = "not-finished"

        fun <T> onMain(until: Long = workDeadline, block: () -> T): T {
            val remaining = until - SystemClock.elapsedRealtimeNanos()
            if (remaining <= 0) throw TimeoutException("Native blur main deadline")
            val task = FutureTask<T> { block() }
            check(main.post(task))
            try { return task.get(remaining, TimeUnit.NANOSECONDS) }
            finally { if (!task.isDone) { main.removeCallbacks(task); task.cancel(false) } }
        }

        fun <T> offMain(until: Long = workDeadline, block: () -> T): T {
            val remaining = until - SystemClock.elapsedRealtimeNanos()
            if (remaining <= 0) throw TimeoutException("Native blur IO deadline")
            ioInFlight = true
            val task = io.submit<T> { try { block() } finally { ioInFlight = false } }
            try { return task.get(remaining, TimeUnit.NANOSECONDS) }
            finally { if (!task.isDone) { task.cancel(true); fatalCapture = true } }
        }

        fun event(name: String, detail: String = "") {
            if (running.get() && events.length() < 96) events.put(JSONObject().put("name", name)
                .put("atNanos", SystemClock.elapsedRealtimeNanos()).put("detail", detail.take(200)))
        }

        fun readOwner(): OwnedNativeBlurCapsules.Owner? {
            val view = activity.controller.visibleBrowserView() ?: return null
            val session = view.session ?: return null
            if (!running.get() || activity.isFinishing || activity.isDestroyed || !activity.accountReady ||
                activity.startupLocked || activity.home.privateMode || activity.home.profileKey != profile ||
                activity.home.activeWindowId != windowId || activity.home.current?.url != url ||
                activity.controller.overviewVisible || activity.controller.fullScreen ||
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0 ||
                !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) ||
                !view.isAttachedToWindow || !view.isShown || !session.isOpen) return null
            val owner = OwnedNativeBlurCapsules.Owner(profile, windowId, activity.controller.documentEpoch, session, view)
            if (expected?.sameAs(owner) == false) return null
            return owner
        }

        fun ownedFocus(): Boolean {
            val owner = readOwner() ?: return false
            return activity.hasWindowFocus() || controller?.ownsEditorFocus(owner) == true
        }

        fun rect(r: Rect) = JSONArray(listOf(r.left, r.top, r.right, r.bottom))
        fun screenRect(v: View): Rect {
            val xy = IntArray(2); v.getLocationOnScreen(xy)
            return Rect(xy[0], xy[1], xy[0] + v.width, xy[1] + v.height)
        }
        fun viewState(v: View?): Any = v?.let {
            val xy = IntArray(2); it.getLocationInWindow(xy)
            JSONObject().put("screen", rect(screenRect(it))).put("inWindow", JSONArray(xy.toList()))
                .put("width", it.width).put("height", it.height).put("shown", it.isShown)
                .put("attached", it.isAttachedToWindow).put("windowFocused", it.hasWindowFocus())
                .put("viewFocused", it.hasFocus()).put("alpha", it.alpha)
                .put("ime", insets(it.rootWindowInsets))
        } ?: JSONObject.NULL
        fun insets(i: WindowInsets?): Any = i?.let {
            val ime = it.getInsets(WindowInsets.Type.ime())
            val bars = it.getInsets(WindowInsets.Type.systemBars())
            JSONObject().put("visible", it.isVisible(WindowInsets.Type.ime()))
                .put("left", ime.left).put("top", ime.top).put("right", ime.right).put("bottom", ime.bottom)
                .put("systemBars", JSONArray(listOf(bars.left, bars.top, bars.right, bars.bottom)))
        } ?: JSONObject.NULL

        fun snapshot(label: String, record: Boolean = true): JSONObject = onMain {
            val owner = readOwner()
            val metrics = activity.getSystemService(WindowManager::class.java).currentWindowMetrics
            val row = JSONObject().put("phase", label).put("atNanos", SystemClock.elapsedRealtimeNanos())
                .put("sameOwner", owner != null && expected?.sameAs(owner) == true)
                .put("documentEpoch", activity.controller.documentEpoch)
                .put("sessionId", owner?.session?.let(System::identityHashCode) ?: 0)
                .put("originalSessionId", sourceSessionId).put("activityFocused", activity.hasWindowFocus())
                .put("ownedEditorFocused", owner?.let { controller?.ownsEditorFocus(it) } ?: false)
                .put("nativeVisible", nativeVisible).put("draft", draft).put("draftSelection", draftSelection)
                .put("parentDecor", viewState(activity.window.decorView))
                .put("activityContentRoot", viewState(activity.findViewById<View>(android.R.id.content)))
                .put("geckoView", viewState(owner?.sourceView))
                .put("activityWindowMetricsBounds", rect(metrics.bounds))
                .put("activityWindowMetricsIme", insets(metrics.windowInsets))
                .put("crossWindowBlurEnabled", activity.getSystemService(WindowManager::class.java).isCrossWindowBlurEnabled)
                .put("sampler", JSONObject(GlassDiagnostics.samplerSnapshot()))
                .put("preview", JSONObject(activity.controller.previewSamplerSnapshot() - "trace"))
                .put("geometryRevision", geometryRevision).put("freshLayoutRequests", freshRequests)
            row.put("capsules", JSONArray(panels.map { (slot, panel) ->
                val w = panel.window; val lp = w.attributes
                val shape = shapes.singleOrNull { it.slot == slot }
                val actual = screenRect(w.decorView)
                val parent = screenRect(activity.window.decorView)
                val requested = shape?.bounds?.let { Rect(it).apply { offset(parent.left, parent.top) } }
                JSONObject().put("slot", slot.name).put("requestedWindowBounds", shape?.let { rect(it.bounds) } ?: JSONObject.NULL)
                    .put("requestedScreenBounds", requested?.let(::rect) ?: JSONObject.NULL)
                    .put("actualScreenBounds", rect(actual)).put("exactGeometryMatches", requested == actual)
                    .put("overlapsOriginalGlass", Rect.intersects(originalGlassScreen, actual))
                    .put("decor", viewState(w.decorView)).put("content", viewState(panel.view))
                    .put("type", lp.type).put("flags", lp.flags).put("softInputMode", lp.softInputMode)
                    .put("fitInsetsTypes", lp.fitInsetsTypes).put("x", lp.x).put("y", lp.y)
                    .put("width", lp.width).put("height", lp.height)
                    .put("tokenMatchesParent", lp.token === activity.window.decorView.windowToken)
                    .put("requestedBlurRadiusPx", shape?.blurRadiusPx ?: 0)
                    .put("publicRadiusReadbackAvailable", false).put("cornerRadiusPx", shape?.cornerRadiusPx ?: 0f)
                    .put("editorText", panel.editor?.text?.toString() ?: JSONObject.NULL)
                    .put("selectionStart", panel.editor?.selectionStart ?: -1)
                    .put("selectionEnd", panel.editor?.selectionEnd ?: -1)
            }))
            row
        }.also { row ->
            row.put("source", latestSource() ?: JSONObject.NULL)
            if (record) observations.put(row)
        }

        fun shapesNow(): List<OwnedNativeBlurCapsules.Shape> {
            val owner = checkNotNull(readOwner())
            val parent = screenRect(activity.window.decorView)
            val browser = Rect().also { check(owner.sourceView.getGlobalVisibleRect(it)) }
            val density = activity.resources.displayMetrics.density
            fun dp(v: Int) = (v * density).roundToInt()
            val safe = Rect(browser)
            check(safe.intersect(parent))
            safe.inset(dp(12), dp(12))
            safe.bottom = minOf(safe.bottom, originalGlassScreen.top - dp(24))
            val h = dp(48); val gap = dp(8); val button = dp(48)
            check(safe.width() >= 2 * button + 2 * gap + dp(96) && safe.height() >= h + dp(80))
            // Mid-page, disjoint from the existing CPU glass; IME geometry refresh
            // deliberately moves this diagnostic row up 8dp, within the same safe area.
            val y = (safe.top + safe.height() * 0.40f).roundToInt() - if (geometryRevision > 0) dp(8) else 0
            val r1 = Rect(safe.left, y, safe.left + button, y + h)
            val r2 = Rect(r1.right + gap, y, safe.right - button - gap, y + h)
            val r3 = Rect(safe.right - button, y, safe.right, y + h)
            val rects = listOf(r1, r2, r3)
            check(rects.all { safe.contains(it) && !Rect.intersects(it, originalGlassScreen) })
            return listOf(OwnedNativeBlurCapsules.Slot.START, OwnedNativeBlurCapsules.Slot.ADDRESS,
                OwnedNativeBlurCapsules.Slot.END).zip(rects).map { (slot, bounds) ->
                bounds.offset(-parent.left, -parent.top)
                OwnedNativeBlurCapsules.Shape(slot, bounds, h / 2f, dp(20))
            }
        }

        fun refreshGeometry() {
            if (!running.get() || controller == null || readOwner() == null) return
            try {
                freshRequests++
                shapes = shapesNow()
                controller?.update(checkNotNull(expected), shapes)
            } catch (failure: RuntimeException) {
                // A host geometry rejection is a diagnostic fact, not an uncaught
                // Handler crash that would lose the original assertion/probe file.
                callbackFailure = failure.javaClass.name
                captureAllowed.set(false)
                event("fresh-geometry-error", failure.javaClass.name)
                runCatching { controller?.revokeBeforeOwnerChange() }.onFailure { fatalCapture = true }
            }
        }

        inner class PanelContent(val slot: OwnedNativeBlurCapsules.Slot, val window: Window,
            val actions: OwnedNativeBlurCapsules.Actions) : OwnedNativeBlurCapsules.Content {
            override val view = FrameLayout(activity)
            val editor = if (slot == OwnedNativeBlurCapsules.Slot.ADDRESS) EditText(activity) else null
            val label = editor ?: TextView(activity)
            var restoring = false
            init {
                view.contentDescription = "Native blur diagnostic ${slot.name}"
                label.gravity = Gravity.CENTER; label.textSize = 14f
                label.setBackgroundColor(Color.TRANSPARENT)
                view.addView(label, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                if (editor != null) {
                    editor.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
                    editor.setSingleLine(true); editor.setText(draft); editor.setSelection(draftSelection)
                    editor.isFocusable = false; editor.isFocusableInTouchMode = false
                    editor.setOnClickListener { actions.beginEditing() }
                    editor.addTextChangedListener(object : TextWatcher {
                        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
                        override fun afterTextChanged(s: Editable?) {
                            if (restoring) return
                            if (!actions.runIfOwned { draft = s?.toString().orEmpty().take(80); draftSelection = editor.selectionEnd.coerceIn(0, draft.length) }) {
                                restoring = true; editor.setText(draft); editor.setSelection(draftSelection); restoring = false
                            }
                        }
                    })
                } else label.text = if (slot == OwnedNativeBlurCapsules.Slot.START) "A" else "B"
            }
            override fun render(paint: OwnedNativeBlurCapsules.Paint, editing: Boolean) {
                label.setTextColor(paint.foregroundArgb)
                editor?.let { it.isFocusable = editing; it.isFocusableInTouchMode = editing }
            }
            override fun onEditorWindowFocused() {
                val field = editor ?: return
                actions.runIfOwned {
                    field.requestFocus(); field.setSelection(draftSelection.coerceIn(0, field.length()))
                    val accepted = activity.getSystemService(InputMethodManager::class.java).showSoftInput(field, InputMethodManager.SHOW_IMPLICIT)
                    window.insetsController?.show(WindowInsets.Type.ime())
                    event("editor-window-focused", "showSoftInputReturned=$accepted")
                }
            }
            override fun clearEditorFocus() { editor?.clearFocus() }
            override fun dispose() { event("content-disposed", slot.name) }
        }

        fun await(ms: Long, condition: () -> Boolean): Boolean {
            val until = minOf(workDeadline, SystemClock.elapsedRealtimeNanos() + ms * 1_000_000L)
            while (SystemClock.elapsedRealtimeNanos() < until) {
                check(callbackFailure == null) { "Native blur callback failed: $callbackFailure" }
                if (condition()) return true
                SystemClock.sleep(50)
            }
            return false
        }

        fun accessibilityWindows(timing: JSONObject): JSONArray = offMain {
            timing.put("accessibilityFlagsBeforeWindows", instrumentation.uiAutomation.serviceInfo.flags)
                .put("accessibilityWindowsStartedAtNanos", SystemClock.elapsedRealtimeNanos())
            val windows = JSONArray(instrumentation.uiAutomation.windows.map { w ->
                val bounds = Rect(); w.getBoundsInScreen(bounds)
                JSONObject().put("id", w.id).put("type", w.type).put("focused", w.isFocused)
                    .put("active", w.isActive).put("boundsScreen", rect(bounds))
            })
            timing.put("accessibilityWindowsFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
                .put("accessibilityFlagsAfterWindows", instrumentation.uiAutomation.serviceInfo.flags)
            windows
        }

        fun capture(label: String) {
            check(onMain { ownedFocus() })
            val png = File(output, "home63-native-blur-$theme-$label.png")
            val xml = File(output, "home63-native-blur-$theme-$label.xml")
            try {
                val before = snapshot("$label-before-screenshot", record = false)
                val timing = offMain {
                    val brackets = JSONObject()
                        .put("accessibilityFlagsBeforeScreenshot", instrumentation.uiAutomation.serviceInfo.flags)
                        .put("screenshotStartedAtNanos", SystemClock.elapsedRealtimeNanos())
                    val screenshotWritten = device.takeScreenshot(png)
                    brackets.put("screenshotFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
                        .put("accessibilityFlagsAfterScreenshot", instrumentation.uiAutomation.serviceInfo.flags)
                    check(screenshotWritten); check(png.length() in 1..12L * 1024 * 1024)
                    brackets.put("accessibilityFlagsBeforeXml", instrumentation.uiAutomation.serviceInfo.flags)
                        .put("xmlStartedAtNanos", SystemClock.elapsedRealtimeNanos())
                    device.dumpWindowHierarchy(xml)
                    brackets.put("xmlFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
                        .put("accessibilityFlagsAfterXml", instrumentation.uiAutomation.serviceInfo.flags)
                    check(xml.length() in 1..2L * 1024 * 1024)
                    brackets
                }
                check(onMain { ownedFocus() })
                val row = snapshot(label)
                row.put("beforeScreenshotState", before).put("captureTiming", timing)
                    .put("captureOrder", "before state -> PNG -> XML -> row state -> accessibility windows; non-atomic")
                row.put("accessibilityWindows", accessibilityWindows(timing))
                val imeWindows = row.getJSONArray("accessibilityWindows")
                val imeBounds = (0 until imeWindows.length()).map { imeWindows.getJSONObject(it) }
                    .filter { it.getInt("type") == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
                row.put("actualImeWindowBoundsScreen", JSONArray(imeBounds.map { it.getJSONArray("boundsScreen") }))
                    .put("imeWindowObserved", imeBounds.isNotEmpty())
                val capsules = row.getJSONArray("capsules")
                for (i in 0 until capsules.length()) {
                    val c = capsules.getJSONObject(i); val a = c.getJSONArray("actualScreenBounds")
                    val r = Rect(a.getInt(0), a.getInt(1), a.getInt(2), a.getInt(3))
                    c.put("intersectsObservedImeWindow", imeBounds.any { w ->
                        val b = w.getJSONArray("boundsScreen")
                        Rect.intersects(r, Rect(b.getInt(0), b.getInt(1), b.getInt(2), b.getInt(3)))
                    }).put("imeOcclusionUnknown", imeBounds.isEmpty())
                }
                fun file(f: File) = JSONObject().put("file", f.name).put("bytes", f.length())
                    .put("sha256", MessageDigest.getInstance("SHA-256").digest(f.readBytes()).joinToString("") { "%02x".format(it.toInt() and 255) })
                row.put("png", file(png)).put("xml", file(xml))
            } catch (failure: Throwable) { png.delete(); xml.delete(); throw failure }
        }

        fun stopRecording() {
            val r = recording ?: return
            val report = r.stop()
            trace.put("recording", recordingSummary(report))
            if (!report.optBoolean("cleanupConfirmed", false)) fatalCapture = true
            recording = null
        }

        fun recordingSummary(report: JSONObject): JSONObject = JSONObject().also { out ->
            listOf("schema", "reportFile", "status", "cleanupConfirmed", "safeToContinueUi",
                "mustAbortInstrumentation", "phase", "videoUnlinked", "reportWriteFailure").forEach { key ->
                if (report.has(key)) out.put(key, report.get(key))
            }
            out.put("details", "See the separate recorder sidecar; raw PTS are not acceptance evidence")
        }

        // Main-thread input readiness only. A small child above the IME has
        // ime.bottom == 0 even when visible; use the full Activity metrics.
        // This diagnostic exercises a bottom-docked keyboard, not a floating IME.
        fun imeReadyForInput(): Boolean {
            val p = panels[OwnedNativeBlurCapsules.Slot.ADDRESS] ?: return false
            if (!nativeVisible || expected?.let { controller?.ownsEditorFocus(it) } != true ||
                p.editor?.hasFocus() != true ||
                p.window.decorView.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) != true) return false
            val insets = activity.getSystemService(WindowManager::class.java).currentWindowMetrics.windowInsets
            return insets.isVisible(WindowInsets.Type.ime()) && insets.getInsets(WindowInsets.Type.ime()).bottom > 0
        }

        fun run() {
            trace.put("startedAtNanos", began).put("deadlineNanos", deadline)
                .put("workDeadlineNanos", workDeadline).put("events", events).put("observations", observations)
            try {
                check(onMain { activity.hasWindowFocus() && readOwner() != null })
                val enabled = onMain { activity.getSystemService(WindowManager::class.java).isCrossWindowBlurEnabled }
                trace.put("crossWindowBlurEnabledAtEntry", enabled)
                if (!enabled) { finishReason = "cross-window-blur-disabled"; return }
                offMain {
                    check(device.findObject(By.res("home_sheet_surface")) == null)
                    originalGlassScreen = Rect(checkNotNull(device.findObject(By.res("home_glass_backdrop"))).visibleBounds)
                    val info = instrumentation.uiAutomation.serviceInfo
                    originalAccessibilityFlags = info.flags
                    trace.put("originalAccessibilityFlags", info.flags)
                    info.flags = info.flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
                    instrumentation.uiAutomation.serviceInfo = info
                    trace.put("configuredAccessibilityFlags", instrumentation.uiAutomation.serviceInfo.flags)
                }
                onMain {
                    expected = checkNotNull(readOwner()); sourceSessionId = System.identityHashCode(expected!!.session)
                    GlassDiagnostics.setPauseForFixture(true)
                }
                check(await(3_000) { onMain {
                    check(readOwner() != null)
                    val c = GlassDiagnostics.samplerSnapshot()
                    c["fixturePauseRequested"] == 1L && c["fixturePauseObserved"] == 1L && c["activeRequestId"] == 0L
                } }) { "Old sampler did not acknowledge a quiescent fixture pause" }
                trace.put("oldSamplerPauseAcknowledged", true).put("originalGlassBoundsScreen", rect(originalGlassScreen))
                capture("before")
                onMain {
                    controller = OwnedNativeBlurCapsules(activity, R.style.MouseOwnedNativeBlurCapsule,
                        readOwner = ::readOwner,
                        readPaint = { _, _ -> OwnedNativeBlurCapsules.Paint(Color.WHITE, Color.rgb(32, 33, 38)) },
                        createContent = { slot, window, actions -> PanelContent(slot, window, actions).also { panels[slot] = it } },
                        onNativeVisible = { nativeVisible = it; if (!it) captureAllowed.set(false); event("native-visible", it.toString()) },
                        onFallback = { captureAllowed.set(false); event("fallback", it.name) },
                        onFreshLayoutNeeded = { refreshGeometry() },
                        restorePageFocus = { owner -> if (readOwner()?.sameAs(owner) == true) owner.sourceView.requestFocus() })
                    shapes = shapesNow(); controller!!.update(expected!!, shapes)
                    ownerHeartbeat = object : Runnable {
                        override fun run() {
                            if (!running.get()) return
                            if (readOwner() == null || !ownedFocus() || !nativeVisible ||
                                !activity.getSystemService(WindowManager::class.java).isCrossWindowBlurEnabled)
                                captureAllowed.set(false)
                            main.postDelayed(this, 100)
                        }
                    }.also { main.post(it) }
                }
                check(await(1_500) { onMain { nativeVisible && ownedFocus() } }) { "Native windows did not become verified and visible" }
                capture("blur")
                check(workDeadline - SystemClock.elapsedRealtimeNanos() >= 13_000_000_000L) { "Insufficient bounded recording and IME budget" }
                captureAllowed.set(true)
                try {
                    recording = NativeBlurDiagnosticRecorder.start(instrumentation, output, captureAllowed::get)
                    val stopAt = minOf(workDeadline - 6_000_000_000L, SystemClock.elapsedRealtimeNanos() + 8_000_000_000L)
                    while (SystemClock.elapsedRealtimeNanos() < stopAt && captureAllowed.get()) SystemClock.sleep(50)
                    stopRecording()
                } catch (start: NativeBlurDiagnosticRecorder.StartFailure) {
                    trace.put("recording", recordingSummary(start.diagnostic))
                    if (!start.diagnostic.optBoolean("cleanupConfirmed", false)) fatalCapture = true
                }
                if (fatalCapture) throw NativeBlurCaptureCleanupUnconfirmed()
                check(captureAllowed.get()) { "Owner or focus lost during recording" }
                captureAllowed.set(false) // Recording has ended before IME/focus changes or secure cleanup.
                snapshot("after-recording")
                val startedEditing = onMain { checkNotNull(panels[OwnedNativeBlurCapsules.Slot.ADDRESS]).actions.beginEditing() }
                trace.put("beginEditingAccepted", startedEditing)
                check(startedEditing)
                trace.put("imeReadinessWaitRequestedMs", 6_000)
                    .put("imeReadinessWaitStartedAtNanos", SystemClock.elapsedRealtimeNanos())
                    .put("imeReadinessCondition", "Owned editor/field focus, child IME visible, Activity metrics IME visible with positive bottom inset; not presentation evidence")
                val imeObserved = await(6_000) { onMain { imeReadyForInput() } }
                trace.put("childImeVisibleObserved", imeObserved)
                    .put("imeReadinessWaitFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
                capture("ime")
                // PNG/XML collection may outlive the readiness wait. Recheck
                // current ownership/insets; never use an earlier false or true
                // result as permission to inject into a different focus state.
                val readyBeforeInput = onMain { imeReadyForInput() }
                trace.put("imeReadinessVerifiedBeforeInput", readyBeforeInput)
                    .put("imeReadinessBeforeInputAtNanos", SystemClock.elapsedRealtimeNanos())
                if (readyBeforeInput) {
                    check(onMain { panels[OwnedNativeBlurCapsules.Slot.ADDRESS]?.editor?.hasFocus() == true })
                    offMain { instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_X) }
                    val inputObserved = await(700) { onMain { draft.endsWith("x") } }
                    trace.put("injectedKey", "KEYCODE_X").put("inputObserved", inputObserved)
                    val beforeGeometry = onMain {
                        val editor = panels[OwnedNativeBlurCapsules.Slot.ADDRESS]!!.editor!!
                        draftSelection = editor.selectionEnd
                        JSONObject().put("text", editor.text.toString()).put("selectionStart", editor.selectionStart)
                            .put("selectionEnd", editor.selectionEnd)
                    }
                    trace.put("editorBeforeFreshGeometry", beforeGeometry)
                    onMain { geometryRevision++; refreshGeometry() }
                    trace.put("geometryReverifiedAfterIme", await(1_200) { onMain { nativeVisible && expected?.let { controller?.ownsEditorFocus(it) } == true } })
                    snapshot("ime-after-fresh-geometry")
                    val afterGeometry = onMain {
                        val editor = panels[OwnedNativeBlurCapsules.Slot.ADDRESS]!!.editor!!
                        JSONObject().put("text", editor.text.toString()).put("selectionStart", editor.selectionStart)
                            .put("selectionEnd", editor.selectionEnd)
                    }
                    trace.put("editorAfterFreshGeometry", afterGeometry)
                        .put("editorTextAndSelectionPreservedAcrossGeometry",
                            beforeGeometry.getString("text") == afterGeometry.getString("text") &&
                            beforeGeometry.getInt("selectionStart") == afterGeometry.getInt("selectionStart") &&
                            beforeGeometry.getInt("selectionEnd") == afterGeometry.getInt("selectionEnd"))
                } else {
                    trace.put("inputAndGeometrySkipped", "Owned editor and bottom-docked IME readiness not verified after capture")
                }
                onMain { panels[OwnedNativeBlurCapsules.Slot.ADDRESS]?.actions?.finishEditing() }
                trace.put("parentFocusRestored", await(1_500) { onMain { activity.hasWindowFocus() &&
                    panels[OwnedNativeBlurCapsules.Slot.ADDRESS]?.window?.decorView?.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) != true } })
                capture("restored")
                trace.put("completed", true)
                finishReason = "diagnostic-sequence-completed"
            } catch (failure: Throwable) {
                finishReason = failure.javaClass.name
                trace.put("diagnosticErrorClass", failure.javaClass.name)
                    .put("diagnosticErrorMessage", failure.message?.take(240) ?: JSONObject.NULL)
            } finally {
                // Never seal/dismiss panels or permit the caller's profile restore
                // while this process still owns an unconfirmed screen capture.
                runCatching { stopRecording() }.onFailure {
                    fatalCapture = true; trace.put("recorderStopErrorClass", it.javaClass.name)
                }
                captureAllowed.set(false)
                running.set(false)
                if (!fatalCapture && originalAccessibilityFlags != null) {
                    runCatching {
                        offMain(minOf(deadline, SystemClock.elapsedRealtimeNanos() + 1_000_000_000L)) {
                            val info = instrumentation.uiAutomation.serviceInfo
                            info.flags = originalAccessibilityFlags!!; instrumentation.uiAutomation.serviceInfo = info
                        }
                    }.onFailure { trace.put("accessibilityRestoreErrorClass", it.javaClass.name); fatalCapture = true }
                }
                runCatching { io.shutdown() }.onFailure {
                    fatalCapture = true; trace.put("ioShutdownErrorClass", it.javaClass.name)
                }
                val remaining = (deadline - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(0)
                val ioStopped = try { io.awaitTermination(minOf(remaining, 500_000_000L), TimeUnit.NANOSECONDS) }
                catch (failure: InterruptedException) {
                    Thread.currentThread().interrupt(); trace.put("ioCleanupInterrupted", true); false
                }
                if (!ioStopped || ioInFlight)
                    fatalCapture = true
                if (!fatalCapture) {
                    var cleanupFinished = false
                    var cleanupSucceeded = false
                    val cleanup = FutureTask<Unit> {
                        try {
                            ownerHeartbeat?.let { main.removeCallbacks(it) }
                            controller?.close(); controller = null
                        } finally {
                            GlassDiagnostics.setPauseForFixture(false)
                            cleanupFinished = true
                        }
                    }
                    // Keep cleanup queued even if Main misses the deadline.
                    main.post(cleanup)
                    try {
                        cleanup.get((deadline - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(1), TimeUnit.NANOSECONDS)
                        cleanupSucceeded = true
                    }
                    catch (failure: Throwable) { trace.put("mainCleanupErrorClass", failure.javaClass.name) }
                    trace.put("mainCleanupFinished", cleanupFinished).put("mainCleanupSucceeded", cleanupSucceeded)
                        .put("samplerUnpauseConfirmed", cleanupFinished)
                    if (!cleanupSucceeded) fatalCapture = true
                }
                trace.put("finishedAtNanos", SystemClock.elapsedRealtimeNanos()).put("finishReason", finishReason)
                    .put("callbackFailureClass", callbackFailure ?: JSONObject.NULL)
                    .put("captureCleanupConfirmed", !fatalCapture).put("safeToContinueUi", !fatalCapture)
                    .put("mustAbortInstrumentation", fatalCapture)
                    .put("oldSamplerUnpauseDeferredToProcessExit", !trace.optBoolean("samplerUnpauseConfirmed", false))
                if (fatalCapture) throw NativeBlurCaptureCleanupUnconfirmed()
            }
        }
    }
}
