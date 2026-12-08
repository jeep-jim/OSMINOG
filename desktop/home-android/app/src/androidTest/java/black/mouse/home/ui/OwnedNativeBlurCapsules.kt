package black.mouse.home.ui

import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.annotation.MainThread
import androidx.annotation.RequiresApi
import androidx.annotation.StyleRes
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoView
import java.util.function.Consumer

/**
 * FAILURE-ONLY INSTRUMENTATION PROTOTYPE. No production call site.
 * Compilation and native behavior are established by the actual probe run.
 * Instantiate only after SDK_INT >= 31 and after the Activity decor is attached.
 * This manages owned child windows only. It never moves/releases a GeckoView,
 * changes its backend, captures page pixels, or reports GlassDiagnostics samples.
 */
@MainThread
@RequiresApi(31)
internal class OwnedNativeBlurCapsules(
    private val activity: FragmentActivity,
    @StyleRes private val theme: Int,
    /**
     * Return null unless public, enabled, accountReady, !startupLocked, !overview,
     * !fullscreen, no covering app sheet, and the visible open session is current.
     * Do NOT put Activity.hasWindowFocus in this provider: focus is checked below.
     * The host must also call revokeBeforeOwnerChange BEFORE sensitive mutations.
     */
    private val readOwner: () -> Owner?,
    /** One actual address-region foreground shared by START/ADDRESS/END. */
    private val readPaint: (Owner, Region) -> Paint?,
    private val createContent: (Slot, Window, Actions) -> Content,
    /** Keep main-window layout placeholders; move visibility, not page ownership. */
    private val onNativeVisible: (Boolean) -> Unit,
    /** Render the existing readable theme material; do not call it live glass. */
    private val onFallback: (Reason) -> Unit,
    /** Fresh owner/geometry must be supplied by the host, never replayed here. */
    private val onFreshLayoutNeeded: () -> Unit,
    /** Invoked only after the parent really regains focus, with owner rechecked. */
    private val restorePageFocus: (Owner) -> Unit,
) : DefaultLifecycleObserver, AutoCloseable {
    enum class Slot { START, ADDRESS, END, PLAYER }
    enum class Region { ADDRESS, PLAYER }
    enum class Reason { OWNER, LIFECYCLE, FOCUS, BLUR_DISABLED, GEOMETRY, SETUP, CLOSED }

    class Owner(
        val profileKey: String,
        val windowId: String,
        val documentEpoch: Long,
        val session: GeckoSession,
        val sourceView: GeckoView,
    ) {
        fun sameAs(other: Owner): Boolean = profileKey == other.profileKey &&
            windowId == other.windowId && documentEpoch == other.documentEpoch &&
            session === other.session && sourceView === other.sourceView
    }

    /** Integer physical pixels in the Activity WINDOW, not child or screen space. */
    data class Shape(val slot: Slot, val bounds: Rect, val cornerRadiusPx: Float, val blurRadiusPx: Int)

    /** tintRgb receives exactly 10% alpha here; content must not paint it again. */
    data class Paint(val tintRgb: Int, val foregroundArgb: Int)

    interface Content {
        val view: View
        /** Pure rendering update; keep URL/editor/media state in the parent owner. */
        fun render(paint: Paint, editing: Boolean)
        /** ADDRESS only, after its actual Window gains focus and geometry matches. */
        fun onEditorWindowFocused() {}
        /** Clear this child editor's focus; never request page focus here. */
        fun clearEditorFocus() {}
        fun dispose()
    }

    interface Actions {
        /** Required for clicks, accessibility actions, IME submit and media actions. */
        fun runIfOwned(action: () -> Unit): Boolean
        /** Call for a field tap/focus request, not any tap in the address capsule. */
        fun beginEditing(): Boolean
        fun finishEditing()
    }

    private enum class Focus { PARENT, TO_EDITOR, EDITOR, TO_PARENT }
    private val main = Handler(Looper.getMainLooper())
    private val parentDecor = activity.window.decorView
    private val parentObserver = parentDecor.viewTreeObserver
    private val wm = activity.getSystemService(WindowManager::class.java)
    private val panels = linkedMapOf<Slot, Panel>()
    private var owner: Owner? = null
    private var parentToken: IBinder? = null
    private var focus = Focus.PARENT
    private var closed = false
    private var visible = false
    private var mutating = false
    private var editorFocusDelivered = false
    private var restoreRequested = false
    private var initialized = false
    private var lifecycleListening = false
    private var parentFocusListening = false
    private var parentAttachListening = false
    private var parentLayoutListening = false
    private var blurListening = false
    private var generation = 0L
    private var deadlineArmed = false
    private var awaitingFreshGeometry = false
    private var freshLayoutPosted = false

    // Registration can synchronously call onResume. Never invoke the host while
    // its constructor call has not returned and its manager field is unset.
    private val deliverFreshLayout = Runnable {
        freshLayoutPosted = false
        if (initialized && !closed) onFreshLayoutNeeded()
    }

    // This bounds a UI handoff/first layout, never grants ownership or measures FPS.
    private val deadline = Runnable {
        deadlineArmed = false
        if (!closed && owner != null) revoke(if (focus == Focus.TO_EDITOR || focus == Focus.TO_PARENT)
            Reason.FOCUS else Reason.GEOMETRY)
    }
    private val settleFocus = Runnable { if (!closed && owner != null) checkFocus() }
    private val blurListener = Consumer<Boolean> { enabled ->
        if (!closed) {
            if (initialized && !enabled) revoke(Reason.BLUR_DISABLED)
            else postFreshLayout()
        }
    }
    private val parentFocusListener = ViewTreeObserver.OnWindowFocusChangeListener {
        if (!closed) {
            if (owner == null) {
                if (parentDecor.hasWindowFocus()) postFreshLayout()
            } else {
                // Do not authorize any work in the parent-loss/child-gain gap.
                if (!focusedByOwner()) suspendPresentation()
                main.removeCallbacks(settleFocus)
                main.post(settleFocus)
            }
        }
    }
    private val parentAttachListener = object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) = Unit
        override fun onViewDetachedFromWindow(v: View) { close() }
    }
    private val parentLayoutListener = View.OnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob ->
        if (!mutating && owner != null && (l != ol || t != ot || r != or || b != ob)) {
            requestFreshGeometry()
        }
    }

    init {
        checkMain()
        check(parentDecor.isAttachedToWindow && parentDecor.windowToken != null)
        try {
            // Mark attempts before registration: an API may register and then
            // throw. Removing an unregistered listener is still an independent
            // cleanup attempt; any error is suppressed onto the setup error.
            lifecycleListening = true
            activity.lifecycle.addObserver(this)
            check(!closed)
            parentFocusListening = true
            parentObserver.addOnWindowFocusChangeListener(parentFocusListener)
            parentAttachListening = true
            parentDecor.addOnAttachStateChangeListener(parentAttachListener)
            parentLayoutListening = true
            parentDecor.addOnLayoutChangeListener(parentLayoutListener)
            blurListening = true
            wm.addCrossWindowBlurEnabledListener(activity.mainExecutor, blurListener)
            initialized = true
        } catch (error: RuntimeException) {
            closed = true
            initialized = false
            val cleanup = Cleanup(error)
            cancelCallbacks(cleanup)
            removeListeners(cleanup)
            cleanup.throwIfFailed()
        }
    }

    /**
     * Host calls with each measured geometry/state change. The original main UI
     * remains until every child has an exact post-layout position/size match.
     */
    fun update(expected: Owner, shapes: List<Shape>) {
        checkMain()
        if (closed) return
        if (!baseValid(expected)) { revoke(Reason.OWNER); return }
        if (!wm.isCrossWindowBlurEnabled) { revoke(Reason.BLUR_DISABLED); return }
        if (!focusedByOwner() && focus != Focus.TO_EDITOR && focus != Focus.TO_PARENT) {
            revoke(Reason.FOCUS); return
        }
        val copied = shapes.map { it.copy(bounds = Rect(it.bounds)) }
        if (!validShapes(copied)) { revoke(Reason.GEOMETRY); return }
        val old = owner
        if (old != null && !old.sameAs(expected)) revoke(Reason.OWNER)
        if (owner == null) {
            // A new owner can start only from actual parent focus.
            if (!parentDecor.hasWindowFocus()) { onFallback(Reason.FOCUS); return }
            owner = expected
            parentToken = parentDecor.windowToken
            focus = Focus.PARENT
            generation++
        }
        if (!parentTokenMatches()) { revoke(Reason.OWNER); return }
        val freshGeometry = awaitingFreshGeometry
        awaitingFreshGeometry = false
        if (!freshGeometry && copied.size == panels.size && copied.all { panels[it.slot]?.shape == it }) {
            refreshPaint()
            return
        }
        mutating = true
        try {
            suspendPresentation()
            val wanted = copied.map { it.slot }.toSet()
            panels.keys.filter { it !in wanted }.toList().forEach { panels.remove(it)?.dispose() }
            for (shape in copied) {
                val panel = panels[shape.slot] ?: Panel(shape, generation).also {
                    panels[shape.slot] = it
                    it.dialog.show()
                }
                panel.shape = shape
                panel.verified = false
                panel.applyGeometryAndFocus()
                panel.dialog.window!!.decorView.requestLayout()
            }
            armDeadline()
        } catch (error: RuntimeException) {
            val cleanup = Cleanup(error)
            cleanup.attempt { revoke(Reason.SETUP) }
            // No silent retry on BadToken, invalid listener or content setup.
            cleanup.throwIfFailed()
        } finally { mutating = false }
    }

    /** Mandatory BEFORE private/secure/profile/tab/document/session/hide changes. */
    fun revokeBeforeOwnerChange() { checkMain(); revoke(Reason.OWNER) }

    /** An actual new ink decision does not move/recreate/revalidate the windows. */
    fun refreshPaint() {
        checkMain()
        if (visible) renderCurrentPaint() else presentIfReady()
    }

    /** Never true for a requested/pending focus transfer or an unrelated window. */
    fun ownsEditorFocus(expected: Owner): Boolean = !closed && owner?.sameAs(expected) == true &&
        baseValid(expected) && parentTokenMatches() && !awaitingFreshGeometry && focus == Focus.EDITOR &&
        panels[Slot.ADDRESS]?.let { it.verified && it.dialog.window!!.decorView.hasWindowFocus() } == true

    override fun onPause(owner: LifecycleOwner) { if (initialized && !closed) revoke(Reason.LIFECYCLE) }
    override fun onResume(owner: LifecycleOwner) { postFreshLayout() }
    override fun onDestroy(owner: LifecycleOwner) { close() }

    override fun close() {
        checkMain()
        if (closed) return
        val wasInitialized = initialized
        closed = true
        initialized = false
        val cleanup = Cleanup()
        // Lifecycle cancellation during setup must not call an uninitialized host.
        if (wasInitialized) cleanup.attempt { revoke(Reason.CLOSED) }
        else cancelCallbacks(cleanup)
        removeListeners(cleanup)
        cleanup.throwIfFailed()
    }

    private fun removeListeners(cleanup: Cleanup) {
        if (blurListening) {
            blurListening = false
            cleanup.attempt { wm.removeCrossWindowBlurEnabledListener(blurListener) }
        }
        if (parentLayoutListening) {
            parentLayoutListening = false
            cleanup.attempt { parentDecor.removeOnLayoutChangeListener(parentLayoutListener) }
        }
        if (parentAttachListening) {
            parentAttachListening = false
            cleanup.attempt { parentDecor.removeOnAttachStateChangeListener(parentAttachListener) }
        }
        if (parentFocusListening) {
            parentFocusListening = false
            cleanup.attempt {
                if (parentObserver.isAlive) parentObserver.removeOnWindowFocusChangeListener(parentFocusListener)
            }
        }
        if (lifecycleListening) {
            lifecycleListening = false
            cleanup.attempt { activity.lifecycle.removeObserver(this) }
        }
    }

    private fun baseValid(expected: Owner): Boolean {
        val current = readOwner() ?: return false
        return !closed && !activity.isFinishing && !activity.isDestroyed &&
            activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) &&
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0 &&
            parentDecor.isAttachedToWindow && parentDecor.windowToken != null &&
            expected.sameAs(current) && expected.session.isOpen &&
            expected.sourceView.isAttachedToWindow && expected.sourceView.isShown &&
            expected.sourceView.session === expected.session
    }

    private fun parentTokenMatches(): Boolean = parentToken != null && parentToken === parentDecor.windowToken
    private fun focusedByOwner(): Boolean = parentDecor.hasWindowFocus() ||
        (focus == Focus.EDITOR && panels[Slot.ADDRESS]?.dialog?.window?.decorView?.hasWindowFocus() == true)

    private fun validShapes(shapes: List<Shape>): Boolean {
        val slots = shapes.map { it.slot }
        if (slots.size !in 2..4 || slots.toSet().size != slots.size ||
            Slot.ADDRESS !in slots || Slot.END !in slots) return false
        val parentBounds = Rect(0, 0, parentDecor.width, parentDecor.height)
        for ((i, shape) in shapes.withIndex()) {
            if (shape.bounds.isEmpty || !parentBounds.contains(shape.bounds) ||
                !shape.cornerRadiusPx.isFinite() || shape.cornerRadiusPx <= 0f ||
                shape.cornerRadiusPx > minOf(shape.bounds.width(), shape.bounds.height()) / 2f ||
                shape.blurRadiusPx <= 0) return false
            if (shapes.drop(i + 1).any { Rect.intersects(shape.bounds, it.bounds) }) return false
        }
        return true
    }

    private fun checkFocus() {
        val current = owner ?: return
        if (!baseValid(current) || !parentTokenMatches()) { revoke(Reason.OWNER); return }
        val editorFocused = panels[Slot.ADDRESS]?.dialog?.window?.decorView?.hasWindowFocus() == true
        when {
            editorFocused && (focus == Focus.TO_EDITOR || focus == Focus.EDITOR) -> {
                focus = Focus.EDITOR
                presentIfReady()
            }
            parentDecor.hasWindowFocus() && focus != Focus.TO_EDITOR -> {
                if (focus == Focus.EDITOR) endEditing(restore = false)
                focus = Focus.PARENT
                presentIfReady()
                if (restoreRequested && baseValid(current)) {
                    restoreRequested = false
                    restorePageFocus(current)
                }
            }
            focus == Focus.TO_EDITOR || focus == Focus.TO_PARENT -> suspendPresentation()
            else -> revoke(Reason.FOCUS)
        }
    }

    private fun beginEditing(panel: Panel): Boolean {
        if (panel.shape.slot != Slot.ADDRESS || !canAct(panel)) return false
        if (focus == Focus.EDITOR) return true
        focus = Focus.TO_EDITOR
        editorFocusDelivered = false
        suspendPresentation()
        panel.applyGeometryAndFocus()
        armDeadline()
        return true
    }

    private fun endEditing(restore: Boolean = true) {
        val current = owner ?: return
        if (!baseValid(current)) { revoke(Reason.OWNER); return }
        val panel = panels[Slot.ADDRESS] ?: return
        suspendPresentation()
        focus = Focus.TO_PARENT
        editorFocusDelivered = false
        restoreRequested = restore
        panel.content.clearEditorFocus()
        hideOwnedIme(panel)
        panel.applyGeometryAndFocus()
        armDeadline()
        main.removeCallbacks(settleFocus)
        main.post(settleFocus)
    }

    private fun presentIfReady() {
        val current = owner ?: return
        if (mutating || awaitingFreshGeometry || panels.isEmpty() || panels.values.any { !it.verified }) return
        if (!baseValid(current) || !parentTokenMatches()) { revoke(Reason.OWNER); return }
        if (!wm.isCrossWindowBlurEnabled) { revoke(Reason.BLUR_DISABLED); return }
        if (!focusedByOwner() || focus == Focus.TO_EDITOR || focus == Focus.TO_PARENT) return
        if (visible) return // Pre-draw checks must not cause an endless redraw loop.
        if (!renderCurrentPaint()) return
        cancelDeadline()
        setVisible(true)
        if (focus == Focus.EDITOR && !editorFocusDelivered) {
            editorFocusDelivered = true
            panels[Slot.ADDRESS]!!.content.onEditorWindowFocused()
        }
    }

    private fun renderCurrentPaint(): Boolean {
        val current = owner ?: return false
        if (!baseValid(current) || !parentTokenMatches()) { revoke(Reason.OWNER); return false }
        if (!wm.isCrossWindowBlurEnabled) { revoke(Reason.BLUR_DISABLED); return false }
        if (!focusedByOwner()) { revoke(Reason.FOCUS); return false }
        // Query each region once, so all three address forms receive one decision.
        val addressPaint = readPaint(current, Region.ADDRESS) ?: run { revoke(Reason.OWNER); return false }
        val playerPaint = if (Slot.PLAYER in panels) readPaint(current, Region.PLAYER) else null
        if (Slot.PLAYER in panels && playerPaint == null) { revoke(Reason.OWNER); return false }
        for ((slot, panel) in panels) panel.present(if (slot == Slot.PLAYER) playerPaint!! else addressPaint)
        return true
    }

    private fun canAct(panel: Panel): Boolean {
        val current = owner ?: return false
        // Stale callbacks must not tear down a newer owner's valid windows.
        if (!visible || panel.generation != generation || panels[panel.shape.slot] !== panel) return false
        if (!panel.matchesActualGeometry()) { requestFreshGeometry(); return false }
        val ok = panel.verified && baseValid(current) && parentTokenMatches() && focusedByOwner() &&
            wm.isCrossWindowBlurEnabled
        if (!ok && !closed) revoke(Reason.OWNER)
        return ok
    }

    private fun suspendPresentation() {
        val cleanup = Cleanup()
        panels.values.forEach { panel -> cleanup.attempt { panel.suspendVisuals() } }
        cleanup.attempt { setVisible(false) }
        cleanup.throwIfFailed()
    }

    private fun requestFreshGeometry() {
        val current = owner ?: return
        if (!baseValid(current)) { revoke(Reason.OWNER); return }
        if (awaitingFreshGeometry) return
        awaitingFreshGeometry = true
        panels.values.forEach { it.verified = false }
        // Keep the ADDRESS window/input connection alive across IME/parent resize.
        suspendPresentation()
        armDeadline()
        postFreshLayout()
    }

    private fun revoke(reason: Reason) {
        owner = null
        parentToken = null
        generation++
        focus = Focus.PARENT
        restoreRequested = false
        editorFocusDelivered = false
        awaitingFreshGeometry = false
        val previous = panels.values.toList()
        panels.clear()
        val cleanup = Cleanup()
        cancelCallbacks(cleanup)
        // First revoke all windows, before disposing callbacks/content one by one.
        previous.forEach { panel -> cleanup.attempt { panel.seal() } }
        previous.forEach { panel -> cleanup.attempt { panel.dispose() } }
        cleanup.attempt { setVisible(false) }
        cleanup.attempt { onFallback(reason) }
        cleanup.throwIfFailed()
    }

    private fun setVisible(value: Boolean) {
        if (visible != value) { visible = value; onNativeVisible(value) }
    }

    private fun armDeadline() {
        if (!deadlineArmed) { deadlineArmed = true; main.postDelayed(deadline, 1_000L) }
    }
    private fun cancelDeadline() { main.removeCallbacks(deadline); deadlineArmed = false }
    private fun postFreshLayout() {
        if (closed || freshLayoutPosted) return
        freshLayoutPosted = true
        if (!main.post(deliverFreshLayout)) freshLayoutPosted = false
    }
    private fun cancelCallbacks(cleanup: Cleanup) {
        deadlineArmed = false
        freshLayoutPosted = false
        cleanup.attempt { main.removeCallbacks(deadline) }
        cleanup.attempt { main.removeCallbacks(settleFocus) }
        cleanup.attempt { main.removeCallbacks(deliverFreshLayout) }
    }
    private fun hideOwnedIme(panel: Panel) {
        val token = panel.dialog.window?.decorView?.windowToken ?: return
        activity.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(token, 0)
    }
    private fun checkMain() = check(Looper.myLooper() === Looper.getMainLooper())

    /** Preserve the first Java failure without skipping unrelated cleanup. */
    private class Cleanup(initial: RuntimeException? = null) {
        private var first = initial
        fun attempt(action: () -> Unit) {
            try { action() } catch (error: RuntimeException) {
                val previous = first
                if (previous == null) first = error
                else if (previous !== error) previous.addSuppressed(error)
            }
        }
        fun throwIfFailed() { first?.let { throw it } }
    }

    private inner class Panel(var shape: Shape, val generation: Long) {
        var verified = false
        var disposed = false
        private val background = GradientDrawable().apply { setColor(Color.TRANSPARENT) }
        private var appliedPaint: Paint? = null
        private var appliedEditing: Boolean? = null
        private var appliedRadius = 0
        private var tintVisible = false
        private var contentAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        val dialog = object : ComponentDialog(activity, theme) {
            override fun onWindowFocusChanged(hasFocus: Boolean) {
                super.onWindowFocusChanged(hasFocus)
                if (!disposed && panels[shape.slot] === this@Panel) {
                    if (!focusedByOwner()) suspendPresentation()
                    main.removeCallbacks(settleFocus)
                    main.post(settleFocus)
                }
            }
            override fun dispatchTouchEvent(event: MotionEvent): Boolean =
                if (canAct(this@Panel)) super.dispatchTouchEvent(event) else true
        }
        val content: Content
        private val preDraw = ViewTreeObserver.OnPreDrawListener {
            if (!disposed && panels[shape.slot] === this) {
                val current = owner
                if (current == null || !baseValid(current) || !parentTokenMatches()) revoke(Reason.OWNER)
                else if (!awaitingFreshGeometry && !mutating) {
                    if (matchesActualGeometry()) { verified = true; presentIfReady() }
                    else if (verified) requestFreshGeometry()
                    // An expected new layout can take another traversal. Keep it
                    // unverified/invisible until an exact match or the deadline.
                }
            }
            true
        }

        init {
            dialog.setOwnerActivity(activity)
            dialog.setCanceledOnTouchOutside(false)
            dialog.onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (!disposed && panels[Slot.ADDRESS] === this@Panel) endEditing()
                }
            })
            val window = dialog.window!!
            window.requestFeature(Window.FEATURE_NO_TITLE)
            window.setContainer(activity.window)
            window.setType(WindowManager.LayoutParams.TYPE_APPLICATION_PANEL)
            window.setDecorFitsSystemWindows(false)
            // PhoneWindow can skip installing a pre-decor background on a
            // contained window. Create decor first, then set the real outline.
            val decor = window.decorView
            window.setBackgroundDrawable(background)
            decor.setPadding(0, 0, 0, 0)
            decor.elevation = 0f
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND or
                WindowManager.LayoutParams.FLAG_BLUR_BEHIND or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN)
            content = createContent(shape.slot, window, object : Actions {
                override fun runIfOwned(action: () -> Unit): Boolean {
                    if (!canAct(this@Panel)) return false
                    action()
                    owner?.let { if (!baseValid(it)) revoke(Reason.OWNER) }
                    return true
                }
                override fun beginEditing(): Boolean = this@OwnedNativeBlurCapsules.beginEditing(this@Panel)
                override fun finishEditing() { if (canAct(this@Panel)) endEditing() }
            })
            check(content.view.parent == null)
            dialog.setContentView(content.view, ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            contentAccessibility = content.view.importantForAccessibility
            content.view.alpha = 0f
            content.view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
            applyGeometryAndFocus()
            window.decorView.viewTreeObserver.addOnPreDrawListener(preDraw)
        }

        fun applyGeometryAndFocus() {
            val window = dialog.window!!
            val editing = shape.slot == Slot.ADDRESS && (focus == Focus.TO_EDITOR || focus == Focus.EDITOR)
            val lp = window.attributes
            lp.token = parentToken
            lp.type = WindowManager.LayoutParams.TYPE_APPLICATION_PANEL
            lp.gravity = Gravity.TOP or Gravity.LEFT
            lp.x = shape.bounds.left; lp.y = shape.bounds.top
            lp.width = shape.bounds.width(); lp.height = shape.bounds.height()
            lp.horizontalMargin = 0f; lp.verticalMargin = 0f
            lp.dimAmount = 0f; lp.windowAnimations = 0
            lp.setFitInsetsTypes(0)
            // Host recomputes bounds from real IME insets; do not let WMS pan them.
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING or
                WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED
            val cleared = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM or
                WindowManager.LayoutParams.FLAG_DIM_BEHIND or WindowManager.LayoutParams.FLAG_BLUR_BEHIND or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            lp.flags = (lp.flags and cleared.inv()) or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
            if (!editing) lp.flags = lp.flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM
            window.attributes = lp
            if (background.cornerRadius != shape.cornerRadiusPx) background.cornerRadius = shape.cornerRadiusPx
        }

        fun matchesActualGeometry(): Boolean {
            val decor = dialog.window!!.decorView
            if (!decor.isAttachedToWindow || decor.width != shape.bounds.width() ||
                decor.height != shape.bounds.height()) return false
            val parentOrigin = IntArray(2); parentDecor.getLocationOnScreen(parentOrigin)
            val origin = IntArray(2); decor.getLocationOnScreen(origin)
            return origin[0] == parentOrigin[0] + shape.bounds.left &&
                origin[1] == parentOrigin[1] + shape.bounds.top
        }

        fun present(paint: Paint) {
            val window = dialog.window!!
            val editing = shape.slot == Slot.ADDRESS && focus == Focus.EDITOR
            if (!tintVisible || appliedPaint?.tintRgb != paint.tintRgb) {
                background.setColor((paint.tintRgb and 0x00ffffff) or (26 shl 24))
                tintVisible = true
            }
            if (appliedRadius != shape.blurRadiusPx) {
                window.setBackgroundBlurRadius(shape.blurRadiusPx)
                appliedRadius = shape.blurRadiusPx
            }
            if (window.attributes.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE != 0)
                window.clearFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
            if (appliedPaint != paint || appliedEditing != editing) {
                content.render(paint, editing)
                appliedPaint = paint; appliedEditing = editing
            }
            if (content.view.alpha != 1f) content.view.alpha = 1f
            if (content.view.importantForAccessibility != contentAccessibility)
                content.view.importantForAccessibility = contentAccessibility
        }

        fun suspendVisuals() {
            val window = dialog.window!!
            val cleanup = Cleanup()
            cleanup.attempt {
                if (appliedRadius != 0) { window.setBackgroundBlurRadius(0); appliedRadius = 0 }
            }
            cleanup.attempt {
                if (tintVisible) { background.setColor(Color.TRANSPARENT); tintVisible = false }
            }
            // INVISIBLE clears non-root View focus. Alpha preserves an editor's
            // input connection during a bounded geometry update; input callbacks
            // still require runIfOwned, even IME/onValueChange and accessibility.
            cleanup.attempt { if (content.view.alpha != 0f) content.view.alpha = 0f }
            cleanup.attempt {
                if (content.view.importantForAccessibility != View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS)
                    content.view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            }
            // Only the unverified/negotiating/revoked state is not touchable.
            cleanup.attempt {
                if (window.attributes.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE == 0)
                    window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
            }
            cleanup.throwIfFailed()
        }

        fun seal() {
            val cleanup = Cleanup()
            cleanup.attempt { dialog.window!!.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }
            cleanup.attempt { suspendVisuals() }
            cleanup.throwIfFailed()
        }

        fun dispose() {
            if (disposed) return
            disposed = true
            val cleanup = Cleanup()
            cleanup.attempt { seal() }
            cleanup.attempt {
                val observer = dialog.window!!.decorView.viewTreeObserver
                if (observer.isAlive) observer.removeOnPreDrawListener(preDraw)
            }
            if (shape.slot == Slot.ADDRESS) {
                cleanup.attempt { content.clearEditorFocus() }
                cleanup.attempt { hideOwnedIme(this) }
            }
            cleanup.attempt { dialog.dismiss() }
            cleanup.attempt { content.dispose() }
            cleanup.throwIfFailed()
        }
    }
}
