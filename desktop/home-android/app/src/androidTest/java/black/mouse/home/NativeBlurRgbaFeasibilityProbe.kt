package black.mouse.home

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Instrumentation
import android.graphics.Color
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.util.DisplayMetrics
import android.view.Display
import android.view.Surface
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
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.roundToInt
import kotlin.math.ceil
import kotlin.math.floor

/** Must escape the caller's runCatching: no subsequent profile/private UI is safe. */
internal class NativeBlurRgbaCaptureCleanupUnconfirmed(val deadlineNanos: Long) : IllegalStateException(
    "Native blur diagnostic capture cleanup is unconfirmed; abort own instrumentation before UI transitions")

/** Failure-only, Android-test-only feasibility observation. Never a replacement acceptance gate. */
internal object NativeBlurRgbaFeasibilityProbe {
    // The selected hook is the sole capture-permission caller in this pinned test
    // process. The legacy codec probe remains present but has no selected call site.
    private val activeProbe = AtomicBoolean(false)
    fun collect(instrumentation: Instrumentation, activity: MainActivity, output: File,
        theme: String, profile: String, fixtureUrl: String, windowId: String,
        originalFailure: AssertionError, latestSource: () -> JSONObject?) {
        require(theme in setOf("light", "dark"))
        val uri = Uri.parse(fixtureUrl)
        require(uri.scheme == "http" && uri.host == "127.0.0.1" && uri.port in 1..65535 &&
            uri.path == "/motion" && uri.query == null && uri.fragment == null)
        output.mkdirs()
        val trace = JSONObject().put("schema", "mouse-home63-native-rgba-feasibility/v1")
            .put("diagnosticOnly", true).put("fullAcceptance", false).put("fixture", true)
            .put("physicalPhoneVerified", false).put("originalMotionFailurePreserved", true)
            .put("originalAssertionClass", originalFailure.javaClass.name)
            .put("theme", theme).put("sdk", Build.VERSION.SDK_INT).put("completed", false)
            .put("completedMeaning", "Diagnostic steps returned; feasibility still requires the recorded flags, geometry and actual pixels")
            .put("ink", "Fixed diagnostic colors; adaptive ink and its freshness are not tested")
            .put("frameEvidence", "No Image count, Image.timestamp, consumer bracket or PNG count is a glass frame/signature/FPS/presentation proof")
            .put("blurRadiusReadback", "Window exposes a public setter, no public getter; pixels require visual review")
            .put("nativeVisibleMeaning", "Controller ownership/layout eligibility; not compositor presentation")
            .put("captureStateAndPixelsAreAtomic", false)
        if (Build.VERSION.SDK_INT < 31) {
            trace.put("notAttempted", "API below 31")
            val bytes = trace.toString(2).toByteArray(Charsets.UTF_8)
            check(bytes.size <= 512 * 1024)
            File(output, "home63-native-rgba-$theme.json").writeBytes(bytes)
            return
        }
        if (!activeProbe.compareAndSet(false, true))
            throw NativeBlurRgbaCaptureCleanupUnconfirmed(SystemClock.elapsedRealtimeNanos())
        val probe = Probe(instrumentation, activity, output, theme, profile, fixtureUrl, windowId,
            latestSource, trace)
        try {
            probe.armDeadlineWatchdog()
            probe.run()
            check(probe.finalTracePersisted && !probe.fatalCapture)
            // No watchdog from this invocation may survive a normal return.
            probe.disarmDeadlineWatchdog()
            activeProbe.set(false)
        } catch (failure: Throwable) {
            probe.fatalCapture = true
            probe.captureAllowed.set(false)
            // Keep the generation's watchdog and lease armed for the fatal hook.
            throw NativeBlurRgbaCaptureCleanupUnconfirmed(probe.deadline)
        }
    }

