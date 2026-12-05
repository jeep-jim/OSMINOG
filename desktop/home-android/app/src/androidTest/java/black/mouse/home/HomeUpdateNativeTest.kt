package black.mouse.home

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.os.SystemClock
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import black.mouse.home.model.HomeUrls
import black.mouse.home.update.HomeUpdater
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest
import java.util.UUID

/**
 * Prepares the actual Settings download. The host completes the system-owned install UI
 * after this test passes, because replacing this package necessarily kills this process.
 */
@RunWith(AndroidJUnit4::class)
class HomeUpdateNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    @get:Rule val failureEvidence = object : TestWatcher() {
        override fun failed(error: Throwable, description: Description) {
            runCatching { capture("update-prepare-failed") }
            val state = HomeUpdater.state(context).value
            File(evidence, "update-prepare-failure.json").writeText(JSONObject()
                .put("phase", state.phase).put("errorCode", state.errorCode)
                .put("failure", error.javaClass.simpleName).toString())
        }
    }

    private fun eventually(message: String, timeout: Long = 30000, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + timeout
        while (!condition() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue(message, condition())
    }

    private fun refreshUpdaterAccessibility() {
        // Compose does not send content-change events to UiAutomator-only
        // services. Query the current action instead of the client's pre-check
        // or pre-download descendants; this changes no updater or app state.
        assertTrue("The native updater read requires the public cache API", Build.VERSION.SDK_INT >= 34)
        assertTrue("The updater client's accessibility cache must clear", instrumentation.uiAutomation.clearCache())
    }

    private fun currentUpdaterAction(tag: String): UiObject2? {
        val caption = when (tag) {
            "update_check" -> "Check for updates"
            "update_download" -> "Download update"
            "update_install" -> "Install update"
            else -> error("Unexpected updater action: $tag")
        }
        refreshUpdaterAccessibility()
        val action = device.findObjects(By.res(tag).pkg(context.packageName)).singleOrNull() ?: return null
        val bounds = action.visibleBounds
        if (!action.isEnabled || !action.isClickable || bounds.width() <= 0 || bounds.height() <= 0) return null
        // The label must belong to this exact owned action, not another window
        // or a status message elsewhere in the Settings sheet.
        if (!action.hasObject(By.pkg(context.packageName).text(caption))) return null
        return action
    }

    private fun visible(tag: String): UiObject2 {
        repeat(12) {
            currentUpdaterAction(tag)?.let { return it }
            val scroll = device.findObjects(By.pkg(context.packageName).scrollable(true))
                .maxByOrNull { it.visibleBounds.height() }
                ?: error("Settings action is not visible or scrollable: $tag")
            scroll.scroll(Direction.DOWN, .65f)
            device.waitForIdle(1000)
        }
        var action: UiObject2? = null
        eventually("Visible native control missing: $tag", 15000) {
            action = currentUpdaterAction(tag)
            action != null
        }
        return requireNotNull(action)
    }

    private fun capture(name: String) {
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        refreshUpdaterAccessibility()
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }

    private fun sha(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(128 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }

    @Test fun prepareRealUpdate() {
        assertTrue("The updater fixture is debug-only", BuildConfig.DEBUG)
        assertEquals("black.mouse.home.debug", context.packageName)
        assertEquals(660, BuildConfig.VERSION_CODE)
        assertEquals("6.0.60", BuildConfig.VERSION_NAME)
        val feed = requireNotNull(InstrumentationRegistry.getArguments().getString("updateFeed"))
        HomeUpdater.configureForTest(context, feed)
        val activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("The actual preserved Home must restore before the upgrade") {
            activity.accountReady && !activity.startupLocked && activity.controller.ready
        }
        assertFalse("Unknown-source installation must start without a grant", context.packageManager.canRequestPackageInstalls())
        val marker = UUID.randomUUID().toString()
        val sentinel = File(context.filesDir, "updater58-preservation/sentinel.txt")
        sentinel.parentFile!!.mkdirs()
        sentinel.outputStream().use { stream ->
            stream.write("Mouse Home update fixture $marker\n".toByteArray(Charsets.UTF_8))
            stream.fd.sync()
        }
        val existing = activity.home.windows.filterNot { it.privateMode }.map { it.id }.toSet()
        instrumentation.runOnMainSync {
            if (activity.home.privateMode) activity.controller.closePrivate()
            // Add sentinels without deleting or replacing any existing profile data.
            activity.controller.open(HomeUrls.START, newWindow = true, isPrivate = false)
            activity.controller.open(HomeUrls.START, newWindow = true, isPrivate = false)
            activity.home.bookmark("https://update-fixture.invalid/bookmark/$marker", "Upgrade bookmark $marker")
            activity.home.chooseTheme("dark")
            activity.home.chooseLanguage("en")
            activity.home.persist()
        }
        assertTrue(activity.home.windows.filterNot { it.privateMode }.map { it.id }.containsAll(existing))
        val prefs = context.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE)
        // Commit a barrier for previous preference apply() writes before the package process dies.
        assertTrue(prefs.edit().putString("updateFixtureSentinel", marker).commit())
        val profile = activity.home.profileKey
        assertTrue(Regex("^(account-[0-9]+|guest-[a-f0-9-]{36})$").matches(profile))
        val persisted = JSONObject(File(context.filesDir, "home/$profile.json").readText())
        assertTrue(persisted.getJSONArray("windows").length() >= existing.size + 2)
        assertEquals("dark", persisted.getString("theme"))
        assertEquals("en", persisted.getString("language"))
        assertTrue(prefs.getBoolean("welcomeComplete", false))

        // The retained address editor can still own focus after fixture windows
        // are added. Use its real close control before opening the top menu;
        // the reference UI deliberately hides that header while Android IME is up.
        device.waitForIdle(1000)
        device.findObject(By.res("home_close_search"))?.click()
        eventually("Closing the visible search must dismiss IME and expose the actual Settings entry") {
            var imeDismissed = false
            instrumentation.runOnMainSync {
                imeDismissed = ViewCompat.getRootWindowInsets(activity.window.decorView)
                    ?.isVisible(WindowInsetsCompat.Type.ime()) == false
            }
            imeDismissed && !device.hasObject(By.res("home_address").focused(true)) &&
                device.hasObject(By.res("home_menu"))
        }
        HomeNativeNavigation.action(device, "home_menu").click()
        HomeNativeNavigation.action(device, "home_settings").click()
        visible("update_check").click()
        eventually("The Settings check must find the exact higher fixture version") {
            HomeUpdater.state(context).value.phase in setOf("available", "error")
        }
        assertEquals("available", HomeUpdater.state(context).value.phase)
        val candidate = requireNotNull(HomeUpdater.state(context).value.candidate)
        assertEquals(661L, candidate.code)
        assertEquals("6.0.61", candidate.versionName)
        assertTrue(candidate.size in 1048577L..536870911L)
        assertTrue(Regex("[a-f0-9]{64}").matches(candidate.sha256))
        assertNotNull(visible("update_download"))
        capture("update-available")
        visible("update_download").click()
        eventually("The actual Settings download must finish SHA and APK verification", 240000) {
            HomeUpdater.state(context).value.phase in setOf("ready", "error", "cancelled")
        }
        val ready = HomeUpdater.state(context).value
        assertEquals("ready", ready.phase)
        assertEquals(candidate, ready.candidate)
        assertEquals(candidate.size, ready.received)
        assertEquals(candidate.size, ready.total)
        assertNotNull(visible("update_install"))
        assertFalse(context.packageManager.canRequestPackageInstalls())
        capture("update-ready")

        if (Build.VERSION.SDK_INT < 28) error("The owned updater gate requires the API35 emulator")
        @Suppress("DEPRECATION")
        val info = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        val signers = requireNotNull(info.signingInfo).apkContentsSigners
        assertEquals(1, signers.size)
        val signer = MessageDigest.getInstance("SHA-256").digest(signers.single().toByteArray())
            .joinToString("") { "%02x".format(it.toInt() and 255) }
        assertEquals(candidate.signerSha256, signer)
        val installed = File(context.applicationInfo.sourceDir)
        val windows = persisted.getJSONArray("windows")
        val normal = JSONArray()
        for (i in 0 until windows.length()) {
            val row = windows.getJSONObject(i)
            normal.put(JSONObject().put("id", row.getString("id")).put("roomId", row.getString("roomId"))
                .put("url", row.getString("url")).put("desktopMode", row.getBoolean("desktopMode")))
        }
        File(evidence, "update-expectation.json").writeText(JSONObject()
            .put("schema", "mouse-home-update-expectation/v1").put("fixture", true).put("publicRelease", false)
            .put("applicationId", context.packageName)
            .put("applicationLabel", context.applicationInfo.loadLabel(context.packageManager).toString())
            .put("processBefore", Process.myPid())
            .put("fromCode", 660).put("toCode", 661).put("profile", profile)
            .put("baseline", JSONObject().put("sha256", sha(installed)).put("size", installed.length()).put("signerSha256", signer))
            .put("candidate", JSONObject().put("versionCode", candidate.code).put("version", candidate.versionName)
                .put("sha256", candidate.sha256).put("size", candidate.size).put("signerSha256", signer))
            .put("windows", normal).put("rooms", persisted.getJSONArray("rooms"))
            .put("bookmarks", persisted.getJSONArray("bookmarks"))
            .put("activeWindow", persisted.getString("activeWindow")).put("activeRoom", persisted.getString("activeRoom"))
            .put("theme", "dark").put("language", "en").put("welcomeComplete", true)
            .put("sentinel", JSONObject().put("path", "files/updater58-preservation/sentinel.txt")
                .put("size", sentinel.length()).put("sha256", sha(sentinel)).put("preference", marker))
            .put("actualSettingsCheck", true).put("actualSettingsDownload", true).put("verifiedReady", true)
            .put("installPermissionInitiallyGranted", false).toString())
        // No install here: the host next clicks this real button, the Android permission
        // switch and the system update confirmation, then verifies the replaced package.
    }
}
