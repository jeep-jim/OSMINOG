package black.mouse.home.tv

import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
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
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.MainActivity
import black.mouse.home.port.PortActivity
import black.mouse.home.port.PortEntryActivity
import black.mouse.home.port.PortService
import black.mouse.tvlink.TvProtocol
import black.mouse.tvlink.TvServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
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
    private val tvId = UUID.randomUUID().toString().replace("-", "")
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }

    private fun <T> onMain(block: () -> T): T {
        val result = AtomicReference<T>()
        instrumentation.runOnMainSync { result.set(block()) }
        return result.get()
    }

    private fun eventually(message: String, timeout: Long = 15000, predicate: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + timeout
        while (!predicate() && SystemClock.elapsedRealtime() < until) SystemClock.sleep(100)
        assertTrue(message, predicate())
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
        repeat(7) {
            scrollPage(down = false)
            device.waitForIdle(300)
            device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
        }
        repeat(9) {
            device.findObject(By.res(tag))?.takeIf { it.visibleBounds.height() > 0 }?.let { return it }
            scrollPage(down = true)
            device.waitForIdle(500)
        }
        return device.wait(Until.findObject(By.res(tag)), 10000) ?: error("Visible TV control missing: $tag")
    }
    private fun scrollPage(down: Boolean) {
        // The central touchpad deliberately consumes drags. Use the page gutter.
        val x = device.displayWidth - 8
        val top = device.displayHeight / 4; val bottom = device.displayHeight * 3 / 4
        device.swipe(x, if (down) bottom else top, x, if (down) top else bottom, 16)
    }
    private fun launch(url: String = "", send: Boolean = false) {
        context.startActivity(Intent(context, TvActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("profileKey", profile).putExtra("url", url).putExtra("sendOnConnect", send))
        assertTrue(device.wait(Until.hasObject(By.res("tv_port")), 15000))
    }
    private fun finishPort() {
        instrumentation.runOnMainSync {
            for (stage in listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED)) {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                    .filter { it is TvActivity || it is PortEntryActivity || it is PortActivity }.forEach { it.finish() }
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
        action("tv_pairing_link").text = link
        hideIme()
        action("tv_pair").click()
        eventually("The installed phone must complete encrypted pairing") { connected.get() == 1 && grants.size == 1 }
        eventually("Approved pairing must be remembered securely") { runCatching { TvPairStore(context, profile).read().size == 1 }.getOrDefault(false) }
    }
    private fun capture(name: String, facts: JSONObject) {
        device.waitForIdle(1000)
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        facts.put("fixture", true).put("physicalPhoneVerified", false).put("physicalTvVerified", false)
        File(evidence, "$name.json").writeText(facts.toString(2))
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
        assertEquals(listOf(PortService::class.java.name), services.filter { it.name.contains(".port.") }.map { it.name })
        val portService = services.single { it.name == PortService::class.java.name }
        assertFalse(portService.exported)
        if (Build.VERSION.SDK_INT >= 29) assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC, portService.foregroundServiceType)
        assertFalse(services.any { it.name.endsWith("PortAccessibility") || it.name.endsWith("PortNotifications") })
        val forbidden = setOf("android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION", "android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE", "android.permission.READ_PHONE_STATE",
            "android.permission.BIND_ACCESSIBILITY_SERVICE", "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE")
        assertTrue(info.requestedPermissions.orEmpty().none { it in forbidden })
        assertTrue(info.activities.orEmpty().any { it.name == TvActivity::class.java.name && !it.exported })
        val portActivities = info.activities.orEmpty().filter { it.name.contains(".port.") }
        assertEquals(setOf(PortActivity::class.java.name, PortEntryActivity::class.java.name), portActivities.map { it.name }.toSet())
        assertTrue(portActivities.none { it.exported })
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
        HomeNativeNavigation.completeWelcomeIfShown(device)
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
        context.startActivity(Intent(context, PortEntryActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("profileKey", currentProfile))
        val tvChoice = requireNotNull(device.wait(Until.findObject(By.res(context.packageName, "port_television")), 15000))
        assertNotNull(device.findObject(By.res(context.packageName, "port_home_share")))
        capture("home59-port-entry", JSONObject().put("newIsolatedHomePort", true).put("tvAndHomeChoicesVisible", true))
        tvChoice.click()
        assertTrue(device.wait(Until.hasObject(By.res("tv_port")), 15000))
        assertNotNull(action("tv_scan")); assertNotNull(action("tv_find_dlna"))
        assertNotNull(action("tv_browser"))
        assertFalse(device.hasObject(By.textContains("Mouse Port")))
        capture("home59-tv-retired-phone", JSONObject().put("oldPhoneServicesAbsent", true).put("oldPhonePermissionsAbsent", true)
            .put("tvEntryVisible", true).put("newIsolatedHomePort", true).put("portComponentsNonExported", true))
        device.pressBack()
        val returnedChoice = requireNotNull(device.wait(Until.findObject(By.res(context.packageName, "port_television")), 15000))
        assertNotNull(device.findObject(By.res(context.packageName, "port_home_share")))
        returnedChoice.click()
        assertTrue(device.wait(Until.hasObject(By.res("tv_port")), 15000))
        val homeButton = action("tv_browser")
        assertTrue("The local return action is named Home",
            homeButton.findObject(By.text("Дом")) != null || homeButton.findObject(By.text("Home")) != null)
        homeButton.click()
        eventually("Home returns to the existing owner, bypassing the Port chooser") {
            var restored = false
            instrumentation.runOnMainSync {
                val ownerResumed = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .any { it === homeOwner }
                val childrenClosed = listOf(Stage.CREATED, Stage.STARTED, Stage.RESUMED, Stage.PAUSED, Stage.STOPPED).all { stage ->
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                        .none { it is TvActivity || it is PortEntryActivity }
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
                assertTrue("The Home action clears the intermediate TV and Port chooser activities",
                    ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(stage)
                        .none { it is TvActivity || it is PortEntryActivity })
            }
        }
        capture("home59-tv-home-return", JSONObject().put("backReturnsToPortChooser", true)
            .put("homeReturnsToExistingOwner", true).put("roomAndWindowSelectionPreserved", true))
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
            device.pressHome()
            assertTrue("A second real Home stops that same pending controller", pendingStopped.await(15, TimeUnit.SECONDS))
            assertTrue("The second Home interrupts the four-second discovery wait",
                pendingStoppedAt.get() - pendingStartedAt.get() in 0L..3999L)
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