    @RequiresApi(31)
    private class Probe(val instrumentation: Instrumentation, val activity: MainActivity,
        val output: File, val theme: String, val profile: String, val url: String, val windowId: String,
        val latestSource: () -> JSONObject?, val trace: JSONObject) {
        val main = Handler(Looper.getMainLooper())
        val device = UiDevice.getInstance(instrumentation)
        val io = Executors.newSingleThreadExecutor { r -> Thread(r, "MouseRgbaProbeIO").apply { isDaemon = true } }
        val began = SystemClock.elapsedRealtimeNanos()
        val deadline = began + 35_000_000_000L
        val workDeadline = deadline - 5_000_000_000L
        val events = JSONArray()
        val observations = JSONArray()
        val captureAllowed = AtomicBoolean(false)
        val captureGuardChecks = JSONArray()
        val running = AtomicBoolean(true)
        var controller: OwnedNativeBlurCapsules? = null
        var expected: OwnedNativeBlurCapsules.Owner? = null
        var shapes = emptyList<OwnedNativeBlurCapsules.Shape>()
        val panels = linkedMapOf<OwnedNativeBlurCapsules.Slot, PanelContent>()
        var nativeVisible = false
        @Volatile var fatalCapture = false
        @Volatile var callbackFailure: String? = null
        @Volatile var ioInFlight = false
        var observation: NativeBlurImageReaderObserver.Observation? = null
        var capturePlan: CapturePlan? = null
        var captureAttempted = false
        var stopAttempted = false
        var authoritativeOutcomePersisted = false
        var preUiCheckpointPersisted = false
        var finalTracePersisted = false
        var persistenceUnconfirmed = false
        var writeAttempts = 0
        val watchdogDone = CountDownLatch(1)
        enum class WatchdogState { ARMED, DISARMED, ABORTING }
        val watchdogState = AtomicReference(WatchdogState.ARMED)
        var watchdog: Thread? = null
        val reportFile = File(output, "home63-native-rgba-$theme.json")
        val stopFile = File(output, "home63-native-rgba-$theme-$began-stop.json")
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
            val png = File(output, "home63-native-rgba-$theme-$label.png")
            val xml = File(output, "home63-native-rgba-$theme-$label.xml")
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

        data class CapturePlan(val width: Int, val height: Int, val density: Int,
            val parent: Rect, val source: Rect, val sourceVisible: Rect,
            val capsuleRects: Map<OwnedNativeBlurCapsules.Slot, Rect>, val revision: Int,
            val patches: List<NativeBlurImageReaderObserver.Patch>, val manifest: JSONObject)

        fun armDeadlineWatchdog() {
            check(watchdog == null)
            watchdog = Thread({
                val remaining = (deadline - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(0)
                val completed = try { watchdogDone.await(remaining, TimeUnit.NANOSECONDS) }
                    catch (_: InterruptedException) { watchdogDone.count == 0L }
                if (!completed && watchdogState.compareAndSet(WatchdogState.ARMED, WatchdogState.ABORTING)) {
                    fatalCapture = true
                    captureAllowed.set(false)
                    // Original assertion was saved by the hook before this probe.
                    // Do not race file I/O or UI restoration from a watchdog thread.
                    try { android.os.Process.killProcess(android.os.Process.myPid()) }
                    finally { Runtime.getRuntime().halt(71) }
                }
            }, "MouseRgbaDeadline-$began").apply { isDaemon = true; start() }
        }

        fun disarmDeadlineWatchdog() {
            check(finalTracePersisted && !fatalCapture && SystemClock.elapsedRealtimeNanos() < deadline)
            check(watchdogState.compareAndSet(WatchdogState.ARMED, WatchdogState.DISARMED)) {
                "Deadline watchdog already owns abort"
            }
            watchdogDone.countDown()
            // A delayed timeout callback cannot kill after DISARMED won the CAS.
            // A late completion still takes the caller's fatal hook, never normal UI.
            check(!fatalCapture && SystemClock.elapsedRealtimeNanos() < deadline)
        }

        /** Main-thread, sequential geometry reads; never a compositor frame snapshot. */
        fun buildCapturePlan(): CapturePlan {
            check(Looper.myLooper() == Looper.getMainLooper())
            val owner = checkNotNull(readOwner())
            check(nativeVisible && activity.hasWindowFocus() && controller?.ownsEditorFocus(owner) != true)
            val wm = activity.getSystemService(WindowManager::class.java)
            check(wm.isCrossWindowBlurEnabled && !wm.currentWindowMetrics.windowInsets.isVisible(WindowInsets.Type.ime()))
            val display = checkNotNull(activity.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY))
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            display.getRealMetrics(metrics)
            check(display.isValid && display.rotation == Surface.ROTATION_0 && metrics.widthPixels > 0 && metrics.heightPixels > 0)
            val width = metrics.widthPixels; val height = metrics.heightPixels
            check(width.toLong() * NativeBlurImageReaderObserver.HEIGHT == height.toLong() * NativeBlurImageReaderObserver.WIDTH)
            val parent = screenRect(activity.window.decorView)
            val source = screenRect(owner.sourceView)
            val visible = Rect().also { check(owner.sourceView.getGlobalVisibleRect(it)) }
            check(Rect(0, 0, width, height).contains(parent) && parent.contains(visible))
            val rectangles = linkedMapOf<OwnedNativeBlurCapsules.Slot, Rect>()
            check(panels.size == 3 && shapes.size == 3)
            for ((slot, panel) in panels) {
                val shape = shapes.single { it.slot == slot }
                val actual = screenRect(panel.window.decorView)
                val requested = Rect(shape.bounds).apply { offset(parent.left, parent.top) }
                check(actual == requested && panel.window.decorView.isAttachedToWindow && panel.window.decorView.isShown &&
                    panel.window.decorView.alpha == 1f && panel.window.attributes.token === activity.window.decorView.windowToken &&
                    !panel.window.decorView.hasWindowFocus() && !panel.view.hasFocus() &&
                    panel.window.decorView.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) != true)
                rectangles[slot] = Rect(actual)
            }
            val address = checkNotNull(rectangles[OwnedNativeBlurCapsules.Slot.ADDRESS])
            val radius = shapes.single { it.slot == OwnedNativeBlurCapsules.Slot.ADDRESS }.cornerRadiusPx.toDouble()
            val sx = NativeBlurImageReaderObserver.WIDTH.toDouble() / width
            val sy = NativeBlurImageReaderObserver.HEIGHT.toDouble() / height
            // Stay in the capsule's central straight rectangle and below its center.
            // Foreground absence still requires actual-pixel review; no image counter
            // is converted into a glass-update count even if these bands change.
            val left = ceil((address.left + radius) * sx).toInt() + 1
            val right = floor((address.right - radius) * sx).toInt() - 1
            val bottom = floor(address.bottom * sy).toInt() - 2
            val native = NativeBlurImageReaderObserver.Patch("address_bottom_band",
                NativeBlurImageReaderObserver.Role.NATIVE_CAPSULE, left, bottom - 4, right, bottom)
            val sourceTop = ceil(address.bottom * sy).toInt() + 6
            val reference = NativeBlurImageReaderObserver.Patch("page_below_band",
                NativeBlurImageReaderObserver.Role.SOURCE_REFERENCE, left, sourceTop, right, sourceTop + 4)
            val patches = listOf(reference, native)
            check(right > left && patches.all { it.left >= 0 && it.top >= 0 && it.right <= NativeBlurImageReaderObserver.WIDTH &&
                it.bottom <= NativeBlurImageReaderObserver.HEIGHT && it.top < it.bottom })
            fun enclosingScreen(p: NativeBlurImageReaderObserver.Patch) = Rect(
                floor(p.left / sx).toInt(), floor(p.top / sy).toInt(),
                ceil(p.right / sx).toInt(), ceil(p.bottom / sy).toInt())
            check(address.contains(enclosingScreen(native)) && visible.contains(enclosingScreen(reference)))
            check(rectangles.values.none { Rect.intersects(it, enclosingScreen(reference)) })
            check(!Rect.intersects(originalGlassScreen, enclosingScreen(reference)))
            check(patches.sumOf { (it.right - it.left) * (it.bottom - it.top) } <= 4096 && patches.sumOf { it.bottom - it.top } <= 64)
            val manifest = JSONObject().put("schema", "mouse-native-rgba-capture-binding/v1")
                .put("bindingObservedAtNanos", SystemClock.elapsedRealtimeNanos()).put("bindingAtomicWithPixels", false)
                .put("fixtureUrl", url).put("fixtureProfile", profile).put("windowId", windowId)
                .put("documentEpoch", owner.documentEpoch).put("processLocalSessionIdentity", System.identityHashCode(owner.session))
                .put("sessionIdentityMeaning", "Process-local identityHashCode only; not APK identity or a durable session ID")
                .put("sourceDisplay", JSONObject().put("id", display.displayId).put("width", width).put("height", height)
                    .put("densityDpi", metrics.densityDpi).put("rotation", display.rotation))
                .put("mirror", JSONObject().put("width", NativeBlurImageReaderObserver.WIDTH).put("height", NativeBlurImageReaderObserver.HEIGHT))
                .put("parentBoundsScreen", rect(parent)).put("sourceBoundsScreen", rect(source))
                .put("sourceVisibleBoundsScreen", rect(visible)).put("originalCpuGlassBoundsScreen", rect(originalGlassScreen))
                .put("geometryRevision", geometryRevision).put("guardHeartbeatRequestedMs", 100)
                .put("requiredActivityFocus", true).put("requiredEditorFocus", false).put("requiredImeVisible", false)
                .put("capsules", JSONArray(rectangles.map { (slot, bounds) -> JSONObject().put("slot", slot.name)
                    .put("actualScreenBounds", rect(bounds)).put("requestedWindowBounds", rect(shapes.single { it.slot == slot }.bounds))
                    .put("requestedCornerRadiusPx", shapes.single { it.slot == slot }.cornerRadiusPx) }))
                .put("patches", JSONArray(patches.map { p -> JSONObject().put("name", p.name).put("roleClaim", p.role.name)
                    .put("imageRect", JSONArray(listOf(p.left, p.top, p.right, p.bottom)))
                    .put("nominalScreenRect", JSONArray(listOf(p.left / sx, p.top / sy, p.right / sx, p.bottom / sy)))
                    .put("bytesPerImage", (p.right - p.left) * (p.bottom - p.top) * 4) }))
                .put("mappingMeaning", "Nominal display-to-mirror scale only; filtering footprint and physical scanout are not established")
                .put("foregroundExclusionIndependentlyVerified", false)
                .put("sourcePattern", "Unchanged periodic public motion fixture; cannot establish unambiguous content age")
                .put("sourceLatestReport", latestSource() ?: JSONObject.NULL)
                .put("sourceLatestReportMeaning", "Asynchronous page report, not the acquired Image or its presentation time")
            return CapturePlan(width, height, metrics.densityDpi, parent, source, visible, rectangles, geometryRevision, patches, manifest)
        }

