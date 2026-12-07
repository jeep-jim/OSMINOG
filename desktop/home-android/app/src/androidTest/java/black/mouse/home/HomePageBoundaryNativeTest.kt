package black.mouse.home

import android.content.Intent
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.StaleObjectException
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import black.mouse.home.model.HomeUrls
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.BufferedInputStream
import java.io.EOFException
import java.io.File
import java.io.IOException
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URLDecoder
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Owned HTTP fixtures report their own DOM geometry and click events. The
 * runner only taps/swipes through Android; it never injects styles or scripts.
 */
@RunWith(AndroidJUnit4::class)
class HomePageBoundaryNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private var lastControlObservation: JSONObject? = null
    private var lastNavigationObservation: JSONObject? = null
    private var lastTapObservation: JSONObject? = null
    private val controlTapDiagnostics = JSONArray()
    private var tapObservationCount = 0
    private val issuedFixtureUrls = mutableSetOf<String>()
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun <T> onMain(block: () -> T): T {
        val result = AtomicReference<T>()
        instrumentation.runOnMainSync { result.set(block()) }
        return result.get()
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 30000
        while (SystemClock.elapsedRealtime() < deadline && !condition()) SystemClock.sleep(100)
        assertTrue(message, condition())
    }
    private fun array(r: Rect) = JSONArray(listOf(r.left, r.top, r.right, r.bottom))
    private fun rect(a: JSONArray) = Rect(a.getInt(0), a.getInt(1), a.getInt(2), a.getInt(3))
    private fun action(tag: String) = HomeNativeNavigation.action(device, tag)
    private fun inputContextCurrent(profile: String): Boolean = onMain {
        val active = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()
        active === activity && activity.home.profileKey == profile && !activity.home.privateMode &&
            activity.accountReady && !activity.startupLocked && activity.controller.ready && activity.hasWindowFocus() &&
            !activity.isDestroyed && !activity.isFinishing &&
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
    }
    private fun open(url: String, profile: String) {
        val configuration = Configurator.getInstance()
        val previousIdleTimeout = configuration.waitForIdleTimeout
        // UiAutomator 2.3.0 waits for idle before every lookup/property/action.
        // Those separate 10s waits bypass our shared deadline. This helper owns
        // readiness through fresh nodes and two real stable IME/bar samples.
        try {
            configuration.setWaitForIdleTimeout(0L)
            openWithinDeadline(url, profile, previousIdleTimeout)
        } finally {
            configuration.setWaitForIdleTimeout(previousIdleTimeout)
        }
    }
    private fun openWithinDeadline(url: String, profile: String, previousIdleTimeout: Long) {
        val started = SystemClock.elapsedRealtime()
        val deadline = started + 15000
        val phases = JSONArray()
        val readySamples = JSONArray()
        val observation = JSONObject().put("expectedUrl", url).put("tapAttempted", false)
            .put("startedAtElapsedRealtime", started).put("deadlineElapsedRealtime", deadline)
            .put("previousImplicitIdleTimeoutMs", previousIdleTimeout).put("implicitIdleTimeoutMs", 0)
            .put("phases", phases).put("lastReadySamples", readySamples)
        lastNavigationObservation = observation
        fun <T> measured(name: String, operation: () -> T): T {
            val before = SystemClock.elapsedRealtime()
            assertTrue("The input deadline must own $name", before < deadline)
            try { return operation() } finally {
                val after = SystemClock.elapsedRealtime()
                if (phases.length() >= 128) phases.remove(0)
                phases.put(JSONObject().put("operation", name).put("startedAfterMs", before - started)
                    .put("elapsedMs", after - before).put("remainingMs", deadline - after))
            }
        }
        assertTrue("Navigation must remain in the owned fixture", inputContextCurrent(profile) && url in issuedFixtureUrls)
        val field = measured("address lookup") {
            HomeNativeNavigation.action(device, "home_address", (deadline - SystemClock.elapsedRealtime()).coerceAtLeast(0))
        }
        assertTrue("The input deadline must own the address tap", SystemClock.elapsedRealtime() < deadline)
        measured("address focus tap") { field.click() }
        val editor = measured("initial editor lookup") {
            if (field.className == "android.widget.EditText") field else
                requireNotNull(field.findObject(By.pkg(context.packageName).clazz("android.widget.EditText")))
        }
        assertTrue("The input deadline must own the address replacement", SystemClock.elapsedRealtime() < deadline)
        measured("address replacement") { editor.text = url }
        var previous: List<Int>? = null
        while (SystemClock.elapsedRealtime() < deadline) {
            measured("fresh accessibility tree") { freshTree() }
            var readyGo: UiObject2? = null
            var readyBounds: Rect? = null
            try {
                val editorNow = measured("current editor lookup") {
                    val current = device.findObjects(By.pkg(context.packageName).res("home_address")).singleOrNull()
                    if (current?.className == "android.widget.EditText") current else
                        current?.findObject(By.pkg(context.packageName).clazz("android.widget.EditText"))
                }
                val bar = measured("address bar bounds") {
                    device.findObjects(By.pkg(context.packageName).res("home_address_bar")).singleOrNull()?.visibleBounds ?: Rect()
                }
                val go = measured("Go lookup") { device.findObjects(By.pkg(context.packageName).res("home_reload")).singleOrNull() }
                val goBounds = measured("Go bounds") { go?.visibleBounds ?: Rect() }
                val ime = measured("actual IME geometry") { onMain {
                    val root = activity.window.decorView
                    val origin = IntArray(2); root.getLocationOnScreen(origin)
                    val insets = ViewCompat.getRootWindowInsets(root)
                    val bottom = insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
                    intArrayOf(if (insets?.isVisible(WindowInsetsCompat.Type.ime()) == true) 1 else 0,
                        bottom, origin[1] + root.height - bottom, if (activity.hasWindowFocus()) 1 else 0)
                } }
                val exactText = measured("editor text") { editorNow?.text == url }
                val focused = measured("editor focus") { editorNow?.isFocused == true }
                val openAction = measured("Open action") { go != null && go.isEnabled && go.isClickable && go.findObject(By.desc("Open")) != null }
                val owned = measured("fixture ownership") { inputContextCurrent(profile) }
                val ready = owned && ime[0] == 1 && ime[1] > 0 && ime[3] == 1 && exactText && focused && openAction &&
                    !bar.isEmpty && !goBounds.isEmpty && bar.contains(goBounds) && abs(bar.bottom - ime[2]) <= 1
                val geometrySample = listOf(ime[1], ime[2], bar.left, bar.top, bar.right, bar.bottom,
                    goBounds.left, goBounds.top, goBounds.right, goBounds.bottom)
                val stable = ready && previous == geometrySample
                observation.put("observedAtElapsedRealtime", SystemClock.elapsedRealtime()).put("sameFixtureState", owned)
                    .put("editorMatches", exactText).put("editorFocused", focused).put("openAction", openAction)
                    .put("imeVisible", ime[0] == 1).put("imeBottom", ime[1]).put("imeTop", ime[2]).put("windowFocused", ime[3] == 1)
                    .put("addressBarBounds", array(bar)).put("goBounds", array(goBounds))
                    .put("consecutiveStableSamples", if (stable) 2 else if (ready) 1 else 0).put("tapAttempted", false)
                previous = if (ready) geometrySample else null
                if (ready) {
                    if (readySamples.length() >= 2) readySamples.remove(0)
                    readySamples.put(JSONObject().put("observedAtElapsedRealtime", SystemClock.elapsedRealtime())
                        .put("geometry", JSONArray(geometrySample)))
                } else while (readySamples.length() > 0) readySamples.remove(0)
                if (stable) { readyGo = go; readyBounds = goBounds }
            } catch (stale: StaleObjectException) {
                previous = null
                while (readySamples.length() > 0) readySamples.remove(0)
                observation.put("tapAttempted", false).put("consecutiveStableSamples", 0)
                    .put("observationError", stale.javaClass.name)
            }
            val submit = readyGo
            val submitBounds = readyBounds
            if (submit != null) {
                assertTrue("The single Go must retain its observed bounds and owned context", measured("Go revalidation") {
                    submit.visibleBounds == submitBounds && submit.isEnabled && submit.isClickable &&
                        submit.findObject(By.desc("Open")) != null && inputContextCurrent(profile)
                })
                assertTrue("The input deadline must own the single stable Go tap", SystemClock.elapsedRealtime() < deadline)
                // This is the only submit; a gesture failure never retries navigation.
                measured("single Go tap") {
                    observation.put("tapAttempted", true).put("tapAtElapsedRealtime", SystemClock.elapsedRealtime())
                    submit.click()
                }
                observation.put("tapReturned", true).put("tapFinishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                assertTrue("The single Go tap must finish within the input deadline", SystemClock.elapsedRealtime() < deadline)
                return
            }
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        fail("The focused address and Open control must settle above the actual IME within the input deadline")
    }
    private fun freshTree() {
        check(Build.VERSION.SDK_INT >= 34) { "This native boundary gate requires the public fresh-tree API" }
        assertTrue("Android accessibility cache must clear before observing the current page", instrumentation.uiAutomation.clearCache())
    }

    @Test fun nativeSafeAreasKeepPageControlsReachable() {
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Home must restore before native boundaries") {
            onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()?.let {
                        activity = it
                        it.accountReady && !it.startupLocked && it.controller.ready
                    } == true
            }
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val server = BoundaryPages()
        val cases = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home62-boundaries/v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("cases", cases)
        var phase = "fixture-profile"
        var fixtureProfile: String? = null
        var expectedFixtureUrl: String? = null
        try {
            onMain { activity.controller.switchProfile(activity.home.newGuest()); activity.home.chooseLanguage("en") }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            fixtureProfile = onMain { activity.home.profileKey }
            for (orientation in listOf("portrait", "landscape")) {
                if (orientation == "portrait") device.setOrientationNatural() else device.setOrientationLeft()
                eventually("The real host must rotate") {
                    onMain { (activity.window.decorView.width > activity.window.decorView.height) == (orientation == "landscape") }
                }
                for (theme in listOf("light", "dark")) for (kind in listOf("short", "long", "fixed")) {
                    phase = "$orientation-$theme-$kind"
                    val caseId = phase
                    lastControlObservation = null
                    lastNavigationObservation = null
                    lastTapObservation = null
                    onMain { activity.home.chooseTheme(theme) }
                    val fixtureUrl = server.url(caseId, kind)
                    issuedFixtureUrls.add(fixtureUrl)
                    expectedFixtureUrl = fixtureUrl
                    open(fixtureUrl, requireNotNull(fixtureProfile))
                    eventually("The owned page must report its actual viewport after the URL keyboard closes") {
                        server.report(caseId) != null && onMain {
                            val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
                            activity.home.profileKey == fixtureProfile && !activity.home.privateMode &&
                                activity.controller.currentStatus.loading == false &&
                                insets != null && !insets.isVisible(WindowInsetsCompat.Type.ime()) &&
                                insets.getInsets(WindowInsetsCompat.Type.ime()).bottom == 0
                        }
                    }
                    var native = geometry()
                    eventually("The engine must apply the measured native document viewport") {
                        native = geometry()
                        geometryMatches(native, requireNotNull(server.report(caseId)))
                    }
                    val row = JSONObject().put("id", caseId).put("orientation", orientation).put("theme", theme).put("kind", kind)
                        .put("initialNative", native).put("initialDom", requireNotNull(server.report(caseId)))
                    cases.put(row)
                    val first = tapPageControl(server, caseId, "first", "First native control")
                    row.put("first", first)
                    val initial = requireNotNull(server.report(caseId))
                    assertEquals("Opening the fixture starts at the beginning", 0.0, initial.getDouble("scrollY"), 1.0)
                    val targetKey = if (kind == "fixed") "fixed" else "last"
                    val targetLabel = if (kind == "fixed") "Fixed native control" else "Last native control"
                    var swipes = 0
                    while (kind == "long" && !pageControlIsFullyClear(server, caseId, targetKey, targetLabel) && swipes < 10) {
                        val viewport = rect(geometry().getJSONArray("documentBounds"))
                        assertTrue("A real clear viewport is required for a native swipe", viewport.height() > 120)
                        device.swipe(viewport.centerX(), viewport.bottom - viewport.height() / 8,
                            viewport.centerX(), viewport.top + viewport.height() / 8, 24)
                        device.waitForIdle(500)
                        SystemClock.sleep(150)
                        swipes++
                    }
                    if (kind == "long") {
                        assertTrue("The long document requires actual scrolling", swipes > 0)
                        eventually("The last normal-flow element must reach the clear viewport above chrome") {
                            pageControlIsFullyClear(server, caseId, targetKey, targetLabel)
                        }
                    }
                    row.put("swipes", swipes).put("last", tapPageControl(server, caseId, targetKey, targetLabel))
                    if (kind == "long") {
                        val reached = requireNotNull(server.report(caseId))
                        assertTrue("Normal document flow must scroll", reached.getDouble("scrollY") > 0)
                        assertTrue("The document end must be reachable without browser UI overlap",
                            abs(reached.getDouble("scrollHeight") - reached.getDouble("scrollY") - rect(geometry().getJSONArray("surfaceBounds")).height() / reached.getDouble("devicePixelRatio")) <= 4)
                    }
                    if (orientation == "portrait" && kind == "long") {
                        phase = "$caseId-ime"
                        val boundSession = onMain { requireNotNull(activity.controller.activeSession) }
                        val sessionIdentityBefore = System.identityHashCode(boundSession)
                        val beforeImeSequence = requireNotNull(server.report(caseId)).getInt("sequence")
                        action("home_address").click()
                        var reduced: JSONObject? = null
                        var reducedDom: JSONObject? = null
                        eventually("The actual address keyboard and fresh reduced visual viewport must appear") {
                            val current = geometry()
                            val dom = requireNotNull(server.report(caseId))
                            val scale = dom.getDouble("devicePixelRatio")
                            val matched = current.getBoolean("imeVisible") && current.getInt("imeBottom") > 0 &&
                                rect(current.getJSONArray("hostBounds")).height() < rect(current.getJSONArray("rootBounds")).height() &&
                                dom.getInt("sequence") > beforeImeSequence &&
                                abs(dom.getDouble("rootPaddingBottom") * scale - current.getInt("scrollBottomProtection")) <= maxOf(4.0, scale) &&
                                abs(dom.getDouble("visualHeight") * scale - (rect(current.getJSONArray("surfaceBounds")).height() - current.getInt("bottomProtection"))) <= maxOf(4.0, scale)
                            if (matched) { reduced = current; reducedDom = dom }
                            matched
                        }
                        device.pressBack()
                        eventually("The same session must restore the full host after IME hides") {
                            val restored = geometry()
                            !restored.getBoolean("imeVisible") && restored.getInt("imeBottom") == 0 &&
                                restored.getJSONArray("hostBounds").toString() == restored.getJSONArray("rootBounds").toString() &&
                                geometryMatches(restored, requireNotNull(server.report(caseId))) &&
                                onMain { activity.controller.activeSession === boundSession }
                        }
                        val ime = JSONObject().put("reduced", requireNotNull(reduced)).put("reducedDom", requireNotNull(reducedDom))
                            .put("restored", geometry())
                            .put("restoredDom", requireNotNull(server.report(caseId)))
                            .put("sessionIdentityBefore", sessionIdentityBefore)
                            .put("sessionIdentityAfter", onMain { System.identityHashCode(requireNotNull(activity.controller.activeSession)) })
                            .put("sameSession", true).put("swipes", 0)
                        // Keep the actual reduced/restored observations even if the next tap fails.
                        row.put("ime", ime)
                        // The responsive 160vh fixture can reflow while the IME changes the viewport.
                        // Verify that its end is reachable again; do not assume it retained scrollY.
                        scrollToDocumentEnd(server, caseId, targetKey, targetLabel) { ime.put("swipes", it) }
                        assertTrue("Native scrolling after IME must retain the restored session",
                            onMain { activity.controller.activeSession === boundSession })
                        ime.put("last", tapPageControl(server, caseId, targetKey, targetLabel)).put("passed", true)
                    }
                    val screenshot = "home62-boundary-$caseId.png"
                    assertTrue("Only this owned public fixture can be captured", captureAllowed(requireNotNull(fixtureProfile), server.url(caseId, kind)))
                    assertTrue(device.takeScreenshot(File(evidence, screenshot)))
                    row.put("finalNative", geometry()).put("finalDom", requireNotNull(server.report(caseId)))
                        .put("screenshot", screenshot).put("passed", true)
                }
            }
            assertEquals(12, cases.length())
            File(evidence, "home62-boundary-input-diagnostics.json").writeText(JSONObject()
                .put("schema", "mouse-home62-boundary-input-diagnostics/v1").put("diagnosticOnly", true)
                .put("fixture", true).put("physicalPhoneVerified", false)
                .put("tapObservationCount", tapObservationCount).put("taps", controlTapDiagnostics).toString(2))
            proof.put("passed", true)
            File(evidence, "home62-boundaries.json").writeText(proof.toString(2))
        } catch (failure: Throwable) {
            val diagnosticErrors = JSONArray()
            fun diagnosticError(operation: String, error: Throwable) {
                diagnosticErrors.put(JSONObject().put("operation", operation).put("errorType", error.javaClass.name)
                    .put("errorMessage", error.message ?: JSONObject.NULL))
            }
            runCatching {
                proof.put("passed", false).put("phase", phase).put("errorType", failure.javaClass.simpleName)
                    .put("errorMessage", failure.message ?: JSONObject.NULL).put("diagnosticErrors", diagnosticErrors)
                    .put("lastDom", runCatching { server.report(phase.removeSuffix("-ime")) }
                        .onFailure { diagnosticError("lastDom", it) }.getOrNull() ?: JSONObject.NULL)
                    .put("geometry", runCatching { geometry() }.getOrElse {
                        diagnosticError("geometry", it)
                        JSONObject().put("unavailable", true).put("errorType", it.javaClass.name)
                            .put("errorMessage", it.message ?: JSONObject.NULL)
                    })
                    .put("failureState", runCatching { failureState(fixtureProfile, expectedFixtureUrl) }
                        .onFailure { diagnosticError("failureState", it) }.getOrNull() ?: JSONObject.NULL)
                    .put("lastControlObservation", lastControlObservation ?: JSONObject.NULL)
                    .put("lastNavigationObservation", lastNavigationObservation ?: JSONObject.NULL)
                    .put("lastTapObservation", lastTapObservation ?: JSONObject.NULL)
                    .put("tapObservationCount", tapObservationCount).put("tapDiagnostics", controlTapDiagnostics)
                    .put("lastInputEventReport", runCatching { server.inputReport(phase.removeSuffix("-ime")) }
                        .onFailure { diagnosticError("lastInputEventReport", it) }.getOrNull() ?: JSONObject.NULL)
                val allowed = runCatching { failureCaptureAllowed(fixtureProfile, expectedFixtureUrl) }
                    .onFailure { diagnosticError("captureGuard", it) }.getOrDefault(false)
                proof.put("failureCaptureAllowed", allowed)
                if (allowed) for (extension in listOf("xml", "png")) {
                    val target = File(evidence, "home62-boundaries-failed.$extension")
                    runCatching {
                        check(failureCaptureAllowed(fixtureProfile, expectedFixtureUrl))
                        if (extension == "png") check(device.takeScreenshot(target)) else device.dumpWindowHierarchy(target)
                        check(failureCaptureAllowed(fixtureProfile, expectedFixtureUrl))
                        proof.put("failureCapture_$extension", target.name)
                    }.onFailure { target.delete(); diagnosticError("capture_$extension", it) }
                }
                File(evidence, "home62-boundaries-failed.json").writeText(proof.toString(2))
            }.onFailure { failure.addSuppressed(it) }
            throw failure
        } finally {
            server.close()
            device.setOrientationNatural(); device.unfreezeRotation()
            onMain {
                if (activity.home.privateMode) activity.controller.closePrivate()
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
            }
            assertEquals(originalWindows, onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } })
        }
    }

    private fun failureState(profile: String?, expectedUrl: String?): JSONObject = onMain {
        val resumed = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>()
        val active = resumed.singleOrNull()
        fun describe(owner: MainActivity): JSONObject {
            val owned = profile != null && owner.home.profileKey == profile
            val value = JSONObject().put("identity", System.identityHashCode(owner)).put("isDestroyed", owner.isDestroyed)
                .put("isFinishing", owner.isFinishing).put("expectedFixtureProfileMatches", owned)
            if (owned) {
                val view = owner.controller.visibleBrowserView()
                val insets = ViewCompat.getRootWindowInsets(owner.window.decorView)
                value.put("profile", owner.home.profileKey).put("controllerReady", owner.controller.ready)
                    .put("overview", owner.controller.overviewVisible).put("currentURL", owner.home.current?.url ?: JSONObject.NULL)
                    .put("loading", owner.controller.currentStatus.loading).put("error", owner.controller.currentStatus.error ?: JSONObject.NULL)
                    .put("visibleBrowser", view != null).put("activeSessionPresent", owner.controller.activeSession != null)
                    .put("visibleSessionMatches", view != null && view.session === owner.controller.activeSession)
                    .put("imeVisible", insets?.isVisible(WindowInsetsCompat.Type.ime()) ?: JSONObject.NULL)
                    .put("imeBottom", insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: JSONObject.NULL)
                    .put("accountReady", owner.accountReady).put("startupLocked", owner.startupLocked)
                    .put("privateMode", owner.home.privateMode).put("windowFocused", owner.hasWindowFocus())
            }
            return value
        }
        JSONObject().put("expectedFixtureUrl", expectedUrl ?: JSONObject.NULL).put("resumedActivityCount", resumed.size)
            .put("cachedIsActiveResumed", active === activity).put("cachedActivity", describe(activity))
            .put("activeResumedActivity", active?.let { describe(it) } ?: JSONObject.NULL)
    }

    private fun failureCaptureAllowed(profile: String?, expectedUrl: String?): Boolean = onMain {
        val active = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()
        active != null && profile != null && active.home.profileKey == profile &&
            (active.home.current?.url == HomeUrls.START || expectedUrl != null && active.home.current?.url == expectedUrl ||
                active.home.current?.url?.let { it in issuedFixtureUrls } == true) &&
            active.accountReady && !active.startupLocked && !active.home.privateMode && active.hasWindowFocus() &&
            !active.isDestroyed && !active.isFinishing && active.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
    }

    private fun physicalDomBounds(native: JSONObject, dom: JSONObject, key: String): Rect {
        val bounds = dom.getJSONObject("elements").getJSONArray(key)
        val surface = rect(native.getJSONArray("surfaceBounds"))
        val scale = dom.getDouble("devicePixelRatio")
        return Rect((surface.left + bounds.getDouble(0) * scale).roundToInt(),
            (surface.top + bounds.getDouble(1) * scale).roundToInt(),
            (surface.left + bounds.getDouble(2) * scale).roundToInt(),
            (surface.top + bounds.getDouble(3) * scale).roundToInt())
    }

    private fun pageControlIsFullyClear(server: BoundaryPages, caseId: String, key: String, label: String): Boolean {
        val native = geometry()
        val dom = server.report(caseId) ?: return false
        val actualDom = physicalDomBounds(native, dom, key)
        val observation = JSONObject().put("id", caseId).put("key", key).put("native", native).put("dom", dom)
            .put("domBounds", array(actualDom))
        lastControlObservation = observation
        freshTree()
        val button = device.findObject(By.text(label).pkg(context.packageName)) ?: return false
        val bounds = button.visibleBounds
        observation.put("nativeBounds", array(bounds))
        // UiObject2.visibleBounds is clipped to the scrollable ancestor. It cannot
        // establish that the whole DOM element fits inside the clear document.
        val document = rect(native.getJSONArray("documentBounds"))
        return button.isEnabled && button.isClickable && !bounds.isEmpty && geometryMatches(native, dom) &&
            document.contains(bounds) && document.contains(actualDom) && actualDom.contains(bounds.centerX(), bounds.centerY())
    }

    private fun scrollToDocumentEnd(server: BoundaryPages, caseId: String, key: String, label: String, onSwipe: (Int) -> Unit) {
        val deadline = SystemClock.elapsedRealtime() + 15000
        var swipes = 0
        while (SystemClock.elapsedRealtime() < deadline && swipes < 10) {
            val clear = pageControlIsFullyClear(server, caseId, key, label)
            val dom = requireNotNull(server.report(caseId))
            if (clear && abs(dom.getDouble("scrollHeight") - dom.getDouble("scrollY") - rect(geometry().getJSONArray("surfaceBounds")).height() / dom.getDouble("devicePixelRatio")) <= 4) break
            val viewport = rect(geometry().getJSONArray("documentBounds"))
            assertTrue("A real clear viewport is required for a native swipe after IME", viewport.height() > 120)
            if (SystemClock.elapsedRealtime() >= deadline) break
            val swiped = device.swipe(viewport.centerX(), viewport.bottom - viewport.height() / 8,
                viewport.centerX(), viewport.top + viewport.height() / 8, 24)
            swipes++
            onSwipe(swipes)
            assertTrue("Android must perform the bounded native swipe after IME", swiped)
            val idleBudget = minOf(500L, deadline - SystemClock.elapsedRealtime())
            if (idleBudget > 0) device.waitForIdle(idleBudget)
            val pause = minOf(150L, deadline - SystemClock.elapsedRealtime())
            if (pause > 0) SystemClock.sleep(pause)
        }
        assertTrue("The complete last control must be reachable within the bounded native scroll after IME",
            pageControlIsFullyClear(server, caseId, key, label))
        val reached = requireNotNull(server.report(caseId))
        assertTrue("The normal document end must remain reachable after IME",
            reached.getDouble("scrollY") > 0 &&
                abs(reached.getDouble("scrollHeight") - reached.getDouble("scrollY") - rect(geometry().getJSONArray("surfaceBounds")).height() / reached.getDouble("devicePixelRatio")) <= 4)
        assertTrue("Native scrolling after IME must complete within its 15-second budget",
            SystemClock.elapsedRealtime() <= deadline)
    }

    private fun tapPageControl(server: BoundaryPages, caseId: String, key: String, label: String): JSONObject {
        val configuration = Configurator.getInstance()
        val previousIdleTimeout = configuration.waitForIdleTimeout
        val started = SystemClock.elapsedRealtime()
        val readyDeadline = started + 30000
        val phases = JSONArray()
        val observation = JSONObject().put("id", caseId).put("key", key).put("tapAttempted", false)
            .put("ordinal", ++tapObservationCount).put("startedAtElapsedRealtime", started)
            .put("readyDeadlineElapsedRealtime", readyDeadline)
            .put("previousImplicitIdleTimeoutMs", previousIdleTimeout).put("implicitIdleTimeoutMs", 0)
            .put("phases", phases)
        lastTapObservation = observation
        if (controlTapDiagnostics.length() >= 32) controlTapDiagnostics.remove(0)
        controlTapDiagnostics.put(observation)
        var phaseCount = 0
        fun <T> measured(name: String, deadline: Long, operation: () -> T): T {
            val before = SystemClock.elapsedRealtime()
            assertTrue("The original control deadline must own $name", before < deadline)
            try { return operation() } finally {
                val after = SystemClock.elapsedRealtime()
                if (phases.length() >= 64) phases.remove(0)
                phases.put(JSONObject().put("operation", name).put("startedAfterMs", before - started)
                    .put("elapsedMs", after - before).put("remainingMs", deadline - after))
                observation.put("phaseObservationCount", ++phaseCount)
            }
        }
        fun awaitPhase(message: String, name: String, deadline: Long, condition: () -> Boolean) {
            while (SystemClock.elapsedRealtime() < deadline) {
                val ready = measured(name, deadline, condition)
                if (ready && SystemClock.elapsedRealtime() < deadline) return
                val remaining = deadline - SystemClock.elapsedRealtime()
                if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
            }
            fail(message)
        }
        try {
            // Only this tap observation owns the idle override. Geometry and the
            // original two 30-second phases remain the readiness/acceptance gates.
            configuration.setWaitForIdleTimeout(0L)
            awaitPhase("The actual native $key control must be fully clear and enabled", "control readiness", readyDeadline) {
                pageControlIsFullyClear(server, caseId, key, label)
            }
            measured("fresh accessibility tree", readyDeadline) { freshTree() }
            val button = measured("current control lookup", readyDeadline) {
                requireNotNull(device.findObject(By.text(label).pkg(context.packageName)))
            }
            val nativeBounds = measured("current control bounds", readyDeadline) { button.visibleBounds }
            val native = measured("actual native geometry", readyDeadline) { geometry() }
            val domBefore = measured("actual DOM report", readyDeadline) { requireNotNull(server.report(caseId)) }
            val actualDom = physicalDomBounds(native, domBefore, key)
            lastControlObservation = JSONObject().put("id", caseId).put("key", key).put("native", native).put("dom", domBefore)
                .put("domBounds", array(actualDom)).put("nativeBounds", array(nativeBounds))
            assertTrue("The whole real DOM control must be above search and below the status/cutout", rect(native.getJSONArray("documentBounds")).contains(actualDom))
            assertTrue("Native accessibility must point at the real DOM control", actualDom.contains(nativeBounds.centerX(), nativeBounds.centerY()))
            val previousClicks = domBefore.getJSONObject("clicks").getInt(key)
            val x = nativeBounds.centerX(); val y = nativeBounds.centerY()
            observation.put("nativeBounds", array(nativeBounds)).put("domBounds", array(actualDom))
                .put("x", x).put("y", y).put("clicksBefore", previousClicks)
                .put("domSequenceBefore", domBefore.getInt("sequence"))
                .put("inputReportBefore", server.inputReport(caseId) ?: JSONObject.NULL)
            val clicked = measured("single physical control tap", readyDeadline) {
                observation.put("tapAttempted", true).put("tapStartedAtElapsedRealtime", SystemClock.elapsedRealtime())
                try {
                    device.click(x, y).also { observation.put("androidClickResult", it).put("tapReturned", true) }
                } finally {
                    observation.put("tapFinishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                }
            }
            assertTrue("Android must accept the single physical control tap", clicked)
            assertTrue("The single physical control tap must finish within its original readiness budget", SystemClock.elapsedRealtime() < readyDeadline)
            val clickDeadline = SystemClock.elapsedRealtime() + 30000
            observation.put("clickDeadlineElapsedRealtime", clickDeadline)
            awaitPhase("A physical Android tap must reach the expected DOM control", "DOM click acknowledgement", clickDeadline) {
                val report = server.report(caseId)
                observation.put("lastDomSequence", report?.optInt("sequence") ?: JSONObject.NULL)
                    .put("lastDomClicks", report?.optJSONObject("clicks") ?: JSONObject.NULL)
                report?.getJSONObject("clicks")?.getInt(key) == previousClicks + 1
            }
            return JSONObject().put("nativeBounds", array(nativeBounds)).put("domBounds", array(actualDom))
                .put("documentBounds", native.getJSONArray("documentBounds"))
                .put("clicksBefore", previousClicks).put("clicksAfter", previousClicks + 1).put("passed", true)
        } finally {
            configuration.setWaitForIdleTimeout(previousIdleTimeout)
            observation.put("finishedAtElapsedRealtime", SystemClock.elapsedRealtime())
                .put("restoredImplicitIdleTimeoutMs", previousIdleTimeout)
            runCatching { server.inputReport(caseId) }
                .onSuccess { observation.put("inputReportAfter", it ?: JSONObject.NULL) }
                .onFailure { observation.put("inputReportErrorType", it.javaClass.name) }
        }
    }

    private fun geometry(): JSONObject = onMain {
        val view = requireNotNull(activity.controller.visibleBrowserView())
        fun surfaceIn(parent: View): SurfaceView? {
            if (parent is SurfaceView) return parent
            if (parent is ViewGroup) for (index in 0 until parent.childCount) surfaceIn(parent.getChildAt(index))?.let { return it }
            return null
        }
        fun bounds(view: View): Rect {
            val at = IntArray(2); view.getLocationInWindow(at)
            return Rect(at[0], at[1], at[0] + view.width, at[1] + view.height)
        }
        val surface = requireNotNull(surfaceIn(view))
        val root = activity.window.decorView
        val insets = requireNotNull(ViewCompat.getRootWindowInsets(root))
        val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val padding = view.browserInsets
        val frame = bounds(surface)
        JSONObject().put("hostBounds", array(bounds(view))).put("surfaceBounds", array(frame)).put("holderFrame", array(surface.holder.surfaceFrame))
            .put("documentBounds", array(Rect(frame.left, frame.top + padding.top, frame.right, frame.bottom - padding.bottom)))
            .put("edgeToEdge", true).put("rootBounds", array(bounds(root)))
            .put("safeTop", safe.top).put("safeLeft", safe.left).put("safeRight", safe.right)
            .put("bottomProtection", padding.bottom).put("footerGapPx", (32 * context.resources.displayMetrics.density).roundToInt())
            .put("topProtection", padding.top).put("endScrollGapPx", padding.endScrollGap).put("scrollBottomProtection", padding.scrollBottom)
            .put("fadeExtentPx", minOf(view.height / 3.0, maxOf(view.height * 70.0 / 1280.0, safe.top * 1.4)))
            .put("addressTopPaddingPx", (8 * context.resources.displayMetrics.density).roundToInt())
            .put("imeVisible", insets.isVisible(WindowInsetsCompat.Type.ime())).put("imeBottom", insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
            .put("surfaceValid", surface.holder.surface.isValid).put("sessionBound", view.session === activity.controller.activeSession)
    }.also {
        freshTree()
        it.put("addressBounds", array(action("home_address_bar").visibleBounds))
    }

    private fun geometryMatches(native: JSONObject, dom: JSONObject): Boolean {
        val surface = rect(native.getJSONArray("surfaceBounds"))
        val host = rect(native.getJSONArray("hostBounds"))
        val document = rect(native.getJSONArray("documentBounds"))
        val address = rect(native.getJSONArray("addressBounds"))
        val scale = dom.getDouble("devicePixelRatio")
        return native.getBoolean("surfaceValid") && native.getBoolean("sessionBound") && scale.isFinite() && scale > 0 &&
            surface.top == host.top && surface.left == host.left + native.getInt("safeLeft") &&
            surface.right == host.right - native.getInt("safeRight") && surface.bottom == host.bottom &&
            document.top == host.top + native.getInt("topProtection") &&
            native.getInt("topProtection") == ceil(native.getDouble("fadeExtentPx")).toInt() &&
            document.bottom == host.bottom - native.getInt("bottomProtection") &&
            rect(native.getJSONArray("holderFrame")) == Rect(0, 0, surface.width(), surface.height()) &&
            document.bottom == address.top + native.getInt("addressTopPaddingPx") &&
            native.getInt("endScrollGapPx") == native.getInt("footerGapPx") &&
            native.getInt("scrollBottomProtection") == native.getInt("bottomProtection") + native.getInt("endScrollGapPx") &&
            abs(dom.getDouble("rootPaddingTop") * scale - native.getInt("topProtection")) <= maxOf(4.0, scale) &&
            abs(dom.getDouble("rootPaddingBottom") * scale - native.getInt("scrollBottomProtection")) <= maxOf(4.0, scale) &&
            abs(dom.getDouble("visualWidth") * scale - surface.width()) <= maxOf(4.0, scale) &&
            listOf("innerHeight", "clientHeight", "visualHeight").all { abs(dom.getDouble(it) * scale - (surface.height() - native.getInt("bottomProtection"))) <= maxOf(4.0, scale) }
    }

    private fun captureAllowed(profile: String, url: String) = onMain {
        activity.home.profileKey == profile && !activity.home.privateMode && activity.home.current?.url == url &&
            activity.accountReady && !activity.startupLocked && activity.hasWindowFocus() &&
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
    }

    private class BoundaryPages {
        private val socket = ServerSocket(0, 16, java.net.InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(17)
        private val connections = mutableSetOf<Socket>()
        private val failure = AtomicReference<Exception?>()
        @Volatile private var closed = false
        private val reports = java.util.concurrent.ConcurrentHashMap<String, String>()
        private val inputReports = java.util.concurrent.ConcurrentHashMap<String, String>()
        private fun checkHealthy() {
            failure.get()?.let { throw IllegalStateException("The owned boundary fixture request failed", it) }
        }
        fun url(id: String, kind: String): String {
            checkHealthy()
            return "http://127.0.0.1:${socket.localPort}/page/$id/$kind"
        }
        fun report(id: String): JSONObject? { checkHealthy(); return reports[id]?.let(::JSONObject) }
        fun inputReport(id: String): JSONObject? { checkHealthy(); return inputReports[id]?.let(::JSONObject) }
        init {
            workers.execute {
                try {
                    while (!closed) {
                        val accepted = socket.accept()
                        val owned = synchronized(connections) {
                            if (closed || connections.size >= 16) false else connections.add(accepted)
                        }
                        if (!owned) { runCatching { accepted.close() }; continue }
                        try {
                            workers.execute {
                                try {
                                    accepted.let { connection ->
                                        val reader = RequestReader(connection)
                                        val request = reader.line(8256) ?: return@let
                                        val parts = request.split(' ')
                                        if (parts.size != 3 || parts[0] != "GET" || parts[2] !in setOf("HTTP/1.0", "HTTP/1.1") ||
                                            !parts[1].startsWith('/') || parts[1].length > 8192) throw BadRequest()
                                        var headerBytes = 0
                                        var headersComplete = false
                                        for (index in 0 until 64) {
                                            val header = reader.line(8192) ?: throw EOFException()
                                            headerBytes += header.length + 2
                                            if (headerBytes > 16384) throw BadRequest()
                                            if (header.isEmpty()) { headersComplete = true; break }
                                            if (header.indexOf(':') <= 0) throw BadRequest()
                                        }
                                        if (!headersComplete) throw BadRequest()
                                        handle(connection, parts[1])
                                    }
                                } catch (_: SocketTimeoutException) {
                                    // A browser may open a connection without sending a request.
                                    // Only this owned connection expires; it must not kill instrumentation.
                                } catch (_: BadRequest) {
                                    runCatching { respond(accepted, "", "text/plain", "400 Bad Request") }
                                } catch (_: IOException) {
                                    // Client cancellation/close is independent of DOM acceptance.
                                } catch (problem: Exception) {
                                    failure.compareAndSet(null, problem)
                                } finally {
                                    runCatching { accepted.close() }
                                    synchronized(connections) { connections.remove(accepted) }
                                }
                            }
                        } catch (problem: RejectedExecutionException) {
                            runCatching { accepted.close() }
                            synchronized(connections) { connections.remove(accepted) }
                            if (!closed) failure.compareAndSet(null, problem)
                        }
                    }
                } catch (problem: Exception) {
                    if (!closed) failure.compareAndSet(null, problem)
                }
            }
        }

        private class BadRequest : IOException()
        private class RequestReader(private val connection: Socket) {
            private val input = BufferedInputStream(connection.getInputStream())
            private val deadline = System.nanoTime() + 5_000_000_000L
            private var timeout = 5000
            init { connection.soTimeout = timeout }
            private fun read(): Int {
                val remaining = deadline - System.nanoTime()
                if (remaining <= 0) throw SocketTimeoutException("Boundary fixture request deadline")
                val millis = ((remaining + 999_999L) / 1_000_000L).coerceIn(1L, 5000L).toInt()
                if (millis != timeout) { connection.soTimeout = millis; timeout = millis }
                return input.read()
            }
            fun line(limit: Int): String? {
                val value = StringBuilder()
                while (true) {
                    val byte = read()
                    if (byte < 0) { if (value.isEmpty()) return null else throw EOFException() }
                    if (byte == 13) {
                        if (read() != 10) throw BadRequest()
                        return value.toString()
                    }
                    if ((byte != 9 && byte !in 32..126) || value.length >= limit) throw BadRequest()
                    value.append(byte.toChar())
                }
            }
        }

        private fun handle(connection: Socket, path: String) {
            if (path.startsWith("/report?data=") && path.length <= 8192) {
                val raw = URLDecoder.decode(path.substringAfter("/report?data="), "UTF-8")
                val parsed = JSONObject(raw)
                val id = parsed.getString("id")
                if (id.matches(Regex("(portrait|landscape)-(light|dark)-(short|long|fixed)"))) reports.compute(id) { _, previous ->
                    if (previous == null || parsed.getInt("sequence") > JSONObject(previous).getInt("sequence")) raw else previous
                }
                respond(connection, "ok", "text/plain")
            } else if (path.startsWith("/input?data=") && path.length <= 8192) {
                val parsed = JSONObject(URLDecoder.decode(path.substringAfter("/input?data="), "UTF-8"))
                val id = parsed.getString("id")
                check(parsed.getJSONArray("events").length() <= 12)
                parsed.put("receivedAtElapsedRealtime", SystemClock.elapsedRealtime())
                if (id.matches(Regex("(portrait|landscape)-(light|dark)-(short|long|fixed)"))) inputReports.compute(id) { _, previous ->
                    if (previous == null || parsed.getInt("sequence") > JSONObject(previous).getInt("sequence")) parsed.toString() else previous
                }
                respond(connection, "ok", "text/plain")
            } else if (path.startsWith("/page/")) {
                val fields = path.split('/')
                val id = fields.getOrNull(2).orEmpty(); val kind = fields.getOrNull(3).orEmpty()
                check(id.matches(Regex("(portrait|landscape)-(light|dark)-(short|long|fixed)")))
                check(kind in setOf("short", "long", "fixed"))
                respond(connection, html(id, kind), "text/html; charset=utf-8")
            } else respond(connection, "", "text/plain")
        }
        private fun respond(connection: Socket, value: String, type: String, status: String = "200 OK") {
            val bytes = value.toByteArray(Charsets.UTF_8)
            connection.getOutputStream().apply {
                write("HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n".toByteArray())
                write(bytes); flush()
            }
        }
        private fun html(id: String, kind: String): String {
            val tall = if (kind == "long") "160vh" else "20vh"
            val fixed = if (kind == "fixed") "<button id='fixed'>Fixed native control</button>" else ""
            return """<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'>
                <title>Mouse native boundaries</title><style>
                html,body{margin:0;padding:0;background:#e4eef5;color:#102436;font:16px sans-serif}
                button{display:block;box-sizing:border-box;width:calc(100% - 24px);height:52px;margin:6px 12px;border:2px solid #14527a;border-radius:8px;background:#fff;color:#102436;font:16px sans-serif}
                #spacer{height:$tall;background:repeating-linear-gradient(#e4eef5 0 60px,#bfd8e9 60px 120px)}
                #fixed{position:fixed;bottom:0;left:0}#last{margin-bottom:0}
                </style><button id='first'>First native control</button><div id='spacer'></div><button id='last'>Last native control</button>$fixed
                <script>
                const clicks={first:0,last:0,fixed:0};let sequence=0;
                function report(){const root=document.documentElement;const elements={};
                  for(const id of ['first','last','fixed']){const e=document.getElementById(id);if(e){const r=e.getBoundingClientRect();elements[id]=[r.left,r.top,r.right,r.bottom];}}
                  const value={id:'$id',sequence:++sequence,devicePixelRatio:devicePixelRatio,innerHeight:innerHeight,
                    clientHeight:root.clientHeight,visualHeight:visualViewport?visualViewport.height:innerHeight,
                    scrollHeight:root.scrollHeight,scrollY:scrollY,
                    rootPaddingTop:parseFloat(getComputedStyle(root).paddingTop),rootPaddingBottom:parseFloat(getComputedStyle(root).paddingBottom),
                    visualWidth:visualViewport?visualViewport.width:innerWidth,clicks:clicks,elements:elements};
                  fetch('/report?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});}
                function settled(){requestAnimationFrame(()=>requestAnimationFrame(report));setTimeout(report,300);}
                for(const id of ['first','last','fixed']){const e=document.getElementById(id);if(e)e.addEventListener('click',()=>{clicks[id]++;settled();});}
                addEventListener('load',settled);addEventListener('resize',settled);addEventListener('scroll',settled);
                if(visualViewport)visualViewport.addEventListener('resize',settled);
                new MutationObserver(settled).observe(document.documentElement,{attributes:true,attributeFilter:['style']});settled();
                // Passive diagnostics use a separate endpoint and never change the
                // accepted DOM proof or dispatch any input/playback commands.
                const inputEvents=[];let inputSequence=0,eventSequence=0;
                function inputReport(){const value={id:'$id',sequence:++inputSequence,domSequence:sequence,
                  observedAtMs:performance.now(),visibilityState:document.visibilityState,focused:document.hasFocus(),
                  readyState:document.readyState,eventCount:eventSequence,events:inputEvents};
                  fetch('/input?data='+encodeURIComponent(JSON.stringify(value)),{cache:'no-store'}).catch(()=>{});}
                for(const type of ['pointerdown','pointerup','pointercancel','click'])document.addEventListener(type,e=>{
                  const target=e.target;inputEvents.push({sequence:++eventSequence,type:e.type,isTrusted:e.isTrusted,
                    target:target&&target.id?target.id:(target&&target.tagName?target.tagName:''),
                    clientX:e.clientX,clientY:e.clientY,pageX:e.pageX,pageY:e.pageY,
                    timeStamp:e.timeStamp,observedAtMs:performance.now()});
                  if(inputEvents.length>12)inputEvents.shift();inputReport();
                },{capture:true,passive:true});
                // A fresh heartbeat distinguishes missing input from missing JS/HTTP
                // observations without adding events to the accepted DOM report.
                inputReport();setInterval(inputReport,250);
                </script>""".trimIndent()
        }
        fun close() {
            val owned = synchronized(connections) {
                if (closed) return
                closed = true
                connections.toList().also { connections.clear() }
            }
            runCatching { socket.close() }
            owned.forEach { runCatching { it.close() } }
            workers.shutdownNow()
        }
    }
}
