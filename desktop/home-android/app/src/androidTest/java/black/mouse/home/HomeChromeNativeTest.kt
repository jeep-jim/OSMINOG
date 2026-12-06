package black.mouse.home

import android.graphics.Bitmap
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import black.mouse.home.ui.MouseHomeTheme
import black.mouse.home.ui.ProfileAvatarArtwork
import black.mouse.home.ui.SearchEngineIcon
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest
import kotlin.math.abs

/** Actual Android component rendering/input; no account, browser or physical-device claim. */
@RunWith(AndroidJUnit4::class)
class HomeChromeNativeTest {
    @get:Rule val compose = createComposeRule()
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val providers = listOf("google", "yandex", "duckduckgo", "bing", "baidu", "naver",
        "seznam", "coccoc", "ecosia", "brave", "yahoo", "yahoo-jp")
    private val targets = listOf("plain", "icon", "text")
    private val held = mutableMapOf<String, Boolean>()
    private val clicks = mutableMapOf<String, Int>()
    private val focusRequester = FocusRequester()
    private lateinit var inputMode: InputModeManager
    private lateinit var focusManager: FocusManager
    private val background = 0xff5a8c7c.toInt()
    private val photoColor = 0xffe76b9e.toInt()

    @Composable private fun Fixture(theme: String) {
        MouseHomeTheme(theme) {
            val mode = LocalInputModeManager.current
            val manager = LocalFocusManager.current
            SideEffect { inputMode = mode; focusManager = manager }
            val sources = remember { targets.associateWith { MutableInteractionSource() } }
            targets.forEach { id ->
                // Read during composition so interaction changes rerun this observer.
                // A delegated read only inside SideEffect would leave held at false.
                val pressed = sources.getValue(id).collectIsPressedAsState().value
                SideEffect { held[id] = pressed }
            }
            val selected = remember { Bitmap.createBitmap(32, 32, Bitmap.Config.ARGB_8888).apply { eraseColor(photoColor) } }
            Column(Modifier.fillMaxSize().background(Color(background)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.size(88.dp, 48.dp).testTag("press_plain").focusRequester(focusRequester)
                        .clickable(interactionSource = sources.getValue("plain"), indication = androidx.compose.foundation.LocalIndication.current) {
                            clicks["plain"] = (clicks["plain"] ?: 0) + 1
                        }, contentAlignment = Alignment.Center) { Text("Plain") }
                    IconButton(onClick = { clicks["icon"] = (clicks["icon"] ?: 0) + 1 },
                        modifier = Modifier.size(48.dp).testTag("press_icon"), interactionSource = sources.getValue("icon")) {
                        Icon(Icons.Outlined.Check, "Action")
                    }
                    TextButton(onClick = { clicks["text"] = (clicks["text"] ?: 0) + 1 },
                        modifier = Modifier.size(88.dp, 48.dp).testTag("press_text"), interactionSource = sources.getValue("text")) { Text("Text") }
                }
                Column(Modifier.testTag("artwork_panel"), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    providers.chunked(3).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            row.forEach { SearchEngineIcon(it, it, Modifier.size(48.dp)) }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        ProfileAvatarArtwork(null, null, Modifier.size(64.dp))
                        ProfileAvatarArtwork(selected, "Selected image fixture", Modifier.size(64.dp))
                    }
                }
            }
        }
    }

    private fun capture(tag: String): Bitmap = compose.onNodeWithTag(tag, useUnmergedTree = true)
        .captureToImage().asAndroidBitmap().copy(Bitmap.Config.ARGB_8888, false)

    private fun save(name: String, bitmap: Bitmap): JSONObject {
        val file = File(evidence, "$name.png")
        file.outputStream().use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        return JSONObject().put("file", file.name).put("size", file.length())
            .put("sha256", MessageDigest.getInstance("SHA-256").digest(file.readBytes()).joinToString("") { "%02x".format(it.toInt() and 255) })
            .put("width", bitmap.width).put("height", bitmap.height)
    }

    private fun difference(a: Bitmap, b: Bitmap): Int {
        assertEquals(a.width, b.width); assertEquals(a.height, b.height)
        var count = 0
        for (y in 0 until a.height) for (x in 0 until a.width) if (a.getPixel(x, y) != b.getPixel(x, y)) count++
        return count
    }

    private fun near(a: Int, b: Int) = listOf(0, 8, 16, 24).all { abs((a ushr it and 255) - (b ushr it and 255)) <= 2 }
    private fun corners(bitmap: Bitmap) = listOf(0 to 0, bitmap.width - 1 to 0,
        0 to bitmap.height - 1, bitmap.width - 1 to bitmap.height - 1).map { bitmap.getPixel(it.first, it.second) }

    // Match AndroidX's instrumented focus tests. requestInputMode(Touch) only
    // reports Android's current mode; dispatchTouchEvent does not reset it.
    @After fun resetTouchMode() = with(InstrumentationRegistry.getInstrumentation()) {
        if (Build.VERSION.SDK_INT < 33) setInTouchMode(true) else resetInTouchMode()
    }

    private fun settleTouchBaseline() {
        resetTouchMode()
        compose.waitForIdle()
        compose.runOnIdle { focusManager.clearFocus(force = true) }
        compose.mainClock.advanceTimeBy(400)
        compose.waitForIdle()
    }

    private fun focusState(): JSONObject {
        val config = compose.onNodeWithTag("press_plain", useUnmergedTree = true).fetchSemanticsNode().config
        val mode = compose.runOnIdle { inputMode.inputMode }
        return JSONObject().put("focused", config.getOrNull(SemanticsProperties.Focused) ?: JSONObject.NULL)
            .put("touchMode", mode == InputMode.Touch).put("keyboardMode", mode == InputMode.Keyboard)
    }

    @Test fun test01_heldPressBareArtworkAndKeyboardFocus() {
        val proof = File(evidence, "home62-chrome.json"); proof.delete()
        val theme = mutableStateOf("light")
        compose.setContent { Fixture(theme.value) }
        val presses = JSONArray(); val artwork = JSONArray(); val focus = JSONArray()
        val focusDiagnostics = JSONArray()
        val focusDiagnosticFile = File(evidence, "home62-chrome-focus-diagnostics.json")
        focusDiagnosticFile.delete()
        for (mode in listOf("light", "dark")) {
            compose.runOnIdle { theme.value = mode }
            settleTouchBaseline()
            compose.runOnIdle { assertEquals("Press baseline must use Android touch mode", InputMode.Touch, inputMode.inputMode) }
            compose.onNodeWithTag("press_plain", useUnmergedTree = true).assertIsNotFocused()
            for (target in targets) {
                val node = compose.onNodeWithTag("press_$target", useUnmergedTree = true)
                val before = capture("press_$target")
                val count = compose.runOnIdle { clicks[target] ?: 0 }
                node.performTouchInput { down(center) }
                compose.mainClock.advanceTimeBy(400)
                compose.waitForIdle()
                compose.runOnIdle { assertTrue("$mode/$target must really be held", held[target] == true) }
                val during = capture("press_$target")
                val changed = difference(before, during)
                val row = JSONObject().put("theme", mode).put("target", target).put("held", true)
                    .put("before", save("home62-press-$mode-$target-before", before))
                    .put("during", save("home62-press-$mode-$target-held", during)).put("changedPixels", changed)
                presses.put(row)
                node.performTouchInput { up() }
                compose.runOnIdle { assertEquals("Exactly one real release click", count + 1, clicks[target] ?: 0); assertFalse(held[target] == true) }
                row.put("releaseClicks", compose.runOnIdle { (clicks[target] ?: 0) - count })
                assertEquals("$mode/$target press must not paint a state overlay", 0, changed)
            }
            val logos = JSONArray()
            for (provider in providers) {
                val bitmap = capture("search_icon_$provider")
                val border = corners(bitmap)
                assertTrue("$provider has no square backing", border.all { near(it, background) })
                var left = bitmap.width; var right = -1; var ink = 0
                for (y in 0 until bitmap.height) for (x in 0 until bitmap.width) if (!near(bitmap.getPixel(x, y), background)) {
                    ink++; left = minOf(left, x); right = maxOf(right, x)
                }
                assertTrue("$provider must render its mark", ink > 0)
                // The original G spans 21.56/24 units; 88% retains its own clear extent.
                if (provider == "google") assertTrue("No old 2dp inner padding", right - left + 1 >= bitmap.width * .88f)
                logos.put(JSONObject().put("provider", provider).put("image", save("home62-logo-$mode-$provider", bitmap))
                    .put("cornerArgb", JSONArray(border)).put("inkPixels", ink).put("inkLeft", left).put("inkRight", right))
            }
            val empty = capture("profile_avatar_default")
            val selected = capture("profile_avatar_selected")
            val clearX = empty.width / 2; val clearY = empty.height / 4
            assertTrue("Gap between pixel ears has no circle fill", near(empty.getPixel(clearX, clearY), background))
            val earY = empty.height / 8
            val earXs = listOf(empty.width / 12, empty.width - 1 - empty.width / 12)
            assertTrue("Pixel ears remain visible outside a circular crop", earXs.all { !near(empty.getPixel(it, earY), background) })
            assertTrue("Default mark must be visible", difference(empty, Bitmap.createBitmap(empty.width, empty.height, Bitmap.Config.ARGB_8888).apply { eraseColor(background) }) > 0)
            assertTrue("Selected avatar stays circular", corners(selected).all { near(it, background) })
            assertTrue("Selected avatar photo retained", near(selected.getPixel(selected.width / 2, selected.height / 2), photoColor))
            artwork.put(JSONObject().put("theme", mode).put("backgroundArgb", background).put("logos", logos)
                .put("panel", save("home62-artwork-$mode", capture("artwork_panel")))
                .put("defaultAvatar", save("home62-avatar-$mode-default", empty))
                .put("defaultClearProbe", JSONObject().put("x", clearX).put("y", clearY).put("argb", empty.getPixel(clearX, clearY)))
                .put("defaultEarProbes", JSONArray(earXs.map { JSONObject().put("x", it).put("y", earY).put("argb", empty.getPixel(it, earY)) }))
                .put("selectedAvatar", save("home62-avatar-$mode-selected", selected)).put("selectedCenterArgb", photoColor))
            settleTouchBaseline()
            val beforeState = focusState()
            val unfocused = capture("press_plain")
            val beforeImage = save("home62-focus-$mode-before", unfocused)
            val diagnostic = JSONObject().put("theme", mode).put("beforeState", beforeState).put("before", beforeImage)
            focusDiagnostics.put(diagnostic)
            focusDiagnosticFile.writeText(focusDiagnostics.toString(2) + "\n")
            assertTrue("Focus baseline must use Android touch mode", beforeState.getBoolean("touchMode"))
            compose.onNodeWithTag("press_plain", useUnmergedTree = true).assertIsNotFocused()
            compose.runOnIdle { assertTrue(inputMode.requestInputMode(InputMode.Keyboard)); focusRequester.requestFocus() }
            compose.mainClock.advanceTimeBy(400); compose.waitForIdle()
            val afterState = focusState()
            val focused = capture("press_plain"); val focusPixels = difference(unfocused, focused)
            val afterImage = save("home62-focus-$mode-after", focused)
            diagnostic.put("afterState", afterState).put("after", afterImage).put("changedPixels", focusPixels)
            focusDiagnosticFile.writeText(focusDiagnostics.toString(2) + "\n")
            assertTrue("Focused sample must use Android keyboard mode", afterState.getBoolean("keyboardMode"))
            compose.onNodeWithTag("press_plain", useUnmergedTree = true).assertIsFocused()
            assertTrue("Keyboard focus must remain visible", focusPixels > 0)
            focus.put(JSONObject().put("theme", mode).put("focused", true).put("changedPixels", focusPixels)
                .put("before", beforeImage).put("after", afterImage))
            compose.runOnIdle { focusManager.clearFocus(force = true) }
        }
        proof.writeText(JSONObject().put("schema", "mouse-home62-chrome/v1").put("passed", true)
            .put("scope", "Android component fixture: real Compose input/rendering, no account or physical-device acceptance")
            .put("package", context.packageName).put("sdk", Build.VERSION.SDK_INT).put("versionCode", BuildConfig.VERSION_CODE)
            .put("nativeTestMethods", 1).put("physicalDeviceAcceptance", false)
            .put("presses", presses).put("artwork", artwork).put("focus", focus).toString(2) + "\n")
    }
}
