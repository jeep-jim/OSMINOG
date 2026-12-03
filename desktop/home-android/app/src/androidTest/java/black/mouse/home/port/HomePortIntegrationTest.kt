package black.mouse.home.port

import android.Manifest
import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import android.os.Build
import android.provider.Settings
import android.view.ViewGroup
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.EditText
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.MainActivity
import black.mouse.home.BuildConfig
import black.mouse.home.R
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Actual integrated Activities, native owner consent and preserved browser state. */
@RunWith(AndroidJUnit4::class)
class HomePortIntegrationTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var browser: MainActivity
    private var launcherResolution = JSONObject()

    @Before fun openBrowser() {
        context.stopService(Intent(context, PortService::class.java))
        context.startActivity(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        HomeNativeNavigation.completeWelcomeIfShown(device)
        waitFor("Home must restore its real local profile") {
            val activity = resumed()
            activity is MainActivity && activity.accountReady && !activity.startupLocked
        }
        browser = resumed() as MainActivity
        instrumentation.runOnMainSync { if (browser.home.privateMode) browser.controller.closePrivate() }
        assertTrue(device.wait(Until.hasObject(By.res("home_address")), 15000))
    }

    @After fun finishPort() {
        instrumentation.runOnMainSync {
            val monitor = ActivityLifecycleMonitorRegistry.getInstance()
            listOf(Stage.RESUMED, Stage.PAUSED, Stage.STOPPED).flatMap { monitor.getActivitiesInStage(it) }
                .filterIsInstance<PortActivity>().distinct().forEach { it.finish() }
        }
        context.stopService(Intent(context, PortService::class.java))
        instrumentation.waitForIdleSync()
        waitFor("Port must stop before the next native fixture") { PortService.current == null }
    }

    private fun resumed(): Activity? {
        var activity: Activity? = null
        instrumentation.runOnMainSync {
            activity = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).singleOrNull()
        }
        return activity
    }

    private fun waitFor(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 20000
        while (!condition() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue(message, condition())
    }

    /** No field contents are written: only native identity, geometry and policy flags. */
    private fun boundaryEvidence(grant: PortBrowserAccess.Snapshot, target: AccessibilityNodeInfo, nodes: List<AccessibilityNodeInfo>) {
        fun row(node: AccessibilityNodeInfo): JSONObject {
            val bounds = Rect(); node.getBoundsInScreen(bounds)
            return JSONObject().put("class", node.className?.toString()).put("package", node.packageName?.toString())
                .put("windowId", node.windowId).put("bounds", bounds.flattenToString()).put("visible", node.isVisibleToUser)
                .put("password", node.isPassword).put("inputType", node.inputType).put("editable", node.isEditable)
                .put("sensitive", Build.VERSION.SDK_INT >= 34 && node.isAccessibilityDataSensitive)
                .put("owned", grant.owns(node)).put("actualWebRoot", grant.isWebRoot(node))
        }
        val parents = JSONArray()
        var cursor: AccessibilityNodeInfo? = AccessibilityNodeInfo.obtain(target)
        try {
            var depth = 0
            while (cursor != null && depth++ < 64) {
                val current = requireNotNull(cursor)
                parents.put(row(current))
                val parent = current.parent; current.recycle(); cursor = parent
            }
        } finally { cursor?.recycle() }
        val evidence = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
        val data = JSONObject().put("fixture", true).put("grantWindowId", grant.windowId).put("generation", grant.generation)
            .put("stillCurrent", PortBrowserAccess.isCurrent(grant.generation)).put("grantBounds", grant.bounds.flattenToString())
            .put("ordinaryAncestors", parents).put("nativeTree", JSONArray().apply { nodes.forEach { put(row(it)) } })
        File(evidence, "port-browser-boundary.json").writeText(data.toString(2))
        assertTrue(device.takeScreenshot(File(evidence, "port-browser-boundary.png")))
        device.dumpWindowHierarchy(File(evidence, "port-browser-boundary.xml"))
    }

    private fun openPort(): PortActivity {
        HomeNativeNavigation.action(device, "home_menu").click()
        HomeNativeNavigation.continueAction(device, "home_port").click()
        waitFor("The browser menu must open the integrated Port Activity") { resumed() is PortActivity && PortService.current != null }
        val activity = resumed() as PortActivity
        assertTrue(device.wait(Until.hasObject(By.text(activity.getString(R.string.port_scan_qr))), 15000))
        return activity
    }

    private fun portAction(id: Int): UiObject2 {
        val name = context.resources.getResourceName(id)
        val found = device.findObject(By.res(name))
        if (found == null || found.visibleBounds.isEmpty) {
            assertTrue("The visible Port page must expose $name", UiScrollable(UiSelector().scrollable(true))
                .scrollIntoView(UiSelector().resourceId(name)))
        }
        return requireNotNull(device.wait(Until.findObject(By.res(name)), 10000))
    }

    private fun setupEvidence(name: String, activity: PortActivity, wire: Map<String, Any>? = null) {
        device.waitForIdle()
        lateinit var data: JSONObject
        instrumentation.runOnMainSync {
            val setup = activity.setupState()
            val diagnostic = PortDiagnostics.read(activity)
            fun visible(view: View) = view.isShown && view.getGlobalVisibleRect(Rect())
            data = JSONObject().put("schema", "mouse-home58-port-setup/v1").put("fixture", true)
                .put("physicalPhoneVerified", false).put("versionCode", BuildConfig.VERSION_CODE)
                .put("sdk", Build.VERSION.SDK_INT).put("package", diagnostic.packageName)
                .put("component", diagnostic.accessibility.component.flattenToString())
                .put("serviceInstalled", diagnostic.accessibility.installed ?: JSONObject.NULL)
                .put("serviceEnabled", diagnostic.accessibility.enabled ?: JSONObject.NULL)
                .put("serviceConnected", diagnostic.accessibility.connected)
                .put("paired", setup.paired).put("screenStarted", setup.screenStarted).put("screenReady", setup.screenReady)
                .put("screenPermissionPending", setup.permissionPending).put("inputConsent", setup.consent)
                .put("inputReady", setup.ready).put("screenStage", setup.screen.name).put("controlStage", setup.control.name)
                .put("screenActionEnabled", activity.primary.isEnabled).put("screenActionVisible", visible(activity.primary))
                .put("controlActionVisible", visible(activity.controlAction))
            if (wire != null) data.put("receivedEncryptedControlState", JSONObject(wire))
        }
        val directory = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
        File(directory, "$name.json").writeText(data.toString(2))
        // Port keeps FLAG_SECURE before capture. Its real native tree, not a
        // substituted screenshot, is the setup evidence in that state.
        device.dumpWindowHierarchy(File(directory, "$name.xml"))
    }

    private fun activeWindowObservation(): JSONObject {
        val root = instrumentation.uiAutomation.rootInActiveWindow
            ?: return JSONObject().put("rootAvailable", false)
        try {
            val refreshed = root.refresh()
            val bounds = Rect(); root.getBoundsInScreen(bounds)
            val window = root.window
            try {
                return JSONObject().put("rootAvailable", true).put("refreshed", refreshed)
                    .put("package", root.packageName?.toString() ?: JSONObject.NULL)
                    .put("class", root.className?.toString() ?: JSONObject.NULL)
                    .put("visible", root.isVisibleToUser)
                    .put("bounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
                    .put("windowType", window?.type ?: JSONObject.NULL).put("windowActive", window?.isActive == true)
                    .put("windowFocused", window?.isFocused == true)
            } finally { window?.recycle() }
        } finally { root.recycle() }
    }

    private fun launcherObservationFailure(stage: String, expected: String, observed: JSONObject) {
        val directory = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
        val name = "port-mouse-launcher-observation-failure"
        val data = JSONObject().put("schema", "mouse-home58-port-launcher-observation/v1").put("fixture", true)
            .put("physicalPhoneVerified", false).put("stage", stage).put("expectedPackage", expected)
            .put("homeResolution", launcherResolution)
            .put("activeWindow", observed).put("screenWidth", device.displayWidth).put("screenHeight", device.displayHeight)
        val errors = JSONArray()
        File(directory, "$name.json").writeText(data.toString(2))
        // One native read and screenshot before assertion/cleanup; never
        // relaunch HOME, replay an icon tap or replace a missing native frame.
        try { device.dumpWindowHierarchy(File(directory, "$name.xml")) }
        catch (error: Exception) { errors.put("hierarchy:" + error.javaClass.simpleName) }
        try { data.put("screenshotSaved", device.takeScreenshot(File(directory, "$name.png"))) }
        catch (error: Exception) { errors.put("screenshot:" + error.javaClass.simpleName) }
        File(directory, "$name.json").writeText(data.put("captureErrors", errors).toString(2))
    }

    private fun awaitNativeForeground(expected: String, stage: String) {
        fun matches(observed: JSONObject): Boolean {
            val values = observed.optJSONArray("bounds") ?: return false
            val bounds = Rect(values.getInt(0), values.getInt(1), values.getInt(2), values.getInt(3))
            return observed.optBoolean("refreshed") && observed.optString("package") == expected &&
                observed.optBoolean("visible") && observed.optBoolean("windowActive") &&
                observed.optInt("windowType", -1) == AccessibilityWindowInfo.TYPE_APPLICATION &&
                !bounds.isEmpty && Rect.intersects(bounds, Rect(0, 0, device.displayWidth, device.displayHeight))
        }
        val deadline = SystemClock.elapsedRealtime() + 15000
        var observed = activeWindowObservation()
        while (!matches(observed) && SystemClock.elapsedRealtime() < deadline) {
            SystemClock.sleep(100)
            observed = activeWindowObservation()
        }
        val ready = matches(observed)
        if (!ready) launcherObservationFailure(stage, expected, observed)
        assertTrue("$stage must show the resolved package $expected in the visible active application window: $observed", ready)
    }

    private fun resolvedHomePackage(): String {
        // Resolve the independent system HOME intent, not the package of the
        // observed window. The instrumentation PackageManager disagreed with
        // the actual HOME resolver on API 35; retain both readbacks as evidence.
        val command = "cmd package resolve-activity --brief --user current -a android.intent.action.MAIN -c android.intent.category.HOME"
        launcherResolution = JSONObject().put("command", command)
            .put("instrumentationPackage", instrumentation.context.packageName)
            .put("targetPackage", context.packageName)
        runCatching { device.launcherPackageName }
            .onSuccess { launcherResolution.put("packageManagerPackage", it) }
            .onFailure { launcherResolution.put("packageManagerError", it.javaClass.simpleName) }
        val executor = Executors.newSingleThreadExecutor { action ->
            Thread(action, "mouse-home-resolution").apply { isDaemon = true }
        }
        val request = executor.submit<String> { device.executeShellCommand(command) }
        try {
            val raw = request.get(10, TimeUnit.SECONDS)
            launcherResolution.put("raw", raw)
            val lines = raw.lineSequence().map(String::trim).filter(String::isNotEmpty).toList()
            val componentLines = lines.filter { '/' in it }
            val name = componentLines.singleOrNull()
            val component = name?.let(ComponentName::unflattenFromString)
            val packagePattern = Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+")
            val classPattern = Regex("[A-Za-z_][A-Za-z0-9_$]*(\\.[A-Za-z_][A-Za-z0-9_$]*)+")
            val metadataPattern = Regex("priority=-?\\d+ preferredOrder=-?\\d+ match=0x[0-9a-fA-F]+ specificIndex=-?\\d+ isDefault=(true|false)")
            check(component != null && packagePattern.matches(component.packageName) &&
                classPattern.matches(component.className) && lines.size <= 2 &&
                lines.all { it == name || metadataPattern.matches(it) }) {
                "The system HOME resolver must return exactly one valid component: $raw"
            }
            launcherResolution.put("component", component.flattenToString()).put("package", component.packageName)
            return component.packageName
        } catch (error: Exception) {
            launcherResolution.put("error", error.javaClass.simpleName).put("message", error.message ?: "")
            launcherObservationFailure("home-resolution", "unresolved", activeWindowObservation())
            throw AssertionError("The independent system HOME package could not be resolved", error)
        } finally {
            request.cancel(true)
            executor.shutdownNow()
        }
    }

    private fun launcherEvidence() {
        assertEquals("Mouse", context.applicationInfo.loadLabel(context.packageManager).toString())
        // A package node alone is insufficient: Launcher3 also owns the
        // separate taskbar. The foreground must match independent resolution.
        val launcher = resolvedHomePackage()
        device.pressHome()
        awaitNativeForeground(launcher, "after-home")
        val selector = By.pkg(launcher).text("Mouse")
        if (!device.hasObject(selector)) {
            device.swipe(device.displayWidth / 2, device.displayHeight * 85 / 100,
                device.displayWidth / 2, device.displayHeight * 20 / 100, 24)
        }
        val iconVisible = device.wait(Until.hasObject(selector), 15000)
        if (!iconVisible) launcherObservationFailure("mouse-icon", launcher, activeWindowObservation())
        assertTrue("The system launcher must display the installed Mouse icon and name", iconVisible)
        device.waitForIdle()
        val icon = requireNotNull(device.findObject(selector))
        val bounds = icon.visibleBounds
        assertFalse(bounds.isEmpty)
        assertTrue(Rect(0, 0, device.displayWidth, device.displayHeight).contains(bounds))
        val directory = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
        device.dumpWindowHierarchy(File(directory, "port-mouse-launcher.xml"))
        assertTrue(device.takeScreenshot(File(directory, "port-mouse-launcher.png")))
        icon.click()
        awaitNativeForeground(context.packageName, "after-mouse-icon")
        val launched = device.currentPackageName
        assertEquals(context.packageName, launched)
        File(directory, "port-mouse-launcher.json").writeText(JSONObject()
            .put("schema", "mouse-home58-port-launcher/v1").put("fixture", true).put("physicalPhoneVerified", false)
            .put("versionCode", BuildConfig.VERSION_CODE).put("package", context.packageName).put("applicationLabel", "Mouse")
            .put("homeResolution", launcherResolution)
            .put("launcherPackage", launcher).put("iconBounds", JSONArray(listOf(bounds.left, bounds.top, bounds.right, bounds.bottom)))
            .put("screenWidth", device.displayWidth).put("screenHeight", device.displayHeight).put("launchedPackage", launched).toString(2))
    }

    @Test fun approvedPeerCanRequestScreenBeforeAccessibilityAndCancelWithoutGrantingInput() {
        val activity = openPort()
        assertNull("This fixture must not pre-enable our Accessibility service", PortAccessibility.current())
        val enabledBefore = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        PortSetupPeer().use { peer ->
            try {
                context.startActivity(Intent(context, PortActivity::class.java).setAction(Intent.ACTION_VIEW)
                    .setData(Uri.parse(peer.link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                requireNotNull(device.wait(Until.findObject(By.res("android:id/button1").pkg(context.packageName)), 15000)).click()
                val verificationCode = peer.verificationCode()
                assertTrue("The phone must show the same real cryptographic verification code as the fixture",
                    device.wait(Until.hasObject(By.text(verificationCode)), 15000))
                requireNotNull(device.wait(Until.findObject(By.text(activity.getString(R.string.port_codes_match))), 15000)).click()
                peer.await("ready")
                val control = peer.await("control-state")
                assertEquals(setOf("type", "available", "consent", "enabled", "locked", "screenReady", "needsScreenPermission", "keepAwake"), control.keys)
                listOf("available", "consent", "enabled", "screenReady", "needsScreenPermission").forEach { assertEquals(it, false, control[it]) }
                waitFor("The approved peer must be ready before any screen capture exists") {
                    var settled = false
                    instrumentation.runOnMainSync {
                        settled = activity.service?.ready() == true && activity.primary.text.toString() == activity.getString(R.string.port_show_screen)
                    }
                    settled
                }
                instrumentation.runOnMainSync {
                    assertNull(activity.service.capture); assertFalse(activity.service.controlConsent)
                    assertTrue(activity.setupState().canRequestScreen()); assertFalse(activity.setupState().ready)
                    assertEquals(activity.getString(R.string.port_step_control_waiting), activity.stepControl.text.toString())
                }
                assertTrue(portAction(R.id.port_primary_action).isEnabled)
                setupEvidence("port-setup-before-capture", activity, control)
                portAction(R.id.port_primary_action).click()
                waitFor("The real Android screen-sharing prompt must open with Accessibility still off") {
                    device.currentPackageName == "com.android.systemui" && activity.screenOwner != null
                }
                assertNull(PortAccessibility.current())
                instrumentation.runOnMainSync { assertNull(activity.service.capture); assertFalse(activity.service.controlConsent) }
                val directory = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
                device.waitForIdle()
                device.dumpWindowHierarchy(File(directory, "port-setup-system-screen-prompt.xml"))
                assertTrue(device.takeScreenshot(File(directory, "port-setup-system-screen-prompt.png")))
                device.pressBack()
                assertTrue(device.wait(Until.hasObject(By.text(activity.getString(R.string.port_screen_permission_cancelled))), 15000))
                requireNotNull(device.wait(Until.findObject(By.res("android:id/button1").pkg(context.packageName)), 10000)).click()
                waitFor("Cancelling screen sharing must retain the paired session and re-enable its visible action") {
                    resumed() === activity && activity.screenOwner == null && activity.primary.isEnabled
                }
                assertEquals(enabledBefore, Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES))
                instrumentation.runOnMainSync {
                    assertTrue(activity.service.ready()); assertNull(activity.service.capture); assertFalse(activity.service.controlConsent)
                    assertFalse(activity.setupState().ready)
                    // Even an internal caller cannot turn the consent bit on
                    // when the real service is absent.
                    activity.service.controlConsent(true); assertFalse(activity.service.controlConsent)
                }
                setupEvidence("port-setup-screen-cancelled", activity, control)
                portAction(R.id.port_control_action).click()
                assertTrue(device.wait(Until.hasObject(By.text(activity.getString(R.string.port_configure_control))), 10000))
                assertTrue(device.hasObject(By.textContains(activity.getString(R.string.port_accessibility_name))))
                requireNotNull(device.wait(Until.findObject(By.res("android:id/button2").pkg(context.packageName)), 10000)).click()
            } finally {
                if (device.currentPackageName == "com.android.systemui" && activity.screenOwner != null) device.pressBack()
            }
        }
    }

    @Test fun diagnosticsIdentifyTheInstalledHomeWithoutChangingSystemPermissions() {
        val activity = openPort()
        val enabledBefore = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        val diagnostic = PortDiagnostics.read(activity)
        assertEquals(context.packageName, diagnostic.packageName)
        assertEquals(BuildConfig.VERSION_NAME, diagnostic.versionName)
        assertEquals(BuildConfig.VERSION_CODE.toLong(), diagnostic.versionCode)
        assertEquals(context.packageName, diagnostic.accessibility.component.packageName)
        assertEquals(PortAccessibility::class.java.name, diagnostic.accessibility.component.className)
        assertEquals(true, diagnostic.accessibility.installed)
        assertEquals(false, diagnostic.accessibility.enabled)
        assertEquals(PortAccessibility.current() != null, diagnostic.accessibility.connected)
        val info = PortDiagnostics.appInfoIntent(activity)
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, info.action)
        assertEquals("package:${context.packageName}", info.dataString)
        assertFalse("The built-in service must differ from the legacy companion label",
            activity.getString(R.string.port_accessibility_name) in listOf("Дом Мауса — управление с вашего Mac", "Mouse Home — control from your Mac"))
        portAction(R.id.port_setup_diagnostics).click()
        val text = requireNotNull(device.wait(Until.findObject(By.res(context.resources.getResourceName(R.id.port_diagnostic_details))), 10000)).text
        assertTrue(text.contains(diagnostic.accessibility.component.flattenToString()))
        assertTrue(text.contains(Build.VERSION.SDK_INT.toString()))
        assertTrue(text.contains(Build.MODEL)); assertTrue(text.contains(Build.DISPLAY))
        assertTrue(text.contains(activity.getString(R.string.port_diagnostic_restriction_unknown)))
        assertFalse(text.contains("mouse-port://")); assertFalse(text.contains("token="))
        setupEvidence("port-setup-diagnostics", activity)
        requireNotNull(device.wait(Until.findObject(By.res("android:id/button2").pkg(context.packageName)), 10000)).click()
        assertEquals(enabledBefore, Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES))
        instrumentation.runOnMainSync {
            assertFalse(activity.service.ready()); assertNull(activity.service.active); assertNull(activity.service.capture)
            assertFalse(activity.service.controlConsent)
        }
        launcherEvidence()
    }

    @Suppress("DEPRECATION")
    @Test fun browserMenuOpensOneIntegratedPortWithoutChangingPermissionsOrWorkspace() {
        val launcher = context.packageManager.queryIntentActivities(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(context.packageName), 0)
        assertEquals("Home and Port must have one launcher", listOf(MainActivity::class.java.name), launcher.map { it.activityInfo.name })
        val permissions = listOf(Manifest.permission.CAMERA, Manifest.permission.READ_PHONE_STATE, Manifest.permission.RECORD_AUDIO)
        val beforePermissions = permissions.associateWith(context::checkSelfPermission)
        val accessibility = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
        val notifications = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
        val window = browser.home.current?.id
        val url = browser.home.current?.url
        val windows = browser.home.windows.map { it.id }
        val profile = browser.home.profileKey
        val activity = openPort()

        assertEquals("Opening Port must not trigger a system permission screen", context.packageName, device.currentPackageName)
        assertEquals(beforePermissions, permissions.associateWith(context::checkSelfPermission))
        assertEquals(accessibility, Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES))
        assertEquals(notifications, Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners"))
        instrumentation.runOnMainSync {
            val service = requireNotNull(PortService.current)
            assertFalse(service.ready()); assertNull(service.active); assertNull(service.capture)
            assertFalse(service.controlConsent); assertFalse(service.notificationConsent)
            assertFalse(service.callConsent); assertFalse(service.clipboardConsent); assertFalse(service.automaticLinks)
            val bounds = Rect(); activity.window.decorView.getGlobalVisibleRect(bounds)
            PortBrowserAccess.update(activity, true, bounds)
            assertNull("The permission Activity cannot grant remote control of itself", PortBrowserAccess.snapshot())
        }
        val evidence = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
        assertTrue(device.takeScreenshot(File(evidence, "port-integrated.png")))
        device.dumpWindowHierarchy(File(evidence, "port-integrated.xml"))
        requireNotNull(device.wait(Until.findObject(By.desc(activity.getString(R.string.port_back))), 15000)).click()
        assertTrue(device.wait(Until.hasObject(By.res("home_address")), 15000))
        assertSame("Returning from Port must keep the existing browser Activity", browser, resumed())
        assertEquals(profile, browser.home.profileKey)
        assertEquals(window, browser.home.current?.id); assertEquals(url, browser.home.current?.url)
        assertEquals(windows, browser.home.windows.map { it.id })
    }

    @Test fun incomingConnectionLinkNeedsVisibleOwnerApprovalAndCanBeDeclined() {
        val activity = openPort()
        val token = "ab".repeat(32) // Public synthetic test token; no network connection is approved.
        val link = Uri.parse("mouse-port://connect?host=192.168.1.2&port=37547&token=$token")
        context.startActivity(Intent(context, PortActivity::class.java).setAction(Intent.ACTION_VIEW).setData(link)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        assertTrue("A QR must require the owner's visible connection consent", device.wait(Until.hasObject(
            By.text(activity.getString(R.string.port_connect_confirm_title))), 15000))
        requireNotNull(device.wait(Until.findObject(By.res("android:id/button2").pkg(context.packageName)), 15000)).click()
        instrumentation.runOnMainSync {
            val service = requireNotNull(PortService.current)
            assertNull("Declining the link must not create a peer", service.active)
            assertFalse(service.connectingLan); assertNull(service.pendingLan)
            assertNull(service.capture); assertFalse(service.controlConsent)
        }
    }

    @Test fun browserViewportGrantExcludesNativeChromeAndSensitiveWebFields() {
        val previousUrl = browser.home.current?.url
        val server = ServerSocket(0)
        val workers = Executors.newCachedThreadPool()
        workers.execute {
            while (!server.isClosed) try {
                val client = server.accept()
                workers.execute {
                    runCatching {
                        client.use { socket ->
                            socket.soTimeout = 5000
                            val input = socket.getInputStream().bufferedReader()
                            if (input.readLine() == null) return@use
                            var length = 0
                            while (length < 8192) { val line = input.readLine() ?: break; if (line.isEmpty()) break; length += line.length }
                            val html = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Port viewport fixture</title><style>body{font:18px sans-serif;padding:16px}input{display:block;margin:16px 0;height:44px}</style><h1>Port viewport fixture</h1><input value="Ordinary Port fixture" aria-label="Ordinary Port fixture"><input type="password" value="fixture-only" aria-label="Protected Port fixture">""".toByteArray()
                            socket.getOutputStream().apply {
                                write("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${html.size}\r\nConnection: close\r\n\r\n".toByteArray())
                                write(html); flush()
                            }
                        }
                    }
                }
            } catch (_: java.io.IOException) { break }
        }
        try {
            val url = "http://127.0.0.1:${server.localPort}/viewport"
            instrumentation.runOnMainSync { browser.controller.open(url) }
            assertTrue("The real Gecko page must render", device.wait(Until.hasObject(By.text("Port viewport fixture")), 25000))
            waitFor("The ordinary page must finish loading before inspecting its stable accessibility host") { !browser.controller.currentStatus.loading }
            waitFor("Ordinary focused browsing must grant only its actual viewport") { PortBrowserAccess.snapshot() != null }
            val grant = requireNotNull(PortBrowserAccess.snapshot())
            val root = requireNotNull(instrumentation.uiAutomation.rootInActiveWindow)
            val nodes = mutableListOf(root)
            try {
                var at = 0
                while (at < nodes.size && nodes.size < 512) {
                    val node = nodes[at++]
                    for (i in 0 until node.childCount) node.getChild(i)?.let(nodes::add)
                }
                val ordinary = nodes.single { it.isEditable && !it.isPassword && it.text?.toString() == "Ordinary Port fixture" }
                val password = nodes.single { it.isEditable && it.isPassword }
                val address = nodes.single { it.isEditable && it.viewIdResourceName == "home_address" }
                boundaryEvidence(grant, ordinary, nodes)
                assertTrue("An ordinary node inside the exact real web host is eligible", PortBrowserAccess.allowsTextNode(ordinary, grant.generation, root))
                assertFalse("A password must stay protected", PortBrowserAccess.allowsTextNode(password, grant.generation, root))
                assertFalse("Native address controls must stay protected", PortBrowserAccess.allowsTextNode(address, grant.generation, root))
                val scope = requireNotNull(PortBrowserAccess.forRoot(root)) { "The real Home accessibility tree must expose one bounded web subtree" }
                try {
                    val fieldBounds = Rect(); ordinary.getBoundsInScreen(fieldBounds)
                    assertTrue(scope.contains(fieldBounds))
                    assertFalse("Native ancestors must not incorrectly block the whole web page", scope.nativeAreas.any { Rect.intersects(it, fieldBounds) })
                    val addressBounds = Rect(); address.getBoundsInScreen(addressBounds)
                    assertFalse(scope.contains(addressBounds))
                    val burrow = HomeNativeNavigation.action(device, "home_burrow").visibleBounds
                    assertFalse("The top native Home control must remain outside the granted browser viewport", scope.contains(burrow))
                } finally { scope.close() }
                // A native editable control is denied even when its rectangle
                // lies entirely inside the granted browser viewport.
                lateinit var overlay: EditText
                instrumentation.runOnMainSync {
                    overlay = EditText(browser)
                    overlay.setText("Native Port overlay fixture")
                    overlay.isFocusable = false
                    overlay.showSoftInputOnFocus = false
                    (browser.window.decorView as ViewGroup).addView(overlay, FrameLayout.LayoutParams(300, 100).apply {
                        leftMargin = grant.bounds.left + 24; topMargin = grant.bounds.centerY()
                    })
                }
                try {
                    assertTrue(device.wait(Until.hasObject(By.text("Native Port overlay fixture")), 10000))
                    val overlayRoot = requireNotNull(instrumentation.uiAutomation.rootInActiveWindow)
                    val overlayNodes = mutableListOf(overlayRoot)
                    try {
                        var index = 0
                        while (index < overlayNodes.size && overlayNodes.size < 512) {
                            val node = overlayNodes[index++]
                            for (i in 0 until node.childCount) node.getChild(i)?.let(overlayNodes::add)
                        }
                        val native = overlayNodes.single { it.isEditable && it.text?.toString() == "Native Port overlay fixture" }
                        val nativeBounds = Rect(); native.getBoundsInScreen(nativeBounds)
                        assertTrue("The negative native control really overlaps the allowed viewport", grant.bounds.contains(nativeBounds))
                        assertFalse("Native inputs cannot impersonate browser DOM inputs", PortBrowserAccess.allowsTextNode(native, grant.generation, overlayRoot))
                        val overlayScope = requireNotNull(PortBrowserAccess.forRoot(overlayRoot))
                        try { assertTrue("Remote gestures must exclude the actual native overlay", overlayScope.nativeAreas.any { Rect.intersects(it, nativeBounds) }) }
                        finally { overlayScope.close() }
                    } finally { overlayNodes.forEach { it.recycle() } }
                } finally { instrumentation.runOnMainSync { (overlay.parent as? ViewGroup)?.removeView(overlay) } }
                HomeNativeNavigation.action(device, "home_menu").click()
                waitFor("Opening native controls must revoke the previous web input grant") { PortBrowserAccess.snapshot() == null }
                assertFalse(PortBrowserAccess.allowsTextNode(ordinary, grant.generation))
                device.pressBack()
                instrumentation.runOnMainSync { browser.controller.newWindow(true) }
                waitFor("Private browsing must not expose the web-input grant") { PortBrowserAccess.snapshot() == null }
            } finally { nodes.forEach { it.recycle() } }
        } finally {
            instrumentation.runOnMainSync {
                if (browser.home.privateMode) browser.controller.closePrivate()
                previousUrl?.let { browser.controller.open(it) }
            }
            server.close(); workers.shutdownNow()
        }
    }
}
