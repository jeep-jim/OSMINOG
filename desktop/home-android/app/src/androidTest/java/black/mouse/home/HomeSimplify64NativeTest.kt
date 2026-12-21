package black.mouse.home

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Installed UI proof on a disposable guest profile and an owned loopback site.
 * Gestures and navigation use Android input. Fixture setup is explicitly separate
 * from observations; no test callback simulates scrolling, colors or privacy.
 */
@RunWith(AndroidJUnit4::class)
class HomeSimplify64NativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private lateinit var activity: MainActivity
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private val cases = JSONArray()
    private val screenshots = JSONArray()
    private val pageFrames = JSONArray()
    private val browserEdges = JSONObject()

    private fun <T> onMain(block: () -> T): T {
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return requireNotNull(result).getOrThrow()
    }
    private fun await(message: String, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 25000
        while (SystemClock.elapsedRealtime() < end) {
            if (Build.VERSION.SDK_INT >= 34) instrumentation.uiAutomation.clearCache()
            if (condition()) return
            SystemClock.sleep(100)
        }
        fail(message)
    }
    private fun find(tag: String) = device.findObject(By.pkg(context.packageName).res(tag))
    private fun node(tag: String): UiObject2 {
        await("Visible control required: $tag") { find(tag)?.visibleBounds?.isEmpty == false }
        return requireNotNull(find(tag))
    }
    private fun click(tag: String) { node(tag).click(); device.waitForIdle(500) }
    private fun record(id: String, facts: JSONObject = JSONObject()) {
        cases.put(facts.put("id", id).put("passed", true))
    }
    private fun binding(file: File): JSONObject {
        val bytes = file.readBytes()
        val hash = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        return JSONObject().put("file", file.name).put("size", bytes.size).put("sha256", hash)
    }
    private fun capture(name: String) {
        device.waitForIdle(500)
        val file = File(evidence, "home64-$name.png")
        assertTrue("Capture the actual displayed native frame", device.takeScreenshot(file))
        screenshots.put(binding(file))
    }
    /** Inspect the browser outside Gecko, in the same screenshot as the site.
     * Sample near the page side of each system bar, excluding hardware cutouts.
     * A majority of matches tolerates individual system glyphs. */
    private fun browserEdgesMatch(name: String, bitmap: Bitmap, bounds: Rect, expected: Pair<String, String>): Boolean {
        val insets = onMain { ViewCompat.getRootWindowInsets(activity.window.decorView) } ?: return false
        val bottom = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
        val cutouts = insets.displayCutout?.boundingRects.orEmpty()
        val topColor = Color.parseColor(expected.first)
        val themeBottom = if (name == "page-light") "#f5f5f7" else "#25272c"
        val bottomColor = Color.parseColor(themeBottom)
        val icons = onMain {
            val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
            bars.isAppearanceLightStatusBars to bars.isAppearanceLightNavigationBars
        }
        val evidence = JSONObject().put("expectedTop", expected.first).put("expectedBottom", themeBottom)
            .put("darkStatusIcons", icons.first).put("darkNavigationIcons", icons.second)
        browserEdges.put(name, evidence)
        fun band(label: String, y: Int, background: Int): Boolean {
            if (y !in 0 until bitmap.height) return false
            val colors = JSONArray()
            evidence.put(label, colors)
            var same = 0
            for (column in 1..9) {
                val x = bounds.left + bounds.width() * column / 10
                if (cutouts.any { it.contains(x, y) }) continue
                val pixel = bitmap.getPixel(x, y)
                colors.put(hex(pixel))
                if ((pixel ushr 24) == 255 && listOf(0, 8, 16).all {
                    kotlin.math.abs(((pixel ushr it) and 255) - ((background ushr it) and 255)) <= 3
                }) same++
            }
            return same * 2 > colors.length()
        }
        val topMatches = bounds.top < 10 || band("top", bounds.top - 6, topColor)
        val bottomMatches = bottom < 10 || band("bottom", bitmap.height - bottom + 6, bottomColor)
        // Sample the opaque padding above the address field. In reading mode
        // the whole row is hidden, leaving only the system navigation area.
        val controlsMatch = name == "page-reading" || band("controls", bounds.bottom + 1, bottomColor)
        return topMatches && bottomMatches && controlsMatch &&
            icons.first == (Color.luminance(topColor) > .18f) && icons.second == (Color.luminance(bottomColor) > .18f)
    }
    /** DOM reports alone cannot prove that Gecko's display reached the screen. */
    private fun capturePage(name: String) {
        assertFalse("Only ordinary owned pages may be captured", onMain { activity.home.privateMode })
        assertEquals("Ordinary page capture must retain the normal window policy", 0, onMain {
            activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE
        })
        val file = File(evidence, "home64-$name.png")
        var observed = JSONObject().put("file", file.name).put("matched", false)
        try {
            await("The displayed site header and footer must paint inside the real Gecko viewport: $name") {
                val bounds = viewBounds()
                // Compare the screen to the fixture's author palette, independently
                // of the browser UI and the value reported by the DOM.
                val expected = if (name == "page-light") "#e4eaf2" to "#cedbea" else "#202f45" to "#293b53"
                if (!device.takeScreenshot(file)) false
                else {
                    val bitmap = BitmapFactory.decodeFile(file.path)
                    if (bitmap == null) false
                    else try {
                        val samples = JSONArray()
                        var matched = bounds.left >= 0 && bounds.top >= 0 &&
                            bounds.right <= bitmap.width && bounds.bottom <= bitmap.height && bounds.height() > 24
                        if (matched) {
                            matched = browserEdgesMatch(name, bitmap, bounds, expected)
                            listOf(bounds.top + 6 to Color.parseColor(expected.first),
                                bounds.bottom - 7 to Color.parseColor(expected.second)).forEach { (y, color) ->
                                listOf(bounds.left + bounds.width() / 4, bounds.left + bounds.width() * 3 / 4).forEach { x ->
                                    val actual = bitmap.getPixel(x, y)
                                    samples.put(JSONObject().put("x", x).put("y", y).put("actual", hex(actual)).put("expected", hex(color)))
                                    matched = matched && (actual ushr 24) == 255 && listOf(0, 8, 16).all {
                                        kotlin.math.abs(((actual ushr it) and 255) - ((color ushr it) and 255)) <= 3
                                    }
                                }
                            }
                        }
                        observed = JSONObject().put("file", file.name).put("viewBounds", rect(bounds))
                            .put("samples", samples).put("matched", matched)
                        matched
                    } finally { bitmap.recycle() }
                }
            }
        } catch (error: Throwable) {
            // Keep the live ordinary-page display state before teardown changes
            // surfaces. These diagnostics never run on a private document.
            if (!onMain { activity.home.privateMode }) {
                listOf("layers" to "dumpsys SurfaceFlinger", "windows" to "dumpsys window",
                    "logcat" to "logcat -d -t 1500 -b main -b system").forEach { (suffix, command) ->
                    runCatching { File(evidence, "home64-$name-$suffix.txt")
                        .writeText(device.executeShellCommand(command).take(2 * 1024 * 1024)) }
                }
            }
            throw error
        } finally { pageFrames.put(observed) }
        screenshots.put(binding(file))
    }
    private fun rect(value: Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun hex(color: Int?) = color?.let { "#%06x".format(it and 0xffffff) }
    private fun viewBounds(): Rect = onMain {
        val view = requireNotNull(activity.controller.visibleBrowserView())
        val xy = IntArray(2); view.getLocationOnScreen(xy)
        Rect(xy[0], xy[1], xy[0] + view.width, xy[1] + view.height)
    }
    private fun pageReady(url: String, pages: FixturePages, id: String) {
        await("Owned document $id must render in the current Gecko session") {
            pages.report(id) != null && onMain {
                activity.home.current?.url == url && !activity.controller.currentStatus.loading &&
                    !activity.controller.overviewVisible && activity.controller.visibleBrowserView()?.hasPresentedSessionFrame == true
            }
        }
    }

    @Test fun simplifiedInterfaceAndPrivateState() {
        check(BuildConfig.DEBUG) { "This fixture runs only in the isolated debug app" }
        // The network and gesture fixtures used the guest button on this AVD.
        // Exercise the other route on the same guest without ever submitting credentials.
        val prefs = context.getSharedPreferences("mouse-home-preferences", android.content.Context.MODE_PRIVATE)
        check(prefs.getString("profile", null)?.startsWith("guest-") != false)
        val completedBefore = prefs.getBoolean("welcomeComplete", false)
        assertTrue(prefs.edit().remove("welcomeComplete").commit())
        val logo: Rect
        val signIn: Rect
        val guest: Rect
        try {
            context.startActivity(Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            node("welcome_screen")
            logo = node("welcome_logo").visibleBounds
            val languageRow = node("welcome_language_en").visibleBounds
            node("welcome_language_ru")
            signIn = node("welcome_sign_in").visibleBounds
            guest = node("welcome_continue").visibleBounds
            assertTrue("Mouse, languages, sign-in and guest actions appear in order",
                logo.bottom <= languageRow.top && languageRow.bottom <= signIn.top && signIn.bottom <= guest.top)
            click("welcome_sign_in")
            node("account_id"); node("account_password")
            assertNull("Sign-in must not preselect registration", find("account_name"))
            assertTrue(prefs.getBoolean("welcomeComplete", false))
            click("panel_close")
            await("Closing optional sign-in goes straight to Home") {
                find("home_sheet") == null && find("home_address") != null && find("avatar_picker") == null
            }
        } finally {
            if (completedBefore && !prefs.getBoolean("welcomeComplete", false))
                assertTrue(prefs.edit().putBoolean("welcomeComplete", true).commit())
        }
        await("Home must complete native startup") {
            onMain {
                ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .filterIsInstance<MainActivity>().singleOrNull()?.let {
                        activity = it; it.accountReady && !it.startupLocked && it.controller.ready
                    } == true
            }
        }
        val originalProfile = onMain { activity.home.profileKey }
        val originalTheme = onMain { activity.home.theme }
        val originalLanguage = onMain { activity.home.language }
        val originalWindows = onMain { activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url } }
        val configurator = Configurator.getInstance()
        val originalIdle = configurator.waitForIdleTimeout
        val pages = FixturePages()
        val proof = JSONObject().put("schema", "mouse-home64-simplify-v1").put("fixture", true)
            .put("welcome", JSONObject().put("logoBounds", rect(logo)).put("signInBounds", rect(signIn))
                .put("guestBounds", rect(guest)).put("mouseIdFormOpened", true).put("optionalSignIn", true))
            .put("physicalPhoneVerified", false).put("cases", cases).put("screenshots", screenshots)
            .put("pageFrames", pageFrames).put("browserEdges", browserEdges)
        var completed = false
        try {
            configurator.setWaitForIdleTimeout(0L); device.setOrientationNatural()
            onMain {
                activity.controller.switchProfile(activity.home.newGuest())
                activity.home.chooseLanguage("en"); activity.home.chooseTheme("light")
                activity.controller.showOverview()
            }
            HomeNativeNavigation.skipAvatarChoiceIfShown(device)
            val seeded = onMain {
                val state = activity.home
                val beforeAdd = state.revision
                val missingRooms = 5 - state.rooms.size
                while (state.rooms.size < 5) state.addRoom("Fixture room ${state.rooms.size + 1}")
                assertEquals("One profile revision per created room", beforeAdd + missingRooms, state.revision)
                val beforeRepeat = state.revision
                val selected = requireNotNull(state.current)
                repeat(10) {
                    state.selectWindow(selected.id)
                    state.updateWindow(selected.id) { it.copy(url = selected.url, title = selected.title) }
                }
                assertEquals("Repeated window/metadata notifications must not rewrite the profile", beforeRepeat, state.revision)
                proof.put("redundantRevisions", state.revision - beforeRepeat)
                state.selectRoom(state.rooms.first().id)
                val first = requireNotNull(state.current).id
                state.updateWindow(first) { it.copy(url = pages.url("normal-0"), title = "Fixture 1") }
                repeat(14) { index ->
                    val window = state.newWindow(false, pages.url("normal-${index + 1}"))
                    state.updateWindow(window.id) { it.copy(title = "Fixture ${index + 2}") }
                }
                state.selectWindow(first)
                activity.controller.showOverview()
                Triple(first, state.rooms.map { it.id }, state.visibleWindows.last().id)
            }
            val firstWindow = seeded.first
            val roomIds = seeded.second
            val overflowWindow = seeded.third
            proof.put("profile", onMain { activity.home.profileKey })
            listOf("home_account", "home_quick_flash", "home_burrow", "home_settings", "home_quick_theme").forEach { node(it) }
            assertNull("No separate global menu in the Home header", find("home_menu"))
            assertNull("Remote belongs inside Settings", find("home_quick_tv"))
            assertNull("No sixth room control", find("home_room_5"))
            record("home-primary-actions")
            capture("home-light")
            val rowTwo = node("home_grid_slot_3").visibleBounds
            val rowThree = node("home_grid_slot_6").visibleBounds
            val rowFour = node("home_grid_slot_11").visibleBounds
            val gapCenter = (rowTwo.bottom + rowThree.top) / 2
            val leftHint = node("home_room_previous").visibleBounds
            val rightHint = node("home_room_next").visibleBounds
            val downHint = node("home_room_down").visibleBounds
            val barTop = node("home_address_bar").visibleBounds.top
            assertTrue("Both room hints centered in the gap between rows 2 and 3",
                listOf(leftHint, rightHint).all { kotlin.math.abs(it.centerY() - gapCenter) <= 2 })
            assertTrue("Down hint remains visible above search and below the cards",
                downHint.top >= rowFour.bottom && downHint.bottom <= barTop)
            proof.put("navigationHints", JSONObject().put("centerY", gapCenter)
                .put("left", rect(leftHint)).put("right", rect(rightHint)).put("down", rect(downHint))
                .put("rowFourBottom", rowFour.bottom).put("searchTop", barTop)
                .put("rim", rect(node("home_burrow_asset").visibleBounds))
                .put("bridge", rect(node("home_rooms_gradient").visibleBounds))
                .put("flash", rect(node("home_quick_flash_icon").visibleBounds)))

            val pager = node("home_rooms_pager").visibleBounds
            assertTrue(device.swipe(pager.left + pager.width() * 4 / 5, pager.centerY(),
                pager.left + pager.width() / 5, pager.centerY(), 45))
            await("Horizontal swipe selects the next room in the same Home") {
                onMain { activity.home.activeRoomId == roomIds[1] }
            }
            assertNull("Room swipe must not open a duplicate sheet", find("home_sheet"))
            assertTrue(device.swipe(pager.left + pager.width() / 5, pager.centerY(),
                pager.left + pager.width() * 4 / 5, pager.centerY(), 45))
            await("Reverse swipe returns to the original room") { onMain { activity.home.activeRoomId == roomIds[0] } }
            record("horizontal-room-swipe", JSONObject().put("input", "UiDevice.swipe").put("roomCount", roomIds.size))

            val grid = node("home_grid_viewport").visibleBounds
            repeat(3) {
                if (find("home_overflow_window_$overflowWindow")?.visibleBounds?.isEmpty != false) {
                    assertTrue(device.swipe(grid.centerX(), grid.top + grid.height() * 4 / 5,
                        grid.centerX(), grid.top + grid.height() / 4, 40))
                    device.waitForIdle(500)
                }
            }
            node("home_overflow_window_$overflowWindow")
            assertNull("Additional windows stay in the main grid", find("home_sheet"))
            record("vertical-overflow-in-main-grid", JSONObject().put("input", "UiDevice.swipe"))
            capture("home-more-windows")

            click("home_settings")
            node("settings_destinations")
            listOf("home_customize", "search_engine", "settings_protection", "settings_background_audio", "settings_saved", "home_tv", "settings_updates").forEach { node(it) }
            assertNull("Account no longer duplicates into Settings", find("account_id"))
            assertNull("No broken default-link action", find("set_default"))
            assertNull("No apps route", find("home_apps"))
            capture("settings")
            click("home_customize"); node("theme_light"); click("theme_dark")
            await("Visible theme action changes the global Mouse theme") { onMain { activity.home.theme == "dark" } }
            capture("appearance-dark")
            click("panel_back"); node("settings_destinations")
            click("panel_close"); node("home_settings")
            record("settings-one-root-and-back")
            capture("home-dark")

            click("home_account"); node("account_id"); node("account_password")
            assertNull("Account opens its own content", find("settings_destinations"))
            click("panel_close")
            await("The account sheet must finish closing before the ordinary page can receive input") {
                find("home_sheet") == null && onMain {
                    activity.hasWindowFocus() &&
                        activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
                }
            }
            record("direct-account-entry")

            // This separate top-level site does not provide dark CSS. A dark
            // preference must arrive without any edits to the author's palette.
            onMain {
                activity.controller.select(activity.home.windows.first { it.url == pages.url("normal-1") }.id)
            }
            pageReady(pages.url("normal-1"), pages, "normal-1")
            await("A site without dark styles must retain its original colors and attributes") {
                val plain = pages.report("normal-1")
                plain != null && plain.optBoolean("darkQuery") && plain.optBoolean("authorStylesIntact") &&
                    plain.optString("authorBody") == "#f4f6f8" && plain.optString("top") == "#e4eaf2" &&
                    plain.optString("bottom") == "#cedbea"
            }

            await("Light website in dark Mouse needs dark status icons and light navigation icons") {
                onMain { activity.pageBarIcons == (true to false) }
            }

            // The other page opts in using only prefers-color-scheme.
            proof.put("beforeSiteOpen", onMain {
                JSONObject().put("windowSecure", activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
                    .put("windowFocused", activity.hasWindowFocus())
                    .put("previewAttempt", activity.controller.previewAttemptStatus(activity.home.profileKey, firstWindow)?.toString())
            })
            onMain { activity.controller.select(firstWindow) }
            pageReady(pages.url("normal-0"), pages, "normal-0")
            val displayedView = onMain { requireNotNull(activity.controller.visibleBrowserView()) }
            val displayedSession = onMain { requireNotNull(displayedView.session) }
            var matchedDarkReport: JSONObject? = null
            await("The site's native dark media query supplies its own palette") {
                val report = pages.report("normal-0")
                val matches = report != null && report.optBoolean("darkQuery") && report.optBoolean("authorStylesIntact") &&
                    report.optString("authorBody") == "#171d29" && report.optString("top") == "#202f45" &&
                    report.optString("bottom") == "#293b53"
                if (matches) matchedDarkReport = report
                matches
            }
            val displayed = viewBounds()
            val controls = node("page_controls_surface").visibleBounds
            assertTrue("Site viewport ends before browser controls", displayed.bottom <= controls.top + 1)
            assertTrue("Site viewport has useful height", displayed.height() > 300)
            val darkDocument = requireNotNull(matchedDarkReport).getString("documentId")
            record("site-theme-and-viewport", JSONObject().put("viewBounds", rect(displayed))
                .put("fixedPaletteUnchanged", true).put("nativeDarkQuery", true)
                .put("controlsBounds", rect(controls)).put("bodyBrightness", requireNotNull(matchedDarkReport).getDouble("backgroundBrightness")))
            capturePage("page-dark")
            val hideOffsets = java.util.concurrent.CopyOnWriteArrayList<Int>()
            val showOffsets = java.util.concurrent.CopyOnWriteArrayList<Int>()
            onMain { activity.controller.controlsOffsetObserver = { offset ->
                if (hideOffsets.lastOrNull() != offset && hideOffsets.size < 80) hideOffsets.add(offset)
            } }

            assertTrue(device.swipe(displayed.centerX(), displayed.top + displayed.height() * 4 / 5,
                displayed.centerX(), displayed.top + displayed.height() / 4, 45))
            await("Downward page reading hides browser controls after the gesture") {
                pages.report("normal-0")?.optDouble("scrollY", 0.0)?.let { it > 80 } == true &&
                    onMain { !activity.controller.browserControlsVisible } && find("page_controls_surface") == null
            }
            val expanded = viewBounds()
            assertTrue("Hidden controls return their space to the actual Gecko viewport", expanded.height() > displayed.height())
            capturePage("page-reading")
            onMain { activity.controller.controlsOffsetObserver = { offset ->
                if (showOffsets.lastOrNull() != offset && showOffsets.size < 80) showOffsets.add(offset)
            } }
            // Hold a short reverse stroke. Checking only after swipe() returns
            // would let the old wait-for-pointer-up behavior pass again.
            val start = SystemClock.uptimeMillis()
            val originY = expanded.centerY().toFloat()
            val slop = onMain { ViewConfiguration.get(activity).scaledTouchSlop }
            fun touch(action: Int, y: Float) {
                val event = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action,
                    expanded.centerX().toFloat(), y, 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                try { instrumentation.sendPointerSync(event) } finally { event.recycle() }
            }
            touch(MotionEvent.ACTION_DOWN, originY)
            try {
                touch(MotionEvent.ACTION_MOVE, originY + slop * .5f)
                touch(MotionEvent.ACTION_MOVE, originY + slop * 2f)
                await("Controls must be visible before the reverse drag ends") {
                    onMain { displayedView.pointerGestureActive && activity.controller.browserControlsVisible } &&
                        viewBounds().height() == displayed.height() && find("page_controls_surface") != null
                }
            } finally {
                touch(MotionEvent.ACTION_UP, originY + slop * 2f)
            }
            onMain { activity.controller.controlsOffsetObserver = null }
            val scale = android.provider.Settings.Global.getFloat(context.contentResolver,
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
            val motion = JSONObject().put("scale", scale).put("height", controls.height())
                .put("hide", JSONArray(hideOffsets)).put("show", JSONArray(showOffsets))
            proof.put("controlsMotion", motion)
            if (scale > 0f) {
                assertTrue("Toolbar must slide out through intermediate positions: $motion",
                    hideOffsets.any { it in 1 until controls.height() } && hideOffsets.zipWithNext().all { it.first <= it.second })
                assertTrue("Toolbar must slide back through intermediate positions: $motion",
                    showOffsets.any { it in 1 until controls.height() } && showOffsets.zipWithNext().all { it.first >= it.second })
            }
            record("page-controls-follow-real-scroll", JSONObject().put("input", "UiDevice.swipe")
                .put("reverseWhileHeld", true).put("reverseTravelPx", slop * 2)
                .put("shownHeight", displayed.height()).put("hiddenHeight", expanded.height()))

            val pageButton = node("home_page_menu").visibleBounds
            val addressField = node("home_address").visibleBounds
            val homeButton = node("home_windows").visibleBounds
            assertTrue("Page settings left, window count right", pageButton.right <= addressField.left && addressField.right <= homeButton.left)
            proof.put("pageButtons", JSONObject().put("settings", rect(pageButton)).put("field", rect(addressField)).put("windows", rect(homeButton)))
            click("home_page_menu")
            listOf("menu_reload", "site_info", "find_page", "desktop_site", "close_window").forEach { node(it) }
            node(if (onMain { activity.home.blockAds }) "page_filter" else "page_protection")
            listOf("home_apps", "home_settings", "home_rooms", "home_flash", "home_tv").forEach {
                assertNull("Page menu has no global destination $it", find(it))
            }
            capture("page-menu")
            click("panel_close")
            click("home_address")
            node("home_address").text = "fixture keeps text 64"
            click("home_search_provider")
            val provider = onMain { if (activity.home.searchEngine == "google") "yandex" else "google" }
            click("search_provider_$provider")
            await("Search-provider choice preserves the text already entered") {
                find("home_address")?.text == "fixture keeps text 64"
            }
            click("home_close_search")
            record("page-menu-current-site-only", JSONObject().put("searchProviderRetainsInput", true))

            click("home_windows"); node("home_quick_theme")
            await("Home keeps the page attached while removing its input and accessibility") {
                onMain {
                    activity.controller.overviewVisible && activity.controller.visibleBrowserView() == null &&
                        displayedView.isAttachedToWindow && !displayedView.isEnabled && !displayedView.isFocusable &&
                        displayedView.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS &&
                        displayedView.session === displayedSession
                }
            }
            val originalAddress = pages.url("normal-0")
            await("The window counter keeps the current site's full URL in Home") {
                find("home_address")?.text == originalAddress
            }
            val resumeArrow = node("home_return_to_page").visibleBounds
            val resumeIcon = node("home_return_favicon").visibleBounds
            val resumeAddress = node("home_address").visibleBounds
            val privateButton = node("home_private_toggle").visibleBounds
            assertTrue("Return, favicon, URL and incognito have independent targets",
                resumeArrow.right <= resumeIcon.left && resumeIcon.right <= resumeAddress.left &&
                    resumeAddress.right <= privateButton.left)
            click("home_quick_theme")
            await("Light action switches back globally") { onMain { activity.home.theme == "light" } }
            click("home_return_to_page")
            node("home_page_menu")
            await("Existing page follows the light theme without losing its URL") {
                val light = pages.report("normal-0")
                light != null && !light.optBoolean("darkQuery", true) && light.optBoolean("authorStylesIntact") &&
                    light.optString("documentId") == darkDocument && light.optString("authorBody") == "#f4f6f8" &&
                    light.optString("top") == "#e4eaf2" && light.optString("bottom") == "#cedbea" &&
                    onMain { activity.home.current?.id == firstWindow && activity.home.current?.url == pages.url("normal-0") }
            }
            assertSame("Returning from Home keeps the actual native page host", displayedView,
                onMain { activity.controller.visibleBrowserView() })
            assertSame("Theme changes preserve the existing document session", displayedSession,
                onMain { activity.controller.activeSession })
            record("existing-site-follows-global-light", JSONObject().put("sameNativeView", true)
                .put("sameSession", true).put("sameDocument", true).put("nativeLightQuery", true)
                .put("hiddenPageInputDisabled", true))
            capturePage("page-light")
            click("home_windows"); click("home_return_favicon")
            await("The favicon also restores the same open document without reloading") {
                onMain { activity.controller.visibleBrowserView() === displayedView &&
                    activity.controller.activeSession === displayedSession && activity.home.activeWindowId == firstWindow } &&
                    pages.report("normal-0")?.optString("documentId") == darkDocument && find("home_windows") != null
            }
            proof.put("quickReturn", JSONObject().put("arrow", rect(resumeArrow)).put("favicon", rect(resumeIcon))
                .put("address", rect(resumeAddress)).put("private", rect(privateButton)).put("fullUrl", true)
                .put("sameSession", true).put("sameDocument", true))

            click("home_windows"); click("home_private_toggle")
            await("Private mode opens through the shared Home control") { onMain { activity.home.privateMode } }
            var stablePrivateHeader = 0
            await("The visible shared header must identify incognito and disable the account") {
                val observation = runCatching {
                    val header = find("home_account")
                    val visible = header?.visibleBounds?.isEmpty == false
                    val description = header?.contentDescription.orEmpty()
                    val label = header?.text.orEmpty()
                    // Compose exports a merging parent's description as its
                    // synthetic accessibility child. Scope both lookups to the
                    // actual account header, not another incognito label.
                    val descriptionChild = header?.findObject(By.desc("Incognito"))
                    val labelChild = header?.findObject(By.res("home_account_label"))
                    val enabled = header?.isEnabled != false
                    JSONObject().put("visible", visible).put("description", description)
                        .put("label", label).put("enabled", enabled)
                        .put("descendantDescription", descriptionChild?.contentDescription.orEmpty())
                        .put("descendantDescriptionVisible", descriptionChild?.visibleBounds?.isEmpty == false)
                        .put("descendantLabel", labelChild?.text.orEmpty())
                }.getOrElse { JSONObject().put("observationError", it.javaClass.simpleName) }
                // Only the non-sensitive mode label is recorded, never a private document.
                proof.put("privateHeader", observation)
                val matches = observation.optBoolean("visible") && !observation.optBoolean("enabled", true) &&
                    (observation.optString("description") == "Incognito" ||
                        (observation.optString("descendantDescription") == "Incognito" &&
                            observation.optBoolean("descendantDescriptionVisible"))) &&
                    onMain { activity.home.privateMode &&
                        activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0 }
                stablePrivateHeader = if (matches) stablePrivateHeader + 1 else 0
                stablePrivateHeader >= 2
            }
            val mascot = node("home_private_mascot").visibleBounds
            val search = node("home_address").visibleBounds
            node("home_private_toggle")
            assertNull("No regular URL shortcut in private mode", find("home_return_to_page"))
            assertNull("No regular favicon in private mode", find("home_return_favicon"))
            assertTrue("Private start artwork is above the search field", mascot.bottom <= search.top)
            assertNull("A single empty private window has no tile grid", find("home_grid_viewport"))
            proof.put("privateStart", JSONObject().put("mascotBounds", rect(mascot)).put("searchBounds", rect(search)))
            val privateOne = pages.url("private-one")
            onMain { activity.controller.open(privateOne) }
            pageReady(privateOne, pages, "private-one")
            assertTrue("Incognito has no page-derived bar colors", onMain {
                activity.controller.pageEdgeColors == null && activity.pageBarIcons == null
            })
            await("Private fixture actually sets cookies and local storage") {
                pages.report("private-one")?.optBoolean("written", false) == true
            }
            val snapshot = onMain {
                activity.home.persist()
                File(context.filesDir, "home/${activity.home.profileKey}.json").readText()
            }
            assertFalse("Private URL is absent from durable profile data", snapshot.contains("private-one"))
            assertTrue("Ordinary windows remain persisted", snapshot.contains("normal-0"))
            assertTrue("Private visit is absent from history", onMain { activity.home.history.none { it.url == privateOne } })
            assertNull("Private page does not expose a retained preview", onMain {
                activity.controller.previewFor(requireNotNull(activity.home.current))
            })
            click("home_page_menu"); click("close_window")
            await("Closing the last private window ends private mode") { onMain { !activity.home.privateMode && activity.home.windows.none { it.privateMode } } }
            record("private-visit-not-persisted")

            // Same origin, new private context: real Gecko storage must be empty.
            if (find("home_windows") != null) click("home_windows")
            node("home_private_toggle"); click("home_private_toggle")
            val privateTwo = pages.url("private-two")
            onMain { activity.controller.open(privateTwo) }
            pageReady(privateTwo, pages, "private-two")
            val privateReport = requireNotNull(pages.report("private-two"))
            assertFalse("Previous private cookie is gone", privateReport.getBoolean("previousCookie"))
            assertFalse("Previous private local storage is gone", privateReport.getBoolean("previousLocal"))
            assertFalse("Previous private session storage is gone", privateReport.getBoolean("previousSession"))
            click("home_page_menu"); click("close_private")
            await("Explicit close-all also ends the private session") { onMain { !activity.home.privateMode } }
            record("last-private-close-isolates-next-session")
            completed = true
            proof.put("passed", true)
        } catch (error: Throwable) {
            proof.put("passed", false).put("failure", error.javaClass.name + ": " + error.message)
            if (::activity.isInitialized && !onMain { activity.home.privateMode }) runCatching { capture("failure") }
            throw error
        } finally {
            File(evidence, "home64-simplify.json").writeText(proof.toString(2))
            pages.close()
            onMain {
                activity.controller.switchProfile(originalProfile)
                activity.home.chooseTheme(originalTheme); activity.home.chooseLanguage(originalLanguage)
                if (completed) assertEquals("Original ordinary workspace is preserved", originalWindows,
                    activity.home.windows.filterNot { it.privateMode }.map { it.id to it.url })
            }
            configurator.setWaitForIdleTimeout(originalIdle)
            device.unfreezeRotation()
        }
    }

    private class FixturePages : AutoCloseable {
        private val server = ServerSocket(0, 40, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newCachedThreadPool()
        private val reports = ConcurrentHashMap<String, JSONObject>()
        @Volatile private var stopped = false
        private val base = "http://127.0.0.1:${server.localPort}"
        init { workers.execute { while (!stopped) try { val socket = server.accept(); workers.execute { handle(socket) } } catch (_: Exception) { if (!stopped) throw IllegalStateException("Fixture listener failed") } } }
        fun url(id: String) = "$base/page?id=$id"
        fun report(id: String): JSONObject? = reports[id]
        private fun handle(socket: Socket) {
            socket.use {
                try {
                    socket.soTimeout = 10000
                    val reader = socket.getInputStream().bufferedReader()
                    val request = reader.readLine()?.split(' ') ?: return
                    if (request.size < 2) return
                    while (!reader.readLine().isNullOrEmpty()) Unit
                    val uri = URI(base + request[1])
                    val query = uri.rawQuery.orEmpty().split('&').mapNotNull { pair ->
                        val parts = pair.split('=', limit = 2)
                        if (parts.size == 2) parts[0] to URLDecoder.decode(parts[1], "UTF-8") else null
                    }.toMap()
                    val id = query["id"].orEmpty()
                    val body = if (uri.path == "/report") {
                        query["json"]?.let { json -> reports[id] = JSONObject(json) }; "ok"
                    } else if (uri.path == "/page") html(id) else ""
                    val bytes = body.toByteArray(Charsets.UTF_8)
                    val headers = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
                    socket.getOutputStream().write(headers.toByteArray(Charsets.US_ASCII)); socket.getOutputStream().write(bytes)
                } catch (_: Exception) { /* Closed document/teardown can cancel its own report. */ }
            }
        }
        private fun html(id: String): String {
            require(Regex("[a-z0-9-]{1,32}").matches(id))
            val optionalDarkStyles = if (id == "normal-0") """
                @media (prefers-color-scheme:dark){
                  html,body{background:#171d29;color:#f3f7fc}
                  header{background:#202f45}footer{background:#293b53}
                  section{background:#202f45;border-color:#415777}
                }""" else ""
            return """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
                <title>Mouse fixture $id</title><style>
                html,body{margin:0;background:#f4f6f8;color:#181b20;font:17px sans-serif}header{position:sticky;top:0;background:#e4eaf2;padding:18px;z-index:2}
                main{min-height:4500px;padding:24px}section{margin:24px 0;padding:24px;background:#e3eaf2;border:1px solid #c4ceda;border-radius:12px}
                footer{position:fixed;bottom:0;left:0;right:0;background:#cedbea;padding:18px;z-index:3}button{background:#25864b;color:white;border:0;padding:12px}
                $optionalDarkStyles
                </style></head><body><header>Site navigation · $id</header><main><h1>Space for the site</h1>
                <section>Products and page controls</section><section>Scroll the real document</section><button>Fixture action</button></main><footer>Site bottom menu · Cart</footer>
                <script>
                const id='$id';
                const query=matchMedia('(prefers-color-scheme: dark)');
                const documentId=String(performance.timeOrigin)+'-'+Math.random();
                const previousCookie=document.cookie.includes('mouse64private=');
                const previousLocal=localStorage.getItem('mouse64private')!==null;
                const previousSession=sessionStorage.getItem('mouse64private')!==null;
                let written=false;
                if(id==='private-one'){document.cookie='mouse64private=one;path=/;SameSite=Lax';localStorage.setItem('mouse64private','one');sessionStorage.setItem('mouse64private','one');written=document.cookie.includes('mouse64private=one')&&localStorage.getItem('mouse64private')==='one'&&sessionStorage.getItem('mouse64private')==='one';}
                function hex(value){return '#'+(value.match(/[\d.]+/g)||[]).slice(0,3).map(v=>Math.round(Number(v)).toString(16).padStart(2,'0')).join('');}
                function report(){if(document.hidden)return;const style=getComputedStyle(document.body);const nums=style.backgroundColor.match(/[\d.]+/g)||[];
                const data={scrollY:window.scrollY,background:style.backgroundColor,backgroundBrightness:(Number(nums[0])+Number(nums[1])+Number(nums[2]))/3,top:hex(getComputedStyle(document.querySelector('header')).backgroundColor),bottom:hex(getComputedStyle(document.querySelector('footer')).backgroundColor),previousCookie,previousLocal,previousSession,written};
                data.documentId=documentId;
                data.darkQuery=query.matches;
                data.authorBody=hex(style.backgroundColor);
                data.authorStylesIntact=!document.querySelector('[style],[class],[data-theme],[data-color-mode],[data-color-scheme]');
                fetch('/report?id='+id+'&json='+encodeURIComponent(JSON.stringify(data)),{cache:'no-store'}).catch(()=>{});}
                setInterval(report,180);report();</script></body></html>""".trimIndent()
        }
        override fun close() { stopped = true; runCatching { server.close() }; workers.shutdownNow() }
    }
}
