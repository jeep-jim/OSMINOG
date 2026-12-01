package black.mouse.home.port

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import android.provider.Settings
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
import java.io.File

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
        instrumentation.runOnMainSync { (resumed() as? PortActivity)?.finish() }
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
}
