package black.mouse.home

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.os.SystemClock
import android.view.WindowManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.identity.HomeAvatarCatalog
import black.mouse.home.identity.HomeAvatarChoiceStore
import black.mouse.home.ui.canEditAvatar
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID

/** Actual bundled PNGs, visible owner choices, per-profile persistence and guest rarity boundary. */
@RunWith(AndroidJUnit4::class)
class HomeAvatarNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val prefs get() = context.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun closeHome() {
        instrumentation.runOnMainSync {
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().forEach { it.finish() }
        }
        instrumentation.waitForIdleSync()
    }
    private fun launch(): MainActivity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
    private fun click(tag: String) { HomeNativeNavigation.action(device, tag).click(); device.waitForIdle(1000) }
    private fun capture(name: String) {
        device.waitForIdle(1000)
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }
    /** Failure-only metadata from profiles created by this test. No account, page, or text payloads. */
    private fun captureChoiceFailure(firstProfile: String, secondProfile: String, catalog: HomeAvatarCatalog): Boolean {
        val proof = JSONObject().put("schema", 1).put("failureOnly", true)
        val owned = setOf(firstProfile, secondProfile)
        var eligible = false
        instrumentation.runOnMainSync {
            val current = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                .filterIsInstance<MainActivity>().singleOrNull()
            proof.put("singleResumedHome", current != null)
            if (current != null) {
                val profileOwned = current.home.profileKey in owned
                val guest = current.account.state.value.phase == "guest"
                val secure = current.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0
                eligible = profileOwned && guest && !current.home.privateMode && !secure
                proof.put("ownedGuestCaptureAllowed", eligible)
                if (eligible) {
                    proof.put("firstProfileActive", current.home.profileKey == firstProfile)
                        .put("secondProfileActive", current.home.profileKey == secondProfile)
                        .put("savedProfileMatches", prefs.getString("profile", null) == current.home.profileKey)
                        .put("accountReady", current.accountReady).put("startupLocked", current.startupLocked)
                        .put("welcomeComplete", current.home.welcomeComplete)
                        .put("accountAvatarPresent", current.account.state.value.avatar != null)
                        .put("canEditAvatar", canEditAvatar(current))
                        .put("hasWindowFocus", current.hasWindowFocus())
                        .put("isFinishing", current.isFinishing).put("isDestroyed", current.isDestroyed)
                }
            }
        }
        if (eligible) {
            proof.put("avatarPickerVisible", device.hasObject(By.res("avatar_picker")))
                .put("sheetVisible", device.hasObject(By.res("home_sheet_surface")))
                .put("homeContentVisible", device.hasObject(By.res("home_content")))
            val choices = JSONArray()
            for (profile in listOf(firstProfile, secondProfile)) {
                val choice = JSONObject().put("firstProfile", profile == firstProfile)
                try {
                    val value = HomeAvatarChoiceStore(context, profile).read(catalog)
                    choice.put("readSucceeded", true).put("completed", value.completed)
                        .put("presetPresent", value.presetId != null)
                } catch (_: Exception) { choice.put("readSucceeded", false) }
                choices.put(choice)
            }
            proof.put("choices", choices)
            try { proof.put("catalogReadSucceeded", true).put("catalogCount", HomeAvatarCatalog.load(context).items.size) }
            catch (_: Exception) { proof.put("catalogReadSucceeded", false) }
        }
        val bytes = proof.toString().toByteArray(Charsets.UTF_8)
        check(bytes.size <= 4096)
        File(evidence, "avatars-failure-state.json").writeBytes(bytes)
        return eligible
    }
    private fun awaitAvatarVisibility(visible: Boolean, timeout: Long): Boolean {
        val deadline = SystemClock.elapsedRealtime() + timeout
        while (SystemClock.elapsedRealtime() < deadline) {
            if (Build.VERSION.SDK_INT >= 34 && !instrumentation.uiAutomation.clearCache()) return false
            if (device.hasObject(By.res("avatar_picker")) == visible && SystemClock.elapsedRealtime() < deadline) return true
            SystemClock.sleep(100)
        }
        return false
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 30000
        while (!condition() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(100)
        assertTrue(message, condition())
    }

    @Test fun packagedCollectionIsTransparentVerifiedAndCannotGrantGuestRares() {
        val catalog = HomeAvatarCatalog.load(context)
        assertEquals(30, catalog.items.size)
        assertEquals(28, catalog.commonAccess().unlockedPresetIds.size)
        assertEquals(setOf("mouse-m10-lev", "mouse-f08-taya"), catalog.items.filter { it.rare }.map { it.presetId }.toSet())
        assertNull(catalog.find("1")); assertNull(catalog.find("mouse-owner"))
        val rows = JSONArray()
        catalog.items.forEach { avatar ->
            val bytes = catalog.readImage(context, avatar)
            val bitmap = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
            assertEquals(256, bitmap.width); assertEquals(256, bitmap.height); assertTrue(bitmap.hasAlpha())
            for ((x, y) in listOf(0 to 0, 255 to 0, 0 to 255, 255 to 255)) assertEquals(0, Color.alpha(bitmap.getPixel(x, y)))
            bitmap.recycle()
            rows.put(JSONObject().put("presetId", avatar.presetId).put("sha256", avatar.sha256).put("bytes", bytes.size))
        }
        val profileA = "guest-${UUID.randomUUID()}"; val profileB = "guest-${UUID.randomUUID()}"
        val first = HomeAvatarChoiceStore(context, profileA); val other = HomeAvatarChoiceStore(context, profileB)
        first.complete(catalog, "mouse-m01-erik")
        assertEquals("mouse-m01-erik", HomeAvatarChoiceStore(context, profileA).read(catalog).presetId)
        assertFalse(other.read(catalog).completed); assertNull(other.read(catalog).presetId)
        try { other.complete(catalog, "mouse-m10-lev"); fail("A guest cannot grant a rare avatar") } catch (_: IllegalArgumentException) { }
        try { HomeAvatarChoiceStore(context, "account-999999999999999").complete(catalog, "mouse-m01-erik"); fail("Account avatars must come from signed server state") } catch (_: IllegalArgumentException) { }
        assertFalse(other.read(catalog).completed)
        File(evidence, "avatar-catalog.json").writeText(JSONObject().put("collection", HomeAvatarCatalog.COLLECTION)
            .put("verifiedCount", rows.length()).put("images", rows).put("transparentCorners", true)
            .put("profileIsolation", true).put("guestRareRefused", true).toString())
    }

    @Test fun nativeFirstChoiceSelectionSkipAndRestartPreserveSeparateHomes() {
        closeHome()
        val originalProfile = prefs.getString("profile", null)
        val originalLanguage = prefs.getString("language", null)
        val originalTheme = prefs.getString("theme", null)
        val originalWelcome = prefs.getBoolean("welcomeComplete", false)
        val firstProfile = "guest-${UUID.randomUUID()}"; val secondProfile = "guest-${UUID.randomUUID()}"
        val catalog = HomeAvatarCatalog.load(context)
        try {
            assertTrue(prefs.edit().putString("profile", firstProfile).putBoolean("welcomeComplete", true)
                .putString("language", "en").putString("theme", "light").commit())
            val first = launch()
            eventually("The isolated native fixture must restore a real guest profile") { first.accountReady && !first.startupLocked }
            assertEquals("guest", first.account.state.value.phase); assertEquals(firstProfile, first.home.profileKey)
            HomeNativeNavigation.completeWelcomeIfShown(device)
            assertFalse("A new guest must reach Home immediately", device.hasObject(By.res("avatar_picker")))
            click("home_account"); click("profile_choose_mouse")
            assertTrue("The account can open the native collection", awaitAvatarVisibility(true, 15000))
            assertFalse(HomeNativeNavigation.action(device, "avatar_choose").isEnabled)
            // The modal blocks menu input. Exercise the real controller's
            // privacy boundary while this owned first choice is still pending.
            instrumentation.runOnMainSync {
                assertEquals(firstProfile, first.home.profileKey)
                assertTrue(canEditAvatar(first))
                first.controller.newWindow(privateMode = true)
                assertTrue(first.home.privateMode)
            }
            assertTrue("Private context removes the pending avatar picker", awaitAvatarVisibility(false, 15000))
            assertFalse("A privacy transition is not an explicit skip", HomeAvatarChoiceStore(context, firstProfile).read(catalog).completed)
            instrumentation.runOnMainSync {
                first.controller.closePrivate()
                assertFalse(first.home.privateMode)
                assertEquals(firstProfile, first.home.profileKey)
            }
            HomeNativeNavigation.completeWelcomeIfShown(device)
            assertFalse("Privacy transitions do not reopen the previous picker", device.hasObject(By.res("avatar_picker")))
            click("home_account"); click("profile_choose_mouse")
            assertTrue("The same owner can reopen the collection", awaitAvatarVisibility(true, 15000))
            assertFalse(HomeAvatarChoiceStore(context, firstProfile).read(catalog).completed)
            File(evidence, "avatar-pending-choice-boundary.json").writeText(JSONObject()
                .put("schema", "mouse-avatar-pending-choice-boundary/v1").put("fixture", true).put("controllerDriven", true)
                .put("privatePickerRemoved", true).put("pendingChoicePreserved", true).put("sameProfileRestored", true)
                .put("pickerReopenedFromAccount", true).put("physicalDeviceVerified", false).toString())
            capture("avatars-first-choice-light")
            click("avatar_mouse-m01-erik")
            assertTrue(HomeNativeNavigation.action(device, "avatar_choose").isEnabled)
            click("avatar_choose")
            assertTrue(device.wait(Until.gone(By.res("avatar_picker")), 15000))
            assertTrue(device.wait(Until.hasObject(By.res("profile_choose_mouse")), 15000))
            click("panel_close")
            assertEquals("mouse-m01-erik", HomeAvatarChoiceStore(context, firstProfile).read(catalog).presetId)
            closeHome(); val restored = launch()
            HomeNativeNavigation.completeWelcomeIfShown(device)
            assertEquals(firstProfile, restored.home.profileKey)
            assertFalse("Handled first choice never returns on restart", device.hasObject(By.res("avatar_picker")))
            assertEquals("mouse-m01-erik", HomeAvatarChoiceStore(context, firstProfile).read(catalog).presetId)
            click("home_quick_theme")
            click("home_account"); click("profile_choose_mouse")
            assertTrue(device.wait(Until.hasObject(By.res("avatar_picker")), 15000))
            repeat(6) {
                if (!device.hasObject(By.res("avatar_mouse-m10-lev"))) HomeNativeNavigation.action(device, "avatar_grid").scroll(Direction.DOWN, .6f)
            }
            click("avatar_mouse-m10-lev")
            assertFalse("The guest cannot choose a rare character", HomeNativeNavigation.action(device, "avatar_choose").isEnabled)
            assertTrue(device.hasObject(By.text("Sign in to one Mouse ID on two devices")))
            capture("avatars-rare-locked-dark")
            click("avatar_skip")
            assertEquals("mouse-m01-erik", HomeAvatarChoiceStore(context, firstProfile).read(catalog).presetId)
            click("panel_close"); click("home_private_toggle")
            eventually("The actual incognito action changes the privacy state") { restored.home.privateMode }
            assertFalse(device.hasObject(By.res("avatar_picker")))
            assertFalse("The account action is disabled inside incognito", HomeNativeNavigation.action(device, "home_account").isEnabled)
            click("close_private")
            closeHome()
            assertTrue(prefs.edit().putString("profile", secondProfile).commit())
            launch()
            HomeNativeNavigation.completeWelcomeIfShown(device)
            assertFalse("A separate guest also opens Home directly", device.hasObject(By.res("avatar_picker")))
            click("home_account"); click("profile_choose_mouse")
            assertTrue("A separate guest can choose their own avatar", awaitAvatarVisibility(true, 15000))
            click("avatar_skip")
            click("panel_close")
            val skipped = HomeAvatarChoiceStore(context, secondProfile).read(catalog)
            assertFalse("Cancellation must not record an avatar choice", skipped.completed); assertNull(skipped.presetId)
            closeHome(); launch(); HomeNativeNavigation.completeWelcomeIfShown(device)
            assertFalse(device.hasObject(By.res("avatar_picker")))
            assertEquals("mouse-m01-erik", HomeAvatarChoiceStore(context, firstProfile).read(catalog).presetId)
            File(evidence, "avatar-native-choice.json").writeText(JSONObject().put("nativeSelection", true).put("nativeCancel", true)
                .put("restartPreserved", true).put("separateGuestProfile", true).put("rareGuestDisabled", true)
                .put("incognitoAccountDisabled", true).put("lightAndDark", true).toString())
        } catch (failure: Throwable) {
            val captureAllowed = runCatching { captureChoiceFailure(firstProfile, secondProfile, catalog) }.getOrDefault(false)
            if (captureAllowed) runCatching { capture("avatars-failure") }
            throw failure
        }
        finally {
            closeHome()
            assertTrue(prefs.edit().putString("profile", originalProfile).putString("language", originalLanguage)
                .putString("theme", originalTheme).putBoolean("welcomeComplete", originalWelcome).commit())
        }
    }
}