        /** Main-only sticky invalidation. Owned editor focus is forbidden during observation. */
        fun captureGeometryMatches(plan: CapturePlan): Boolean = try {
            val owner = readOwner()
            val wm = activity.getSystemService(WindowManager::class.java)
            val display = activity.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            display?.getRealMetrics(metrics)
            val visible = Rect()
            owner != null && nativeVisible && activity.hasWindowFocus() && controller?.ownsEditorFocus(owner) != true &&
                wm.isCrossWindowBlurEnabled && !wm.currentWindowMetrics.windowInsets.isVisible(WindowInsets.Type.ime()) &&
                geometryRevision == plan.revision && screenRect(activity.window.decorView) == plan.parent &&
                screenRect(owner.sourceView) == plan.source && owner.sourceView.getGlobalVisibleRect(visible) && visible == plan.sourceVisible &&
                display?.isValid == true && display.rotation == Surface.ROTATION_0 && metrics.widthPixels == plan.width &&
                metrics.heightPixels == plan.height && metrics.densityDpi == plan.density &&
                panels.size == plan.capsuleRects.size && panels.all { (slot, panel) ->
                    val decor = panel.window.decorView
                    val shape = shapes.singleOrNull { it.slot == slot }
                    val requested = shape?.let { Rect(it.bounds).apply { offset(plan.parent.left, plan.parent.top) } }
                    decor.isAttachedToWindow && decor.isShown && decor.alpha == 1f && !decor.hasWindowFocus() && !panel.view.hasFocus() &&
                        panel.window.attributes.token === activity.window.decorView.windowToken &&
                        decor.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) != true &&
                        screenRect(decor) == plan.capsuleRects[slot] && requested == plan.capsuleRects[slot]
                }
        } catch (_: Throwable) { false }

        fun recordedCaptureGuard(plan: CapturePlan): Boolean {
            check(Looper.myLooper() == Looper.getMainLooper())
            val before = SystemClock.elapsedRealtimeNanos()
            val matches = captureGeometryMatches(plan)
            if (captureGuardChecks.length() >= 384) {
                captureAllowed.set(false)
                return false
            }
            captureGuardChecks.put(JSONObject().put("beforeElapsedNanos", before)
                .put("afterElapsedNanos", SystemClock.elapsedRealtimeNanos()).put("matches", matches))
            if (!matches) captureAllowed.set(false)
            return matches
        }

        /** Bounded caller wait; native I/O is not cancellable. Watchdog owns fail-stop. */
        fun writeVerified(file: File, body: JSONObject, maximum: Int, exclusive: Boolean, until: Long): JSONObject {
            check(!persistenceUnconfirmed && ++writeAttempts <= 4)
            val bytes = body.toString().toByteArray(Charsets.UTF_8)
            check(bytes.size in 1..maximum)
            val task = FutureTask<JSONObject> {
                val beganWrite = SystemClock.elapsedRealtimeNanos()
                if (exclusive) check(file.createNewFile()) { "Outcome file already exists" }
                FileOutputStream(file, false).use { it.write(bytes) }
                val digest = MessageDigest.getInstance("SHA-256")
                var count = 0
                FileInputStream(file).use { input ->
                    val chunk = ByteArray(65_536)
                    while (true) {
                        val size = input.read(chunk)
                        if (size < 0) break
                        count += size; check(count <= maximum && count <= bytes.size)
                        digest.update(chunk, 0, size)
                    }
                }
                val expectedHash = MessageDigest.getInstance("SHA-256").digest(bytes)
                check(count == bytes.size && file.length() == count.toLong() && digest.digest().contentEquals(expectedHash))
                JSONObject().put("file", file.name).put("bytes", count)
                    .put("sha256", expectedHash.joinToString("") { "%02x".format(it.toInt() and 255) })
                    .put("writeReadbackClosed", true).put("powerLossDurabilityClaimed", false)
                    .put("writeStartedAtNanos", beganWrite).put("writeFinishedAtNanos", SystemClock.elapsedRealtimeNanos())
            }
            val writer = Thread(task, "MouseRgbaEvidence-$began-$writeAttempts").apply { isDaemon = true }
            try {
                check(until > SystemClock.elapsedRealtimeNanos())
                writer.start()
                val result = task.get((until - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(1), TimeUnit.NANOSECONDS)
                writer.join(((until - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(0) / 1_000_000L).coerceAtLeast(1))
                check(!writer.isAlive) { "Evidence writer termination unconfirmed" }
                return result
            } catch (failure: Throwable) {
                persistenceUnconfirmed = true; fatalCapture = true; task.cancel(true)
                if (failure is InterruptedException) Thread.currentThread().interrupt()
                throw failure
            }
        }

        fun persistTrace(until: Long): JSONObject {
            // Events are main-owned. Freeze serialization on that same thread;
            // this is metadata synchronization, not a presented-frame fence.
            val frozen = onMain(until) { JSONObject(trace.toString()) }
            return writeVerified(reportFile, frozen, 512 * 1024, false, until)
        }

        fun preserveOutcome(outcome: JSONObject, origin: String, until: Long) {
            if (!outcome.optBoolean("cleanupConfirmed", false)) fatalCapture = true
            val full = JSONObject(outcome.toString())
            val plan = checkNotNull(capturePlan)
            val guardEvidence = onMain(until) {
                val matchesNow = recordedCaptureGuard(plan)
                JSONObject().put("heldThroughOutcome", captureAllowed.get() && matchesNow)
                    .put("checks", JSONArray(captureGuardChecks.toString()))
                    .put("meaning", "Sequential main-thread ownership/focus/geometry checks; not image frames or presentation fences")
            }
            if (!guardEvidence.getBoolean("heldThroughOutcome")) fatalCapture = true
            if (full.optBoolean("cleanupConfirmed", false)) {
                check(full.optString("reportAuthority") == "stop_result" && full.optBoolean("workerTerminated", false) &&
                    full.optBoolean("safeToContinueUi", false) && !full.optBoolean("mustAbortInstrumentation", true) &&
                    full.optBoolean("workerReportWriteSucceeded", false))
            }
            full.optJSONObject("sourceDisplay")?.let { observed ->
                check(observed.getInt("id") == Display.DEFAULT_DISPLAY && observed.getInt("width") == plan.width &&
                    observed.getInt("height") == plan.height && observed.getInt("densityDpi") == plan.density &&
                    observed.getInt("rotation") == Surface.ROTATION_0)
            }
            val envelope = JSONObject().put("schema", "mouse-native-rgba-authoritative-stop-envelope/v1")
                .put("diagnosticOnly", true).put("fullAcceptance", false).put("originalMotionFailurePreserved", true)
                .put("outcomeOrigin", origin).put("captureBinding", JSONObject(plan.manifest.toString()))
                .put("captureGuard", guardEvidence)
                .put("authoritativeStop", full)
                .put("authorityRule", "The full stop result is authoritative; worker provisional sidecar alone never authorizes continuation")
            val pointer = writeVerified(stopFile, envelope, 2 * 1024 * 1024, true, until)
            authoritativeOutcomePersisted = true
            trace.put("rgbaObservation", JSONObject().put("authoritativeOutcome", pointer)
                .put("status", full.opt("status") ?: JSONObject.NULL).put("cleanupConfirmed", full.optBoolean("cleanupConfirmed", false))
                .put("workerProvisionalReportFile", full.opt("workerProvisionalReportFile") ?: JSONObject.NULL)
                .put("rawPixelReference", full.opt("pixelData") ?: JSONObject.NULL)
                .put("details", "Full immutable stop result and geometry binding are in authoritativeOutcome; counts/timestamps are diagnostic only"))
                .put("authoritativeCaptureOutcomeSaved", true)
                .put("captureGuardHeldThroughOutcome", guardEvidence.getBoolean("heldThroughOutcome"))
                .put("captureOutcomeSavedBeforeUiTransition", true)
            persistTrace(until)
            preUiCheckpointPersisted = true
            if (fatalCapture) throw NativeBlurRgbaCaptureCleanupUnconfirmed(deadline)
        }

        fun stopObservation(until: Long = workDeadline) {
            val current = observation ?: return
            check(!stopAttempted)
            stopAttempted = true
            val outcome = offMain(until) { current.stop() }
            observation = null
            preserveOutcome(outcome, "stop", until)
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
                            val plan = capturePlan
                            if (readOwner() == null || !ownedFocus() || !nativeVisible ||
                                !activity.getSystemService(WindowManager::class.java).isCrossWindowBlurEnabled ||
                                (plan != null && captureAllowed.get() && !recordedCaptureGuard(plan)))
                                captureAllowed.set(false)
                            main.postDelayed(this, 100)
                        }
                    }.also { main.post(it) }
                }
                check(await(1_500) { onMain { nativeVisible && ownedFocus() } }) { "Native windows did not become verified and visible" }
                capture("blur")
                check(workDeadline - SystemClock.elapsedRealtimeNanos() >= 21_000_000_000L) {
                    "Insufficient bounded RGBA observation, outcome persistence and IME budget"
                }
                val plan = onMain {
                    buildCapturePlan().also {
                        capturePlan = it
                        check(recordedCaptureGuard(it))
                        captureAllowed.set(true) // One arming only; subsequent invalidation is sticky.
                    }
                }
                trace.put("rgbaCaptureBinding", JSONObject(plan.manifest.toString()))
                    .put("permissionSerialization", "Single selected failure hook and activeProbe lease; legacy codec probe is not invoked")
                    .put("requestedObserverDurationMs", 8_000)
                captureAttempted = true
                data class StartDelivery(val observer: NativeBlurImageReaderObserver.Observation?, val failure: JSONObject?)
                val delivery = offMain(minOf(workDeadline - 10_000_000_000L, SystemClock.elapsedRealtimeNanos() + 9_000_000_000L)) {
                    try {
                        StartDelivery(NativeBlurImageReaderObserver.start(instrumentation, output, plan.patches, captureAllowed::get), null)
                    } catch (failure: NativeBlurImageReaderObserver.StartFailure) {
                        StartDelivery(null, JSONObject(failure.diagnostic.toString()))
                    }
                }
                if (delivery.observer != null) {
                    observation = delivery.observer
                    val stopAt = minOf(workDeadline - 10_000_000_000L, SystemClock.elapsedRealtimeNanos() + 8_000_000_000L)
                    trace.put("observationCallerStopDeadlineNanos", stopAt)
                    while (SystemClock.elapsedRealtimeNanos() < stopAt && captureAllowed.get()) SystemClock.sleep(50)
                    stopObservation(workDeadline - 6_000_000_000L)
                } else {
                    stopAttempted = true
                    preserveOutcome(checkNotNull(delivery.failure), "StartFailure", workDeadline - 6_000_000_000L)
                }
                check(authoritativeOutcomePersisted && preUiCheckpointPersisted)
                if (fatalCapture) throw NativeBlurRgbaCaptureCleanupUnconfirmed(deadline)
                check(captureAllowed.get()) { "Owner, focus, IME or geometry changed during RGBA observation" }
                captureAllowed.set(false) // Outcome was written/read back/closed before IME or cleanup.
                trace.put("captureEndedBeforeImeAtNanos", SystemClock.elapsedRealtimeNanos())
                snapshot("after-rgba-observation")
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
                if (observation != null && !stopAttempted) runCatching {
                    stopObservation(deadline - 750_000_000L)
                }.onFailure { fatalCapture = true; trace.put("observerStopErrorClass", it.javaClass.name) }
                if (captureAttempted && (!authoritativeOutcomePersisted || !preUiCheckpointPersisted)) fatalCapture = true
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
                    val cleanupUntil = deadline - 750_000_000L
                    val cleanup = FutureTask<Unit> {
                        if (!fatalCapture) try {
                            ownerHeartbeat?.let { main.removeCallbacks(it) }
                            controller?.close(); controller = null
                            GlassDiagnostics.setPauseForFixture(false)
                            cleanupFinished = true
                        } catch (failure: Throwable) { fatalCapture = true; throw failure }
                    }
                    try {
                        check(cleanupUntil > SystemClock.elapsedRealtimeNanos())
                        check(main.post(cleanup))
                        cleanup.get((cleanupUntil - SystemClock.elapsedRealtimeNanos()).coerceAtLeast(1), TimeUnit.NANOSECONDS)
                        cleanupSucceeded = cleanupFinished && !fatalCapture
                    } catch (failure: Throwable) {
                        fatalCapture = true
                        main.removeCallbacks(cleanup); cleanup.cancel(false)
                        trace.put("mainCleanupErrorClass", failure.javaClass.name)
                    }
                    trace.put("mainCleanupFinished", cleanupFinished).put("mainCleanupSucceeded", cleanupSucceeded)
                        .put("samplerUnpauseConfirmed", cleanupFinished)
                    if (!cleanupSucceeded) fatalCapture = true
                }
                trace.put("finishedAtNanos", SystemClock.elapsedRealtimeNanos()).put("finishReason", finishReason)
                    .put("callbackFailureClass", callbackFailure ?: JSONObject.NULL)
                    .put("captureCleanupConfirmed", !fatalCapture).put("safeToContinueUi", !fatalCapture)
                    .put("mustAbortInstrumentation", fatalCapture)
                    .put("oldSamplerUnpauseDeferredToProcessExit", !trace.optBoolean("samplerUnpauseConfirmed", false))
                if (!persistenceUnconfirmed) {
                    try {
                        persistTrace(deadline - 250_000_000L)
                        finalTracePersisted = true
                    } catch (failure: Throwable) {
                        fatalCapture = true
                        trace.put("finalTracePersistenceErrorClass", failure.javaClass.name)
                    }
                } else fatalCapture = true
                if (fatalCapture) throw NativeBlurRgbaCaptureCleanupUnconfirmed(deadline)
            }
        }
    }
}
