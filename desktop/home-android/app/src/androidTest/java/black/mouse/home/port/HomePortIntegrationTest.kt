package black.mouse.home.port

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import android.os.Build
import android.provider.Settings
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.EditText
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.MainActivity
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

/** Actual integrated Activities, native owner consent and preserved browser state. */
@RunWith(AndroidJUnit4::class)
class HomePortIntegrationTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var browser: MainActivity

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
        val activity = resumed()
        instrumentation.runOnMainSync { (activity as? PortActivity)?.finish() }
        context.stopService(Intent(context, PortService::class.java))
        instrumentation.waitForIdleSync()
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
                    assertTrue("The floating native Burrow must remain excluded from remote taps", scope.nativeAreas.any { Rect.intersects(it, burrow) })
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
