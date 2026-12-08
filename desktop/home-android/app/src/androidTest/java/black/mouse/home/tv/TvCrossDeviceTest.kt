package black.mouse.home.tv

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Rect
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleCallback
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import black.mouse.tvlink.TvEndpoint
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume
import org.junit.Test
import org.junit.runner.RunWith

/** Only the explicit two-installed-apps harness; never a production test mode. */
@RunWith(AndroidJUnit4::class)
class TvCrossDeviceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)

    @Test fun actualPhoneUiPairsSendsMediaSleepsAndControlsActualTvAfterWake() {
        Assume.assumeTrue("Explicit cross-device harness required", InstrumentationRegistry.getArguments().getString("mouseTvCross") == "1")
        val nonce = requireNotNull(InstrumentationRegistry.getArguments().getString("crossNonce"))
        require(nonce.matches(Regex("[a-f0-9]{32}")))
        val directory = File(context.filesDir, "tv-cross/$nonce").apply { mkdirs() }
        val privateConfig = File(directory, "config-private.json")
        val continueMarker = File(directory, "tv-continued.marker")
        val profile = "guest-${UUID.randomUUID()}"
        val wakeDiagnostics = WakeDiagnostics(directory)
        try {
            wakeDiagnostics.start()
            val config = JSONObject(privateConfig.readText())
            assertEquals(nonce, config.getString("nonce"))
            val pairing = config.getString("pairingUri")
            TvEndpoint.parseQr(pairing)
            val media = config.getString("mediaUrl")
            val unlockPin = config.getString("unlockPin")
            require(unlockPin.matches(Regex("[0-9]{6}"))) { "Invalid private AVD credential fixture" }
            privateConfig.delete()
            val keyguard = requireNotNull(context.getSystemService(KeyguardManager::class.java))
            assertTrue("Owned AVD has the secure PIN fixture", keyguard.isDeviceSecure)
            assertFalse("Owned phone starts unlocked", keyguard.isDeviceLocked)
            context.startActivity(Intent(context, TvActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("profileKey", profile).putExtra("url", media))
            assertTrue(device.wait(Until.hasObject(By.res("tv_port")), 20000))
            action("tv_manual").click()
            action("tv_pairing_link").text = pairing
            hideIme()
            action("tv_pair").click()
            state(directory, nonce, "pairing")
            eventually("Real TV local approval reaches real phone controller", 90000) {
                runCatching { TvPairStore(context, profile).read().size == 1 }.getOrDefault(false)
            }
            action("tv_direct_media").click()
            action("tv_send_url").click()
            action("tv_playback_state")
            eventually("TV reports actual media playback to actual phone UI", 30000) { playback("playing") }
            state(directory, nonce, "playing")
            device.sleep()
            eventually("Phone display is off and secure keyguard actually locks the device", 15000) {
                !(context.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive && !device.isScreenOn &&
                    keyguard.isKeyguardLocked && keyguard.isDeviceLocked && keyguard.isDeviceSecure
            }
            val off = JSONObject().put("phoneDisplayOff", true).put("phonePowerInteractive", false)
                .put("phoneKeyguardLocked", keyguard.isKeyguardLocked)
                .put("phoneDeviceLocked", keyguard.isDeviceLocked)
                .put("phoneSecureKeyguardConfigured", keyguard.isDeviceSecure)
            state(directory, nonce, "screen-off", off)
            eventually("TV confirms decoding continued while this phone stayed securely locked", 90000) {
                assertSecurelyAsleep(keyguard)
                continueMarker.isFile
            }
            assertEquals(nonce, continueMarker.readText().trim())
            assertSecurelyAsleep(keyguard)
            unlockThroughSystemPinUi(keyguard, unlockPin, directory)
            off.put("phoneKeyguardUnlockedAfterWake", true)
            runCatching { wakeDiagnostics.capture("after-unlock") }
            action("tv_playback_state")
            eventually("Remembered actual TV reconnects after phone wake", 30000) { playback("playing") }
            action("tv_pause").click(); action("tv_playback_state")
            eventually("Phone pause reaches actual TV player", 15000) { playback("paused") }
            action("tv_play").click(); action("tv_playback_state")
            eventually("Phone play reaches actual TV player", 15000) { playback("playing") }
            assertNull("Pairing secret absent from evidence", device.findObject(By.res("tv_pairing_link")))
            assertTrue(device.takeScreenshot(File(directory, "phone-after-wake.png")))
            device.dumpWindowHierarchy(File(directory, "phone-after-wake.xml"))
            state(directory, nonce, "complete", off.put("reconnectedAfterWake", true).put("actualTvPauseObserved", true).put("actualTvPlayObserved", true))
        } catch (failure: Throwable) {
            runCatching { wakeDiagnostics.capture("failed-before-cleanup") }
            throw failure
        } finally {
            wakeDiagnostics.stop()
            privateConfig.delete(); continueMarker.delete(); device.wakeUp(); device.pressMenu()
            instrumentation.runOnMainSync {
                for (stage in listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)) {
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage).filterIsInstance<TvActivity>().forEach { it.finish() }
                }
            }
            runCatching { TvPairStore(context, profile).read().forEach { TvPairStore(context, profile).forget(it.deviceId) } }
        }
    }

    /** Passive, bounded metadata only. No text, PIN, endpoint, Pair or controller state contents. */
    private inner class WakeDiagnostics(private val directory: File) {
        private val lifecycleEvents = JSONArray()
        private val snapshots = JSONArray()
        private var lifecycleTruncated = false
        private var registered = false
        private var startedAt = SystemClock.elapsedRealtime()
        private val callback = ActivityLifecycleCallback { activity, stage ->
            if (activity is TvActivity) {
                if (lifecycleEvents.length() >= 32) lifecycleTruncated = true
                else lifecycleEvents.put(activityValues(activity, stage).put("elapsedMs", SystemClock.elapsedRealtime() - startedAt))
            }
        }

        fun start() = instrumentation.runOnMainSync {
            startedAt = SystemClock.elapsedRealtime()
            ActivityLifecycleMonitorRegistry.getInstance().addLifecycleCallback(callback)
            registered = true
        }

        fun stop() = instrumentation.runOnMainSync {
            if (registered) {
                ActivityLifecycleMonitorRegistry.getInstance().removeLifecycleCallback(callback)
                registered = false
            }
        }

        // Called only on main. Lifecycle callbacks never call UiAutomation,
        // UiDevice, keyguard/power services, or perform filesystem operations.
        private fun activityValues(activity: Activity, stage: Stage): JSONObject {
            val decor = activity.window.peekDecorView()
            val value = JSONObject().put("className", activity.javaClass.name).put("identity", System.identityHashCode(activity))
                .put("stage", stage.name).put("finishing", activity.isFinishing).put("destroyed", activity.isDestroyed)
                .put("windowFocused", decor?.hasWindowFocus() == true).put("decorAttached", decor?.isAttachedToWindow == true)
                .put("decorShown", decor?.isShown == true)
            if (activity is TvActivity) {
                val controller = runCatching {
                    fun field(name: String) = TvActivity::class.java.getDeclaredField(name).apply { isAccessible = true }
                    JSONObject().put("visible", field("visible").getBoolean(activity))
                        .put("initialized", field("initialized").getBoolean(activity))
                        .put("resumePairPresent", field("resumePair").get(activity) != null)
                        .put("clientPresent", field("client").get(activity) != null)
                        .put("epoch", (field("epoch").get(activity) as AtomicLong).get())
                }.getOrElse { JSONObject().put("readError", it.javaClass.simpleName.take(120)) }
                value.put("controller", controller)
            }
            return value
        }

        fun capture(phase: String) {
            require(phase in setOf("after-unlock", "failed-before-cleanup"))
            if (snapshots.length() >= 2) return
            val snapshot = AtomicReference<JSONObject>()
            instrumentation.runOnMainSync {
                val monitor = ActivityLifecycleMonitorRegistry.getInstance()
                val activities = listOf(Stage.RESUMED, Stage.STARTED, Stage.PAUSED, Stage.STOPPED, Stage.CREATED)
                    .flatMap { stage -> monitor.getActivitiesInStage(stage).map { stage to it } }
                    .distinctBy { System.identityHashCode(it.second) }
                snapshot.set(JSONObject().put("phase", phase).put("elapsedMs", SystemClock.elapsedRealtime() - startedAt)
                    .put("activitiesTruncated", activities.size > 4)
                    .put("activities", JSONArray(activities.take(4).map { (stage, activity) -> activityValues(activity, stage) })))
            }
            val value = requireNotNull(snapshot.get())
            val keyguard = requireNotNull(context.getSystemService(KeyguardManager::class.java))
            value.put("screenOn", device.isScreenOn)
                .put("powerInteractive", requireNotNull(context.getSystemService(PowerManager::class.java)).isInteractive)
                .put("keyguardLocked", keyguard.isKeyguardLocked).put("deviceLocked", keyguard.isDeviceLocked)
                .put("secureConfigured", keyguard.isDeviceSecure)
            val nodes = JSONArray()
            var truncated = false
            val tvTags = setOf("tv_port", "tv_playback_state", "tv_status", "tv_scan", "tv_manual", "tv_saved", "tv_pairing_link",
                "tv_pair", "tv_url", "tv_send_url", "tv_play", "tv_pause", "tv_disconnect", "tv_browser", "tv_direct_media", "tv_find_dlna")
            fun visit(node: AccessibilityNodeInfo, depth: Int) {
                try {
                    if (nodes.length() >= 128 || depth > 16) { truncated = true; return }
                    val bounds = Rect().also { node.getBoundsInScreen(it) }
                    val resource = node.viewIdResourceName?.takeIf { it in tvTags ||
                        it.matches(Regex("(?:android|com\\.android\\.systemui|black\\.mouse\\.home(?:\\.debug)?):id/[A-Za-z_][A-Za-z0-9_]{0,99}")) }
                    val className = node.className?.toString()?.takeIf { it.matches(Regex("[A-Za-z_][A-Za-z0-9_.$]{0,159}")) }
                    nodes.put(JSONObject().put("className", className ?: JSONObject.NULL).put("resourceName", resource ?: JSONObject.NULL)
                        .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                        .put("visible", node.isVisibleToUser).put("clickable", node.isClickable).put("enabled", node.isEnabled))
                    for (index in 0 until node.childCount) {
                        if (nodes.length() >= 128) { truncated = true; break }
                        node.getChild(index)?.let { visit(it, depth + 1) }
                    }
                } finally { node.recycle() }
            }
            val root = instrumentation.uiAutomation.rootInActiveWindow
            value.put("activeWindowPresent", root != null)
            root?.let { visit(it, 0) }
            value.put("nodesTruncated", truncated).put("nodes", nodes)
            snapshots.put(value)
            val document = AtomicReference<JSONObject>()
            instrumentation.runOnMainSync {
                document.set(JSONObject().put("schema", "mouse659-cross-wake-ui/v1").put("fixtureOnly", true).put("passive", true)
                    .put("lifecycleLimit", 32).put("snapshotLimit", 2).put("activityLimit", 4).put("nodeLimit", 128)
                    .put("depthLimit", 16).put("byteLimit", 262144).put("lifecycleTruncated", lifecycleTruncated)
                    .put("lifecycle", JSONArray(lifecycleEvents.toString())).put("snapshots", snapshots))
            }
            val encoded = requireNotNull(document.get()).toString()
            check(encoded.toByteArray(Charsets.UTF_8).size <= 262144)
            val temporary = File(directory, "phone-wake-diagnostics.json.tmp")
            temporary.writeText(encoded)
            check(temporary.renameTo(File(directory, "phone-wake-diagnostics.json")))
        }
    }

    private fun assertSecurelyAsleep(keyguard: KeyguardManager) {
        assertFalse("Phone stays noninteractive through TV decoding observation", (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive)
        assertFalse("Phone display stays off through TV decoding observation", device.isScreenOn)
        assertTrue("Keyguard stays showing through TV decoding observation", keyguard.isKeyguardLocked)
        assertTrue("Actual authentication remains required through TV decoding observation", keyguard.isDeviceLocked)
        assertTrue("Secure credential remains configured", keyguard.isDeviceSecure)
    }
    private fun requireAuthentication(keyguard: KeyguardManager) {
        assertTrue("Secure credential remains configured before PIN entry", keyguard.isDeviceSecure)
        assertTrue("System keyguard remains showing before PIN entry", keyguard.isKeyguardLocked)
        assertTrue("Authentication is still required before PIN entry", keyguard.isDeviceLocked)
    }
    private fun unlockThroughSystemPinUi(keyguard: KeyguardManager, pin: String, directory: File) {
        device.wakeUp()
        eventually("Waking the display does not unlock the secure keyguard", 10000) {
            device.isScreenOn && keyguard.isKeyguardLocked && keyguard.isDeviceLocked
        }
        val requestState = AtomicReference("not-requested")
        try {
            requireAuthentication(keyguard)
            instrumentation.runOnMainSync {
                val activities = listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)
                    .flatMap { ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(it) }
                    .filterIsInstance<TvActivity>().filter { !it.isFinishing && !it.isDestroyed }.distinct()
                val activity = requireNotNull(activities.singleOrNull()) { "One owned TV controller activity is required" }
                requireAuthentication(keyguard)
                requestState.set("requested")
                // On this securely locked device the documented API requests
                // the real credential UI. It must not authenticate the user.
                keyguard.requestDismissKeyguard(activity, object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissError() { requestState.set("error") }
                    override fun onDismissCancelled() { requestState.set("cancelled") }
                    override fun onDismissSucceeded() { requestState.set("dismissed") }
                })
            }
            val keypadVisible = device.wait(Until.hasObject(By.res("com.android.systemui", "key0")), 15000)
            recordUnlockUi(directory, keyguard, requestState.get())
            requireAuthentication(keyguard)
            assertTrue("The real system PIN keypad is visible", keypadVisible)
        } catch (error: Throwable) {
            // This entire block precedes every digit. Never record the entered
            // PIN, node text/descriptions, screenshots or a raw hierarchy.
            runCatching { recordUnlockUi(directory, keyguard, requestState.get()) }
            throw error
        }
        requireAuthentication(keyguard)
        for (digit in pin) {
            val key = requireNotNull(device.findObject(By.res("com.android.systemui", "key$digit"))) {
                "The system PIN keypad has the required digit key"
            }
            key.click()
        }
        // Some system images auto-confirm a complete PIN. Otherwise use the
        // actual keypad's Enter button; never dismiss keyguard through ADB.
        if (keyguard.isDeviceLocked) {
            val enter = device.wait(Until.findObject(By.res("com.android.systemui", "key_enter")), 5000)
            if (keyguard.isDeviceLocked) {
                requireNotNull(enter) { "The system PIN keypad has its Enter button" }.click()
            }
        }
        eventually("Real PIN entry unlocks the device", 15000) {
            !keyguard.isKeyguardLocked && !keyguard.isDeviceLocked && device.isScreenOn
        }
        assertTrue("Successful unlock preserves the configured secure credential", keyguard.isDeviceSecure)
    }
    private fun recordUnlockUi(directory: File, keyguard: KeyguardManager, requestState: String) {
        val nodes = JSONArray()
        var truncated = false
        fun visit(node: AccessibilityNodeInfo, depth: Int) {
            try {
                if (nodes.length() >= 128 || depth > 16) { truncated = true; return }
                val bounds = Rect().also { node.getBoundsInScreen(it) }
                val resource = node.viewIdResourceName?.takeIf { it.matches(Regex("com\\.android\\.systemui:id/[A-Za-z_][A-Za-z0-9_]{0,99}")) }
                val className = node.className?.toString()?.takeIf { it.matches(Regex("[A-Za-z_][A-Za-z0-9_.$]{0,159}")) }
                nodes.put(JSONObject().put("className", className ?: JSONObject.NULL).put("resourceName", resource ?: JSONObject.NULL)
                    .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                    .put("visible", node.isVisibleToUser).put("clickable", node.isClickable).put("enabled", node.isEnabled))
                for (index in 0 until node.childCount) {
                    if (nodes.length() >= 128) { truncated = true; break }
                    node.getChild(index)?.let { visit(it, depth + 1) }
                }
            } finally { node.recycle() }
        }
        val root = instrumentation.uiAutomation.rootInActiveWindow
        val rootPresent = root != null
        root?.let { visit(it, 0) }
        File(directory, "phone-unlock-pre-entry.json").writeText(JSONObject()
            .put("schema", "mouse659-cross-unlock-ui/v1").put("capturedBeforePinEntry", true)
            .put("requestState", requestState).put("screenOn", device.isScreenOn)
            .put("keyguardLocked", keyguard.isKeyguardLocked).put("deviceLocked", keyguard.isDeviceLocked)
            .put("secureConfigured", keyguard.isDeviceSecure).put("activeWindowPresent", rootPresent)
            .put("nodeLimit", 128).put("truncated", truncated).put("nodes", nodes).toString())
    }
    private fun playback(kind: String): Boolean {
        val text = device.findObject(By.res("tv_playback_state"))?.text.orEmpty()
        return if (kind == "playing") text.contains("is playing") || text.contains("воспроизводится") else text.contains("paused") || text.contains("на паузе")
    }
    private fun state(directory: File, nonce: String, phase: String, proof: JSONObject? = null) {
        val value = JSONObject().put("nonce", nonce).put("phase", phase).put("physicalPhoneVerified", false).put("physicalTvVerified", false)
        if (proof != null) value.put("proof", proof)
        val temporary = File(directory, "state.json.tmp"); temporary.writeText(value.toString())
        assertTrue(temporary.renameTo(File(directory, "state.json")))
    }
    private fun eventually(label: String, timeout: Long, check: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < end) { if (check()) return; SystemClock.sleep(100) }
        fail(label)
    }
    private fun hideIme() {
        instrumentation.runOnMainSync {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<TvActivity>().forEach { activity ->
                androidx.core.view.WindowCompat.getInsetsController(activity.window, activity.window.decorView).hide(androidx.core.view.WindowInsetsCompat.Type.ime())
            }
        }
        device.waitForIdle(500)
    }
    private fun action(tag: String): UiObject2 {
        device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
        repeat(8) {
            scrollPage(down = false)
            device.waitForIdle(250)
            device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
        }
        repeat(10) {
            device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
            scrollPage(down = true)
            device.waitForIdle(300)
        }
        return device.wait(Until.findObject(By.res(tag)), 15000) ?: error("Actual phone control missing: $tag")
    }
    private fun scrollPage(down: Boolean) {
        val x = device.displayWidth - 8
        val top = device.displayHeight / 4; val bottom = device.displayHeight * 3 / 4
        device.swipe(x, if (down) bottom else top, x, if (down) top else bottom, 16)
    }
}
