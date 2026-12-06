package black.mouse.home.tv

import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.os.Build
import android.os.SystemClock
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.core.graphics.ColorUtils
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleCallback
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.StaleObjectException
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.MainActivity
import black.mouse.tvlink.TvProtocol
import black.mouse.tvlink.TvServer
import org.json.JSONObject
import org.json.JSONArray
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.Rule
import org.junit.runner.RunWith
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.Collections
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import java.util.function.BooleanSupplier
import java.util.function.Consumer

/** Installed phone UI against an actual encrypted TCP fixture, not a physical-TV claim. */
@RunWith(AndroidJUnit4::class)
class TvPortNativeTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val profile = "guest-" + UUID.randomUUID()
    private var receiver: TvServer? = null
    private val grants = ConcurrentHashMap<String, String>()
    private val commands = CopyOnWriteArrayList<Map<String, Any>>()
    private val approvals = AtomicInteger()
    private val connected = AtomicInteger()
    private val acceptedConnections = AtomicInteger()
    private var pairingInputWritten = false
    private val tvId = UUID.randomUUID().toString().replace("-", "")
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }

    private fun <T> onMain(block: () -> T): T {
        val result = AtomicReference<T>()
        instrumentation.runOnMainSync { result.set(block()) }
        return result.get()
    }

    private fun eventually(message: String, timeout: Long = 15000, predicate: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + timeout
        fun observed(): Boolean {
            // Foreground UI state needs the rule's clock; screen-off/STOPPED TCP
            // assertions must still observe the real lifecycle without a UI root.
            if (device.isScreenOn && onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .any { it is TvActivity || it is MainActivity }
            }) settleTvUi()
            return predicate()
        }
        while (SystemClock.elapsedRealtime() < until) {
            val ready = observed()
            if (ready && SystemClock.elapsedRealtime() < until) return
            val remaining = until - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        recordTimeout(message)
        fail(message)
    }
    private fun recordTimeout(message: String) {
        // Failure-only facts from this isolated receiver. Never capture a typed
        // pairing grant, screen pixels, hierarchy text, URLs or stored keys.
        runCatching {
            val owned = onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<TvActivity>().singleOrNull()?.intent?.getStringExtra("profileKey") == profile
            }
            val controls = JSONArray()
            if (owned) {
                if (Build.VERSION.SDK_INT >= 34) instrumentation.uiAutomation.clearCache()
                for (tag in listOf("tv_touchpad", "tv_mode_touchpad", "tv_mode_buttons", "tv_disconnect")) {
                    val node = device.findObject(By.res(tag).pkg(context.packageName))
                    try {
                        controls.put(JSONObject().put("tag", tag).put("present", node != null)
                            .put("enabled", node?.isEnabled ?: false).put("selected", node?.isSelected ?: false))
                    } finally { node?.recycle() }
                }
            }
            val observedCommands = JSONArray(commands.map { command ->
                JSONObject().put("action", command["action"]).put("operation", command["operation"])
            })
            val facts = JSONObject().put("schema", "mouse-home61-tv-timeout/v1").put("fixture", true)
                .put("message", message).put("screenOn", device.isScreenOn).put("ownedActivityResumed", owned)
                .put("connections", connected.get()).put("acceptedConnections", acceptedConnections.get())
                .put("approvals", approvals.get()).put("commands", observedCommands).put("controls", controls)
                .put("physicalPhoneVerified", false).put("physicalTvVerified", false)
            File(evidence, "home61-tv-timeout-${SystemClock.elapsedRealtime()}.json").writeText(facts.toString(2))
        }
    }
    private fun hideIme() {
        instrumentation.runOnMainSync {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<TvActivity>().forEach { activity ->
                androidx.core.view.WindowCompat.getInsetsController(activity.window, activity.window.decorView).hide(androidx.core.view.WindowInsetsCompat.Type.ime())
            }
        }
        settleTvUi()
        device.waitForIdle(500)
    }
    private fun settleTvUi() {
        // The contrast rule owns Compose's frame clock for all three tests.
        // UiAutomator waits alone do not apply pending state such as manual=true.
        compose.waitForIdle()
        assertTrue("Fresh public accessibility is required on the owned API36 emulator", Build.VERSION.SDK_INT >= 34)
        assertTrue("The current TV accessibility tree must be readable", instrumentation.uiAutomation.clearCache())
    }
    private fun visibleAction(tag: String): UiObject2? = try {
        device.findObject(By.res(tag).pkg(context.packageName))?.takeIf {
            it.isEnabled && it.visibleBounds.width() > 0 && it.visibleBounds.height() > 0
        }
    } catch (_: StaleObjectException) { null }
    private fun action(tag: String): UiObject2 {
        settleTvUi()
        visibleAction(tag)?.let { return it }
        repeat(7) {
            scrollPage(down = false)
            settleTvUi()
            device.waitForIdle(300)
            visibleAction(tag)?.let { return it }
        }
        repeat(9) {
            settleTvUi()
            visibleAction(tag)?.let { return it }
            scrollPage(down = true)
            settleTvUi()
            device.waitForIdle(500)
        }
        val deadline = SystemClock.elapsedRealtime() + 10000
        while (SystemClock.elapsedRealtime() < deadline) {
            settleTvUi()
            if (SystemClock.elapsedRealtime() >= deadline) break
            visibleAction(tag)?.let { if (SystemClock.elapsedRealtime() < deadline) return it }
            val remaining = deadline - SystemClock.elapsedRealtime()
            if (remaining > 0) SystemClock.sleep(minOf(100, remaining))
        }
        // Capture only this isolated pre-input fixture, never a typed pairing grant.
        if (!pairingInputWritten && tag == "tv_pairing_link" && onMain {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<TvActivity>().singleOrNull()?.let {
                    it.intent.getStringExtra("profileKey") == profile && it.hasWindowFocus() &&
                        it.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE == 0
                } == true
        }) runCatching {
            capture("tv-native-action-missing-${SystemClock.elapsedRealtime()}",
                JSONObject().put("missingTag", tag).put("beforePairingInput", true))
        }
        error("Visible TV control missing: $tag")
    }
    private fun scrollPage(down: Boolean) {
        // The central touchpad deliberately consumes drags. Use the page gutter.
        val x = device.displayWidth - 8
        val top = device.displayHeight / 4; val bottom = device.displayHeight * 3 / 4
        device.swipe(x, if (down) bottom else top, x, if (down) top else bottom, 16)
    }
    private fun launch(url: String = "", send: Boolean = false) {
        pairingInputWritten = false
        context.startActivity(Intent(context, TvActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("profileKey", profile).putExtra("url", url).putExtra("sendOnConnect", send))
        assertTrue(HomeNativeNavigation.await(device, Until.hasObject(By.res("tv_port").pkg(context.packageName)),
            15000, settle = compose::waitForIdle))
    }
    private fun finishPort() {
        instrumentation.runOnMainSync {
            for (stage in listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)) {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                    .filter { it is TvActivity }.forEach { it.finish() }
            }
        }
        instrumentation.waitForIdleSync()
    }
    private fun startReceiver(): String {
        val host = Collections.list(NetworkInterface.getNetworkInterfaces()).flatMap { Collections.list(it.inetAddresses) }
            .filterIsInstance<Inet4Address>().first { it.isSiteLocalAddress }.hostAddress!!
        receiver = TvServer(tvId, "Mouse TV fixture", object : TvServer.PairStore {
            override fun key(id: String) = grants[id]
            override fun save(id: String, key: String, label: String) { grants[id] = key }
            override fun remove(id: String) { grants.remove(id) }
            override fun clear() { grants.clear() }
        }, object : TvServer.Listener {
            override fun onApproval(request: TvServer.Approval) { approvals.incrementAndGet(); request.approve() }
            override fun onConnection(label: String, active: Boolean) {
                if (active) acceptedConnections.incrementAndGet()
                connected.addAndGet(if (active) 1 else -1)
            }
            override fun onCommand(command: Map<String, Any>, authorized: BooleanSupplier, reply: Consumer<Map<String, Any>>) {
                if (!authorized.asBoolean) return
                commands.add(command.toMap())
                val state = TvProtocol.idleState().toMutableMap()
                if (command["action"] == "openUrl") { state["url"] = command["url"]!!; state["view"] = "page"; state["status"] = "opened"; state["fullscreen"] = true }
                reply.accept(mapOf("status" to "executed", "state" to state))
            }
        })
        return requireNotNull(receiver).createPairing(host).endpoint.toQr()
    }
    private fun pair(link: String) {
        action("tv_manual").click()
        val input = action("tv_pairing_link")
        pairingInputWritten = true
        input.text = link
        hideIme()
        action("tv_pair").click()
        eventually("The installed phone must complete encrypted pairing") { connected.get() == 1 && grants.size == 1 }
        eventually("Approved pairing must be remembered securely") { runCatching { TvPairStore(context, profile).read().size == 1 }.getOrDefault(false) }
    }
    private fun capture(name: String, facts: JSONObject) {
        settleTvUi()
        device.waitForIdle(1000)
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        facts.put("fixture", true).put("physicalPhoneVerified", false).put("physicalTvVerified", false)
        File(evidence, "$name.json").writeText(facts.toString(2))
    }

    private fun verifyRemoteTextInBothThemes(home: MainActivity) {
        val originalTheme = onMain { home.home.theme }
        val rows = JSONArray()
        val proof = JSONObject().put("schema", "mouse-home61-tv-contrast/v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("physicalTvVerified", false).put("observations", rows)
        val tags = listOf("tv_intro_title", "tv_intro_body", "tv_mouse_title", "tv_mouse_body", "tv_other_title", "tv_other_body")
        try {
            for (theme in listOf("light", "dark")) {
                onMain { home.home.chooseTheme(theme) }
                launch()
                compose.waitForIdle()
                val dark = onMain {
                    val owner = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                        .filterIsInstance<TvActivity>().single()
                    assertEquals("Only the isolated remote fixture may be captured", profile, owner.intent.getStringExtra("profileKey"))
                    owner.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
                }
                assertEquals("The phone remote follows the saved Home appearance", theme == "dark", dark)
                val gradient = if (dark) listOf(0xFF25272B.toInt(), 0xFF292534.toInt())
                    else listOf(0xFFF8ECEE.toInt(), 0xFFD2DFEC.toInt())
                for (tag in tags) {
                    val text = compose.onNodeWithTag(tag, useUnmergedTree = true).performScrollTo().assertIsDisplayed()
                    val layouts = mutableListOf<TextLayoutResult>()
                    text.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { action -> assertTrue(action(layouts)) }
                    assertEquals("Observe the actual laid-out native text", 1, layouts.size)
                    val color = layouts.single().layoutInput.style.color
                    assertTrue("Every plain remote label needs a resolved opaque foreground", color != Color.Unspecified && color.alpha == 1f)
                    val argb = color.toArgb()
                    val ratios = gradient.map { ColorUtils.calculateContrast(argb, it) }
                    assertTrue("$theme $tag must contrast with the complete real gradient", ratios.all { it >= 4.5 })
                    assertTrue("Fresh public accessibility is required on the owned API36 emulator", Build.VERSION.SDK_INT >= 34)
                    instrumentation.uiAutomation.clearCache()
                    val bounds = requireNotNull(device.findObject(By.res(tag).pkg(context.packageName))).visibleBounds
                    val name = "home61-tv-$theme-${tag.removePrefix("tv_")}.png"
                    assertTrue(device.takeScreenshot(File(evidence, name)))
                    val bitmap = requireNotNull(BitmapFactory.decodeFile(File(evidence, name).absolutePath))
                    val observation = try {
                        assertTrue("The whole observed text rectangle belongs to the screenshot", bounds.left >= 0 && bounds.top >= 0 &&
                            bounds.right <= bitmap.width && bounds.bottom <= bitmap.height && bounds.width() > 0 && bounds.height() > 0)
                        var ink = 0
                        val backgrounds = mutableMapOf<Int, Int>()
                        for (y in bounds.top until bounds.bottom) for (x in bounds.left until bounds.right) {
                            val pixel = bitmap.getPixel(x, y)
                            val distance = maxOf(kotlin.math.abs(android.graphics.Color.red(pixel) - android.graphics.Color.red(argb)),
                                kotlin.math.abs(android.graphics.Color.green(pixel) - android.graphics.Color.green(argb)),
                                kotlin.math.abs(android.graphics.Color.blue(pixel) - android.graphics.Color.blue(argb)))
                            if (distance <= 18) ink++ else backgrounds[pixel] = (backgrounds[pixel] ?: 0) + 1
                        }
                        val background = requireNotNull(backgrounds.maxByOrNull { it.value })
                        val contrast = ColorUtils.calculateContrast(argb, background.key)
                        assertTrue("The screenshot must contain the resolved glyph ink", ink >= 8)
                        assertTrue("The observed background and glyph ink must be readable", background.value >= 8 && contrast >= 4.5)
                        JSONObject().put("theme", theme).put("tag", tag).put("darkConfiguration", dark)
                            .put("textArgb", argb).put("gradientArgb", JSONArray(gradient)).put("gradientContrast", JSONArray(ratios))
                            .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                            .put("screenshot", name).put("screenshotWidth", bitmap.width).put("screenshotHeight", bitmap.height)
                            .put("sampledPixels", bounds.width() * bounds.height()).put("inkPixels", ink)
                            .put("backgroundArgb", background.key).put("backgroundPixels", background.value).put("contrast", contrast)
                    } finally { bitmap.recycle() }
                    rows.put(observation)
                }
                finishPort()
            }
            assertEquals(12, rows.length())
            proof.put("passed", true)
            File(evidence, "home61-tv-contrast.json").writeText(proof.toString(2))
        } catch (failure: Throwable) {
            proof.put("passed", false).put("failure", failure.javaClass.simpleName)
            File(evidence, "home61-tv-contrast-failed.json").writeText(proof.toString(2))
            throw failure
        } finally {
            finishPort()
            onMain { home.home.chooseTheme(originalTheme) }
        }
    }
    @After fun cleanup() {
        device.wakeUp(); device.pressMenu()
        finishPort(); receiver?.close()
        runCatching { TvPairStore(context, profile).forget(tvId) }
    }

    @Test fun phoneControlServicesAndPermissionsAreRemoved() {
        @Suppress("DEPRECATION")
        val info = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SERVICES or PackageManager.GET_PERMISSIONS or PackageManager.GET_ACTIVITIES)
        val services = info.services.orEmpty()
        assertTrue("No screen-share service is packaged", services.none { it.name.contains(".port.") })
        assertFalse(services.any { it.name.endsWith("PortAccessibility") || it.name.endsWith("PortNotifications") })
        val forbidden = setOf("android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION", "android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE", "android.permission.READ_PHONE_STATE",
            "android.permission.BIND_ACCESSIBILITY_SERVICE", "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE")
        assertTrue(info.requestedPermissions.orEmpty().none { it in forbidden })
        assertTrue(info.activities.orEmpty().any { it.name == TvActivity::class.java.name && !it.exported })
        val portActivities = info.activities.orEmpty().filter { it.name.contains(".port.") }
        assertTrue("No Port chooser or screen activity is packaged", portActivities.isEmpty())
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        HomeNativeNavigation.completeWelcomeIfShown(device, settle = compose::waitForIdle)
        eventually("The ordinary Home has a restored profile before opening Port") {
            var ready = false
            instrumentation.runOnMainSync {
                ready = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().any { it.accountReady && !it.startupLocked && it.home.welcomeComplete && !it.home.privateMode }
            }
            ready
        }
        val currentProfile = requireNotNull(context.getSharedPreferences("mouse-home-preferences", 0).getString("profile", null))
        lateinit var homeOwner: MainActivity
        lateinit var originalRooms: List<String>
        lateinit var originalWindows: List<String>
        lateinit var originalRoom: String
        lateinit var originalWindow: String
        instrumentation.runOnMainSync {
            homeOwner = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().single()
            originalRooms = homeOwner.home.rooms.map { it.id }
            originalWindows = homeOwner.home.windows.map { it.id }
            originalRoom = homeOwner.home.activeRoomId
            originalWindow = homeOwner.home.activeWindowId
        }
        HomeNativeNavigation.action(device, "home_quick_tv", settle = compose::waitForIdle).click()
        assertTrue(HomeNativeNavigation.await(device, Until.hasObject(By.res("tv_port").pkg(context.packageName)),
            15000, settle = compose::waitForIdle))
        assertNotNull(action("tv_scan")); assertNotNull(action("tv_find_dlna"))
        assertNotNull(action("tv_browser"))
        assertFalse(device.hasObject(By.textContains("Mouse Port")))
        capture("home60-tv-retired-screen", JSONObject().put("oldPhoneServicesAbsent", true).put("oldPhonePermissionsAbsent", true)
            .put("tvEntryVisible", true).put("portComponentsAbsent", true).put("directHomeTvEntry", true))
        device.pressBack()
        assertTrue(HomeNativeNavigation.await(device, Until.hasObject(By.res("home_address").pkg(context.packageName)),
            15000, settle = compose::waitForIdle))
        HomeNativeNavigation.action(device, "home_quick_tv", settle = compose::waitForIdle).click()
        assertTrue(HomeNativeNavigation.await(device, Until.hasObject(By.res("tv_port").pkg(context.packageName)),
            15000, settle = compose::waitForIdle))
        val homeButton = action("tv_browser")
        assertTrue("The local return action is named Home",
            homeButton.findObject(By.text("Дом")) != null || homeButton.findObject(By.text("Home")) != null)
        homeButton.click()
        eventually("Home returns to the existing owner, without a Port chooser") {
            var restored = false
            instrumentation.runOnMainSync {
                val ownerResumed = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .any { it === homeOwner }
                val childrenClosed = listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED).all { stage ->
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                        .none { it is TvActivity }
                }
                restored = ownerResumed && childrenClosed
            }
            restored
        }
        instrumentation.runOnMainSync {
            assertEquals(currentProfile, homeOwner.home.profileKey)
            assertEquals(originalRooms, homeOwner.home.rooms.map { it.id })
            assertEquals(originalWindows, homeOwner.home.windows.map { it.id })
            assertEquals(originalRoom, homeOwner.home.activeRoomId)
            assertEquals(originalWindow, homeOwner.home.activeWindowId)
            for (stage in listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)) {
                assertTrue("The Home action clears the TV activity",
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                        .none { it is TvActivity })
            }
        }
        capture("home60-tv-home-return", JSONObject().put("backReturnsToHome", true)
            .put("homeReturnsToExistingOwner", true).put("roomAndWindowSelectionPreserved", true))
        verifyRemoteTextInBothThemes(homeOwner)
    }

    @Test fun realPhoneUiPairsSendsLinkAndDpadThenReconnectsAfterScreenOff() {
        val link = startReceiver()
        launch("https://example.invalid/owner-selected-film")
        pair(link)
        eventually("Connecting must reveal the actual receiver cursor") { commands.any { it["action"] == "pointer" && it["operation"] == "show" } }
        val pad = action("tv_touchpad").visibleBounds
        device.swipe(pad.centerX(),pad.centerY(),pad.left+24,pad.top+30,16)
        eventually("Touchpad must transmit signed left/up motion") { commands.any { it["action"] == "pointer" && it["operation"] == "move" && (it["dx"] as Number).toInt()<0 && (it["dy"] as Number).toInt()<0 } }
        action("tv_pointer_click").click()
        eventually("Pointer click must reach the authorized TV") { commands.any { it["action"] == "pointer" && it["operation"] == "click" } }
        action("tv_pointer_scroll_down").click()
        eventually("Pointer scroll must reach the authorized TV") { commands.any { it["action"] == "pointer" && it["operation"] == "scroll" && (it["dy"] as Number).toInt()>0 } }
        action("tv_send_url").click()
        eventually("The encrypted receiver must receive exactly one explicit URL") { commands.count { it["action"] == "openUrl" } == 1 }
        val open = commands.first { it["action"] == "openUrl" }
        assertEquals("https://example.invalid/owner-selected-film", open["url"]); assertEquals(true, open["fullscreen"])
        action("tv_mode_buttons").click(); action("tv_key_ok").click()
        eventually("D-pad OK must traverse the real encrypted channel") { commands.any { it["action"] == "key" && it["key"] == "ok" } }
        device.sleep()
        eventually("Screen-off must release the phone control connection") { connected.get() == 0 }
        assertEquals(1, commands.count { it["action"] == "openUrl" })
        assertFalse(commands.any { it["action"] == "media" })
        device.wakeUp(); device.pressMenu()
        eventually("The remembered pairing must reconnect after wake") { connected.get() == 1 }
        assertEquals(1, approvals.get())

        // The TCP fixture deliberately does not advertise NSD. Returning therefore
        // enters the actual four-second discovery path before using its saved endpoint.
        val controller = onMain {
            requireNotNull(ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<TvActivity>().singleOrNull())
        }
        device.pressHome()
        eventually("Real Home stops this controller and releases its encrypted connection") {
            connected.get() == 0 && onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.STOPPED).any { it === controller }
            }
        }
        val acceptedBeforeInterruption = acceptedConnections.get()
        val pendingResumed = CountDownLatch(1)
        val pendingStopped = CountDownLatch(1)
        val pendingStartedAt = AtomicLong()
        val pendingStoppedAt = AtomicLong()
        val observer = ActivityLifecycleCallback { activity, stage ->
            if (activity === controller) when (stage) {
                Stage.STARTED -> pendingStartedAt.set(SystemClock.elapsedRealtime())
                Stage.RESUMED -> pendingResumed.countDown()
                Stage.STOPPED -> if (pendingStartedAt.get() != 0L) {
                    pendingStoppedAt.set(SystemClock.elapsedRealtime()); pendingStopped.countDown()
                }
                else -> Unit
            }
        }
        fun returnToSameController() {
            context.startActivity(Intent(context, TvActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                .putExtra("profileKey", profile).putExtra("url", "https://example.invalid/owner-selected-film"))
        }
        onMain { ActivityLifecycleMonitorRegistry.getInstance().addLifecycleCallback(observer) }
        try {
            returnToSameController()
            assertTrue("The same controller really resumes during discovery", pendingResumed.await(15, TimeUnit.SECONDS))
            assertEquals("The interrupted attempt has not established another encrypted connection", acceptedBeforeInterruption, acceptedConnections.get())
            assertEquals(0, connected.get())
            // UiAutomator 2.3.0 waits for idle before injecting HOME. This real
            // interruption must not wait for discovery/its progress UI to finish.
            val configurator = Configurator.getInstance()
            val originalIdleTimeout = configurator.getWaitForIdleTimeout()
            configurator.setWaitForIdleTimeout(0L)
            val homeCallStartedAt = SystemClock.elapsedRealtime()
            val homeWindowContentEventObserved = try { device.pressHome() }
                finally { configurator.setWaitForIdleTimeout(originalIdleTimeout) }
            val homeCallReturnedAt = SystemClock.elapsedRealtime()
            val stopped = pendingStopped.await(15, TimeUnit.SECONDS)
            val startedAt = pendingStartedAt.get()
            val stoppedAt = pendingStoppedAt.get()
            val elapsed = stoppedAt - startedAt
            val timing = JSONObject().put("schema", "mouse-home62-tv-discovery-interruption/v1").put("fixture", true)
                .put("startedAtMs", startedAt).put("stoppedAtMs", stoppedAt).put("elapsedMs", elapsed)
                .put("homeCallStartedAtMs", homeCallStartedAt).put("homeCallReturnedAtMs", homeCallReturnedAt)
                .put("homeWindowContentEventObserved", homeWindowContentEventObserved).put("stopped", stopped)
            // Preserve timing before either assertion and before @After cleanup.
            // pressHome's boolean observes a content event, not key injection.
            runCatching { File(evidence, "home62-tv-discovery-interruption.json").writeText(timing.toString(2)) }
            assertTrue("A second real Home stops that same pending controller: $timing", stopped)
            assertTrue("The second Home interrupts the four-second discovery wait: $timing", elapsed in 0L..3999L)
            assertEquals("No connection completed during the interrupted discovery", acceptedBeforeInterruption, acceptedConnections.get())
        } finally {
            onMain { ActivityLifecycleMonitorRegistry.getInstance().removeLifecycleCallback(observer) }
        }
        returnToSameController()
        eventually("Approved target reconnects after an intervening stop during discovery") {
            connected.get() == 1 && onMain {
                !controller.isFinishing && !controller.isDestroyed &&
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).any { it === controller }
            }
        }
        assertEquals("Only the final return establishes a new encrypted connection", acceptedBeforeInterruption + 1, acceptedConnections.get())
        assertEquals("Interrupted reconnect needs no new TV approval", 1, approvals.get())
        assertEquals("Returning never resends the owner's URL", 1, commands.count { it["action"] == "openUrl" })
        assertFalse("Returning never invents a playback command", commands.any { it["action"] == "media" })
        capture("home59-tv-phone-control", JSONObject().put("realEncryptedSocket", true).put("localReceiverFixture", true)
            .put("explicitUrlCommands", 1).put("dpadOkReceived", true).put("phoneScreenOffDisconnect", true)
            .put("wakeReconnectedWithoutNewApproval", true).put("automaticPlaybackStopSent", false)
            .put("pendingReconnectSurvivesSecondStop", true).put("sameActivityReturned", true)
            .put("pendingDiscoveryInterruptedMillis", pendingStoppedAt.get() - pendingStartedAt.get())
            .put("interruptedBeforeConnect", true).put("pairingApprovals", approvals.get())
            .put("pointerShownOnConnection", true).put("touchpadSignedMotion", true).put("pointerClickReceived", true).put("pointerScrollReceived", true))
    }

    @Test fun savedPairOpensRequestedLinkOnceAndInvalidQrNeverConnects() {
        val link = startReceiver()
        launch(); pair(link); finishPort()
        eventually("Control connection must close with the phone Activity") { connected.get() == 0 }
        launch("https://example.invalid/one-click-film", true)
        eventually("The explicit one-click request must use the remembered TV") { commands.count { it["action"] == "openUrl" } == 1 }
        assertEquals(1, approvals.get()); assertEquals("https://example.invalid/one-click-film", commands.single { it["action"] == "openUrl" }["url"])
        action("tv_disconnect").click()
        eventually("Disconnect must close control") { connected.get() == 0 }
        action("tv_manual").click(); action("tv_pairing_link").text = "mouse-port://connect?token=old-phone-grant"; hideIme(); action("tv_pair").click()
        SystemClock.sleep(500)
        assertEquals(0, connected.get()); assertEquals(1, approvals.get())
        assertEquals(1, commands.count { it["action"] == "openUrl" })
        capture("home59-tv-one-click", JSONObject().put("rememberedPairUsed", true).put("requestedUrlCount", 1)
            .put("oldPhoneQrRejected", true).put("disconnectStoppedOnlyControl", true))
    }
}
