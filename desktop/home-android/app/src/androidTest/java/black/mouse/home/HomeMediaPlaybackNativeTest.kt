package black.mouse.home

import android.app.Notification
import android.app.NotificationManager
import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Handler
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Xml
import android.graphics.Rect
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import black.mouse.home.media.MediaPlaybackService
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoSession
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.ArrayDeque
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.abs

/** Real Gecko audio clock + Android media controls. No synthetic playback callback or YouTube claim. */
@RunWith(AndroidJUnit4::class)
class HomeMediaPlaybackNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val notifications get() = context.getSystemService(NotificationManager::class.java)
    private val audioManager get() = context.getSystemService(AudioManager::class.java)
    private val powerManager get() = context.getSystemService(PowerManager::class.java)
    private var competingFocus: AudioFocusRequest? = null
    private var batteryUnpluggedForTest = false
    private var lastPlayerActionObservation: JSONObject? = null
    private var lastPlayerCaptureObservation: JSONObject? = null
    private val recentSeekPositionObservations = ArrayDeque<JSONObject>()
    private lateinit var activity: MainActivity
    private lateinit var fixture: AudioFixture
    private val added = mutableListOf<String>()
    private var originalWindow = ""
    private val addedRooms = mutableListOf<String>()
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun main(action: () -> Unit) = instrumentation.runOnMainSync { action() }
    private fun <T> onMain(action: () -> T): T {
        val result = AtomicReference<T>()
        main { result.set(action()) }
        return result.get()
    }
    private fun eventually(message: String, wait: Long = 20_000L, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + wait
        while (!condition() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(100)
        assertTrue(message, condition())
    }
    private fun mediaNotification() = notifications.activeNotifications.firstOrNull { it.notification.category == Notification.CATEGORY_TRANSPORT }
    @Suppress("DEPRECATION")
    private fun nativeController(): MediaController {
        val token = mediaNotification()?.notification?.extras?.getParcelable<MediaSession.Token>(Notification.EXTRA_MEDIA_SESSION)
        return MediaController(context, requireNotNull(token) { "Real notification must contain Android MediaSession token" })
    }
    private fun probe(tag: String = "normal") = requireNotNull(fixture.probes[tag]) { "Actual HTML audio probe missing" }
    private fun clearAccessibilityCache() {
        // API35 is the pinned native gate. API34 exposes this public cache-only
        // operation; it does not send any command to the app or change playback.
        if (Build.VERSION.SDK_INT >= 34) {
            assertTrue("The native accessibility cache must clear before a fresh hierarchy read",
                instrumentation.uiAutomation.clearCache())
        }
    }
    private fun capture(name: String) {
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        clearAccessibilityCache()
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }
    private fun verifyPlayerCaptureXml(name: String, playing: Boolean) {
        val file = File(evidence, "$name.xml")
        val observation = JSONObject().put("name", name).put("observedAtMs", SystemClock.elapsedRealtime())
            .put("expectedPlaying", playing).put("xmlBytes", file.length())
        lastPlayerCaptureObservation = observation
        assertTrue("The original player hierarchy must be bounded", file.length() in 1..512 * 1024L)
        val parser = Xml.newPullParser()
        var playerCount = 0
        var toggleCount = 0
        var toggleDepth = -1
        var owned = true
        var actionable = false
        val label = StringBuilder()
        file.inputStream().use { stream ->
            parser.setInput(stream, "UTF-8")
            var event = parser.eventType
            while (event != XmlPullParser.END_DOCUMENT) {
                if (event == XmlPullParser.START_TAG && parser.name == "node") {
                    val tag = parser.getAttributeValue(null, "resource-id").orEmpty().substringAfterLast('/')
                    if (tag == "home_media_player" || tag == "home_media_toggle") {
                        owned = owned && parser.getAttributeValue(null, "package") == context.packageName
                    }
                    if (tag == "home_media_player") playerCount++
                    if (tag == "home_media_toggle") {
                        toggleCount++
                        toggleDepth = parser.depth
                        actionable = parser.getAttributeValue(null, "enabled") == "true" &&
                            parser.getAttributeValue(null, "clickable") == "true"
                    }
                    if (toggleDepth >= 0 && parser.depth >= toggleDepth) {
                        for (attribute in listOf("text", "content-desc")) {
                            parser.getAttributeValue(null, attribute)?.takeIf { it.isNotBlank() }?.let {
                                if (label.isNotEmpty()) label.append('\n')
                                label.append(it)
                            }
                        }
                    }
                } else if (event == XmlPullParser.END_TAG && parser.depth == toggleDepth) {
                    toggleDepth = -1
                }
                event = parser.next()
            }
        }
        observation.put("playerCount", playerCount).put("toggleCount", toggleCount)
            .put("ownedPackage", owned).put("enabledAndClickable", actionable).put("toggleText", label.toString())
        assertEquals("One actual player must be present in the original hierarchy", 1, playerCount)
        assertEquals("One actual toggle must be present in the original hierarchy", 1, toggleCount)
        assertTrue("The original player hierarchy must identify owned actionable controls", owned && actionable)
        val labels = if (playing) listOf("Pause", "Пауза") else listOf("Play", "Воспроизвести")
        assertTrue("The original player XML must match the observed playback state without rewriting it",
            labels.any { label.contains(it) })
    }
    private fun bounds(value: Rect) = JSONArray(listOf(value.left, value.top, value.right, value.bottom))
    private fun rect(value: JSONArray) = Rect(value.getInt(0), value.getInt(1), value.getInt(2), value.getInt(3))
    private fun tagged(tag: String) = By.pkg(context.packageName).res(tag)
    private fun action(tag: String): UiObject2 = requireNotNull(device.findObject(tagged(tag))) { "Visible native control missing: $tag" }
    @Suppress("DEPRECATION")
    private fun accessibilityNode(tag: String): AccessibilityNodeInfo {
        val pending = ArrayDeque<AccessibilityNodeInfo>()
        pending.add(requireNotNull(instrumentation.uiAutomation.rootInActiveWindow))
        var inspected = 0
        try {
            while (pending.isNotEmpty() && inspected++ < 512) {
                val node = pending.removeFirst()
                if (node.packageName?.toString() == context.packageName && node.viewIdResourceName == tag) return node
                try {
                    for (index in 0 until node.childCount) if (pending.size < 512) node.getChild(index)?.let(pending::addLast)
                } finally { node.recycle() }
            }
        } finally { pending.forEach { it.recycle() } }
        error("Live native accessibility control missing: $tag")
    }
    private fun seekRangeObservation(node: AccessibilityNodeInfo): JSONObject {
        fun finite(value: Float): Any = if (value.isFinite()) value.toDouble() else value.toString()
        return JSONObject().put("observedAtMs", SystemClock.elapsedRealtime())
            .put("resourceId", node.viewIdResourceName.orEmpty().take(200))
            .put("packageName", node.packageName?.toString().orEmpty().take(200))
            .put("visible", node.isVisibleToUser).put("enabled", node.isEnabled)
            .put("className", node.className?.toString().orEmpty().take(200))
            .put("stateDescription", if (Build.VERSION.SDK_INT >= 30)
                node.stateDescription?.toString().orEmpty().take(512) else JSONObject.NULL)
            .put("range", node.rangeInfo?.let { range ->
                JSONObject().put("type", range.type).put("min", finite(range.min))
                    .put("max", finite(range.max)).put("current", finite(range.current))
            } ?: JSONObject.NULL)
    }
    private fun playbackPositionObservation(): JSONObject = onMain {
        val media = activity.controller.media
        val state = media.snapshot()
        JSONObject().put("observedAtMs", SystemClock.elapsedRealtime())
            .put("activityLifecycleState", activity.lifecycle.currentState.name)
            .put("activityForeground", media.foreground)
            .put("controllerPlaying", state?.playing)
            .put("controllerPositionMs", state?.position)
            .put("controllerPlaybackRate", state?.rate)
            .put("controllerPositionUpdatedAtMs", state?.positionTime)
            .put("nowPlaying", media.nowPlaying?.let { current ->
                JSONObject().put("sourceId", current.sourceId).put("windowId", current.windowId)
                    .put("privateMode", current.privateMode).put("playing", current.playing)
                    .put("interrupted", current.interrupted).put("transitioning", current.transitioning)
                    .put("canSeek", current.canSeek).put("durationMs", current.durationMs)
                    .put("positionMs", current.positionMs).put("playbackRate", current.playbackRate)
                    .put("positionUpdatedAtMs", current.positionUpdatedAtMs)
            } ?: JSONObject.NULL)
    }
    private fun actualText(node: UiObject2): String = buildList {
        fun collect(value: UiObject2) {
            value.text?.takeIf { it.isNotBlank() }?.let(::add)
            value.contentDescription?.takeIf { it.isNotBlank() }?.let(::add)
            value.children.forEach(::collect)
        }
        collect(node)
    }.distinct().joinToString("\n")
    private fun captureFiles(name: String): JSONObject {
        capture(name)
        fun record(extension: String): JSONObject {
            val file = File(evidence, "$name.$extension")
            val sha = MessageDigest.getInstance("SHA-256").digest(file.readBytes())
                .joinToString("") { "%02x".format(it.toInt() and 255) }
            return JSONObject().put("file", file.name).put("size", file.length()).put("sha256", sha)
        }
        return JSONObject().put("png", record("png").put("width", device.displayWidth).put("height", device.displayHeight))
            .put("xml", record("xml"))
    }
    private fun pageGeometry(): JSONObject = onMain {
        val view = requireNotNull(activity.controller.visibleBrowserView())
        fun surface(parent: View): SurfaceView? {
            if (parent is SurfaceView) return parent
            if (parent is ViewGroup) for (index in 0 until parent.childCount) surface(parent.getChildAt(index))?.let { return it }
            return null
        }
        val actual = requireNotNull(surface(view))
        val at = IntArray(2); actual.getLocationInWindow(at)
        val frame = Rect(at[0], at[1], at[0] + actual.width, at[1] + actual.height)
        val root = activity.window.decorView
        val rootAt = IntArray(2); root.getLocationInWindow(rootAt)
        val rootFrame = Rect(rootAt[0], rootAt[1], rootAt[0] + root.width, rootAt[1] + root.height)
        val padding = view.browserInsets
        JSONObject().put("surfaceBounds", bounds(frame))
            .put("rootBounds", bounds(rootFrame))
            .put("documentBounds", bounds(Rect(frame.left, frame.top + padding.top, frame.right, frame.bottom - padding.bottom)))
            .put("surfaceValid", actual.holder.surface.isValid).put("sessionBound", view.session === activity.controller.activeSession)
            .put("footerGapPx", (32 * context.resources.displayMetrics.density).roundToInt())
    }.also {
        it.put("playerBounds", bounds(action("home_media_player").visibleBounds))
            .put("addressBounds", bounds(action("home_address_bar").visibleBounds))
    }
    @Suppress("DEPRECATION")
    private fun sendNotificationIntent(pending: PendingIntent) {
        val delivered = AtomicBoolean(false)
        // The test invokes the genuine owned notification action, not a SystemUI
        // tap. API34+ requires the sender to opt in to an activity launch.
        val options = ActivityOptions.makeBasic()
        if (Build.VERSION.SDK_INT >= 34) options.setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
        pending.send(context, 0, null, { _, _, _, _, _ -> delivered.set(true) }, Handler(Looper.getMainLooper()), null, options.toBundle())
        eventually("The actual notification PendingIntent must be delivered", 5_000) { delivered.get() }
    }
    private fun recordFailure(message: String) {
        // Preserve the actual last observations before @After closes the player.
        // The fixture reports only its own audio state, never a browsed URL/title.
        if (!::fixture.isInitialized) return
        val captures = JSONObject()
        // The host's final screenshot is taken after @After; preserve this live
        // hierarchy first. Each operation is best-effort and cannot replace the
        // original assertion, retry the scenario, or manufacture passing proof.
        runCatching {
            val file = File(evidence, "home62-media-playback-failed.png")
            captures.put("pngWritten", device.takeScreenshot(file)).put("pngBytes", file.length())
        }.onFailure { captures.put("pngError", it.javaClass.simpleName + ": " + it.message.orEmpty().take(300)) }
        runCatching {
            val file = File(evidence, "home62-media-playback-failed.xml")
            clearAccessibilityCache()
            device.dumpWindowHierarchy(file)
            captures.put("xmlWritten", file.isFile).put("xmlBytes", file.length())
        }.onFailure { captures.put("xmlError", it.javaClass.simpleName + ": " + it.message.orEmpty().take(300)) }
        fun nodeState(node: UiObject2, depth: Int = 0): JSONObject = JSONObject()
            .put("resourceId", node.resourceName.orEmpty().take(200))
            .put("className", node.className.orEmpty().take(200))
            .put("enabled", node.isEnabled).put("clickable", node.isClickable)
            .put("focusable", node.isFocusable).put("bounds", bounds(node.visibleBounds))
            .put("text", node.text.orEmpty().take(512))
            .put("contentDescription", node.contentDescription.orEmpty().take(512))
            .also { value ->
                if (depth < 2) value.put("children", JSONArray(node.children.take(4).map { nodeState(it, depth + 1) }))
            }
        val controls = JSONArray()
        for (tag in listOf("home_media_source", "home_media_toggle", "home_media_stop", "home_media_seek")) {
            val observed = JSONObject().put("tag", tag)
            runCatching {
                val node = device.findObject(tagged(tag))
                observed.put("found", node != null)
                if (node != null) observed.put("node", nodeState(node))
            }.onFailure { observed.put("error", it.javaClass.simpleName + ": " + it.message.orEmpty().take(300)) }
            controls.put(observed)
        }
        val seekControl = JSONObject()
        runCatching {
            val node = accessibilityNode("home_media_seek")
            try {
                seekControl.put("refreshSucceeded", node.refresh())
                    .put("observation", seekRangeObservation(node))
            } finally { @Suppress("DEPRECATION") node.recycle() }
        }.onFailure { seekControl.put("error", it.javaClass.simpleName + ": " + it.message.orEmpty().take(300)) }
        runCatching {
            val notification = mediaNotification()
            val document = JSONObject()
            if (::activity.isInitialized) main {
                val media = activity.controller.media
                val state = media.snapshot()
                document.put("overviewVisible", activity.controller.overviewVisible)
                    .put("visibleBrowserView", activity.controller.visibleBrowserView() != null)
                    .put("activeSessionOpen", activity.controller.activeSession?.isOpen == true)
                    .put("activityForeground", media.foreground)
                    .put("controllerPlaying", state?.playing)
                    .put("controllerInterruptedOrResuming", state?.interrupted)
                    .put("controllerHandoff", state?.handoff)
                    .put("controllerFeatures", state?.features)
                    .put("controllerDurationMs", state?.duration)
                    .put("controllerPositionMs", state?.position)
                    .put("controllerPlaybackRate", state?.rate)
                    .put("controllerPositionUpdatedAtMs", state?.positionTime)
                    .put("activityLifecycleState", activity.lifecycle.currentState.name)
                    .put("cpuWakeLockHeld", MediaPlaybackService.holdsPlaybackWakeLock(media))
                media.nowPlaying?.let { current ->
                    document.put("playerCapabilities", JSONObject()
                        .put("playing", current.playing).put("interrupted", current.interrupted)
                        .put("transitioning", current.transitioning).put("canPlay", current.canPlay)
                        .put("canPause", current.canPause).put("canSeek", current.canSeek)
                        .put("canPrevious", current.canPrevious).put("canNext", current.canNext))
                }
            }
            if (::activity.isInitialized) document.put("positionState", playbackPositionObservation())
            File(evidence, "home62-media-playback-failed.json").writeText(JSONObject()
                .put("schema", "mouse-home62-media-playback-failure/v1").put("passed", false)
                .put("assertion", message).put("receivedAtMs", SystemClock.elapsedRealtime())
                .put("captures", captures).put("playerControls", controls)
                .put("seekControl", seekControl)
                .put("recentSeekPositionObservations", JSONArray(recentSeekPositionObservations.toList()))
                .put("lastPlayerActionObservation", lastPlayerActionObservation)
                .put("lastPlayerCaptureObservation", lastPlayerCaptureObservation)
                .put("screenOn", device.isScreenOn).put("presentation", document)
                .put("batteryPowered", batteryPowered()).put("deviceIdleMode", powerManager.isDeviceIdleMode)
                .put("androidPlaybackState", runCatching { nativeController().playbackState?.state ?: -1 }.getOrDefault(-1))
                .put("mediaNotification", notification != null)
                .put("foregroundService", notification?.notification?.flags?.let { it and Notification.FLAG_FOREGROUND_SERVICE != 0 } == true)
                .put("fixture", fixture.diagnostics()).toString(2))
        }
    }

    @Test fun actualGeckoAudioSurvivesBackgroundTransitions() {
        recentSeekPositionObservations.clear()
        File(evidence, "home62-media-playback.json").delete()
        File(evidence, "home62-media-playback-failed.json").delete()
        File(evidence, "home62-media-playback-failed.png").delete()
        File(evidence, "home62-media-playback-failed.xml").delete()
        File(evidence, "home62-media-long-locked.json").delete()
        fixture = AudioFixture()
        try { verifyActualGeckoAudio() }
        catch (failure: Throwable) {
            recordFailure(failure.message ?: failure.javaClass.simpleName)
            throw failure
        }
    }

    private fun verifyActualGeckoAudio() {
        activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Mouse must finish normal startup", 40_000) { activity.accountReady && activity.controller.ready }
        main {
            originalWindow = activity.home.activeWindowId
            activity.controller.open(fixture.origin + "/player?tag=normal", newWindow = true, isPrivate = false)
            added.add(activity.home.activeWindowId)
        }
        eventually("Real fixture button must be reachable") { device.hasObject(By.text("Play media fixture")) }
        device.findObject(By.text("Play media fixture")).click()
        eventually("Gecko must start real audible HTML audio", 30_000) { fixture.probes["normal"]?.let { !it.paused && it.timeSeconds > 1.0 } == true }
        eventually("Actual foreground media notification must appear") { mediaNotification()?.isOngoing == true }
        val hiddenPauseBaseline = probe().hiddenPauseEvents
        assertFalse(probe().hidden); assertEquals("visible", probe().visibilityState)
        val windowId = added.first()
        lateinit var session: GeckoSession
        main { session = requireNotNull(activity.controller.sessions[windowId]) }
        eventually("The real player identity must reach app and Android media controls", 10_000) {
            val playing = onMain { activity.controller.media.nowPlaying }
            val native = nativeController().metadata
            playing?.let {
                it.windowId == windowId && it.title == "Mouse audio fixture" &&
                    it.sourceTitle == "Mouse media fixture" && it.sourceHost == "127.0.0.1" && it.playing &&
                    native != null && native.getString(MediaMetadata.METADATA_KEY_MEDIA_ID) == it.sourceId &&
                    native.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) == "Mouse audio fixture" &&
                    native.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)?.let { label ->
                        label.contains("127.0.0.1") && label.contains("Mouse media fixture")
                    } == true
            } == true
        }
        val source = onMain { requireNotNull(activity.controller.media.nowPlaying) }
        val sourceId = source.sourceId
        val fixtureLoadId = probe().loadId
        assertEquals(1, fixture.loads())
        val sourceIdentity = JSONObject().put("sourceId", sourceId).put("windowId", windowId)
            .put("roomId", onMain { activity.home.activeRoomId })
            .put("privateMode", source.privateMode).put("title", source.title)
            .put("sourceTitle", source.sourceTitle).put("sourceHost", source.sourceHost)
        val nativeMetadata = requireNotNull(nativeController().metadata)
        val nativeIdentity = JSONObject()
            .put("mediaId", nativeMetadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID))
            .put("title", nativeMetadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE))
            .put("subtitle", nativeMetadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE))
            .put("description", nativeMetadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_DESCRIPTION))
            .put("notificationTitle", mediaNotification()?.notification?.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString())
            .put("notificationText", mediaNotification()?.notification?.extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString())
        assertEquals(sourceId, nativeIdentity.getString("mediaId"))
        assertEquals("Mouse audio fixture", nativeIdentity.getString("title"))
        assertTrue(nativeIdentity.getString("subtitle").contains("127.0.0.1") && nativeIdentity.getString("subtitle").contains("Mouse media fixture"))
        fun presentation(): JSONObject = onMain {
            JSONObject().put("windowId", activity.home.activeWindowId).put("roomId", activity.home.activeRoomId)
                .put("overviewVisible", activity.controller.overviewVisible)
                .put("windowCount", activity.home.windows.size).put("sessionCount", activity.controller.sessions.size)
                .put("playingSourceId", activity.controller.media.nowPlaying?.sourceId.orEmpty())
        }
        fun playerView(name: String, playing: Boolean): JSONObject {
            eventually("The actual glass media player must be visible and actionable", 10_000) {
                device.hasObject(tagged("home_media_player")) && device.hasObject(tagged("home_media_source")) &&
                    device.hasObject(tagged("home_media_toggle")) && device.hasObject(tagged("home_media_seek")) &&
                    onMain { activity.controller.media.nowPlaying?.let { it.playing == playing && it.canSeek && it.durationMs == 600_000L } == true }
            }
            clearAccessibilityCache()
            val player = action("home_media_player")
            val sourceAction = action("home_media_source")
            val toggle = action("home_media_toggle")
            val stop = action("home_media_stop")
            val seek = action("home_media_seek")
            val label = actualText(sourceAction)
            assertTrue("The real source action must identify this actual stream", label.contains("Mouse audio fixture") &&
                label.contains("127.0.0.1") && label.contains("Mouse media fixture"))
            val actionObservations = listOf("home_media_source" to sourceAction, "home_media_toggle" to toggle, "home_media_stop" to stop).map { (tag, control) ->
                JSONObject().put("tag", tag).put("enabled", control.isEnabled).put("clickable", control.isClickable)
            }
            lastPlayerActionObservation = JSONObject().put("observedAtMs", SystemClock.elapsedRealtime())
                .put("controls", JSONArray(actionObservations)).put("capabilities", onMain {
                    val media = activity.controller.media
                    val current = media.nowPlaying
                    JSONObject().put("features", media.snapshot()?.features).put("playing", current?.playing)
                        .put("canPlay", current?.canPlay).put("canPause", current?.canPause)
                        .put("canSeek", current?.canSeek).put("durationMs", current?.durationMs)
                        .put("interrupted", current?.interrupted).put("transitioning", current?.transitioning)
                })
            for (observation in actionObservations) {
                val tag = observation.getString("tag")
                val enabled = observation.getBoolean("enabled")
                val clickable = observation.getBoolean("clickable")
                assertTrue("$tag must be enabled and clickable: enabled=$enabled, clickable=$clickable", enabled && clickable)
            }
            val toggleLabel = actualText(toggle)
            assertTrue(if (playing) toggleLabel.contains("Pause") || toggleLabel.contains("Пауза")
                else toggleLabel.contains("Play") || toggleLabel.contains("Воспроизвести"))
            val identity = onMain { requireNotNull(activity.controller.media.nowPlaying) }
            assertEquals(sourceId, identity.sourceId); assertEquals(windowId, identity.windowId)
            assertTrue(identity.canSeek); assertEquals(600_000L, identity.durationMs)
            assertTrue(seek.isEnabled); assertEquals("android.widget.SeekBar", seek.className)
            val result = JSONObject().put("name", name).put("sourceId", identity.sourceId).put("playingWindowId", identity.windowId)
                .put("playing", identity.playing).put("presentation", presentation()).put("sourceText", label)
                .put("canSeek", identity.canSeek).put("durationMs", identity.durationMs).put("seekBounds", bounds(seek.visibleBounds))
                .put("toggleText", toggleLabel).put("playerBounds", bounds(player.visibleBounds))
                .put("sourceBounds", bounds(sourceAction.visibleBounds)).put("toggleBounds", bounds(toggle.visibleBounds))
                .put("addressBounds", bounds(action("home_address_bar").visibleBounds))
                .put("capture", captureFiles("home62-media-player-$name"))
            verifyPlayerCaptureXml("home62-media-player-$name", playing)
            return result
        }
        fun sourceReturn(name: String, deliver: () -> Unit): JSONObject {
            val before = probe()
            val beforeState = presentation()
            val beforeLoads = fixture.loads()
            deliver()
            eventually("The source action must reveal its exact existing Gecko page without Home", 10_000) {
                onMain { activity.home.activeWindowId == windowId && !activity.controller.overviewVisible &&
                    activity.controller.activeSession === session && activity.controller.sessions[windowId] === session &&
                    session.isOpen && activity.controller.visibleBrowserView()?.session === session } &&
                    device.hasObject(By.pkg(context.packageName).text("Queue next track")) && !device.hasObject(tagged("home_media_player"))
            }
            eventually("Opening the source must preserve the real playing document and clock", 8_000) {
                probe().let { it.loadId == fixtureLoadId && !it.paused && it.sequence > before.sequence &&
                    it.timeSeconds - before.timeSeconds >= 1.2 && it.receivedAtMs - before.receivedAtMs >= 1200 }
            }
            val after = probe()
            assertEquals(1, fixture.loads()); assertEquals(beforeLoads, fixture.loads())
            return JSONObject().put("name", name).put("sourceId", sourceId).put("targetWindowId", windowId)
                .put("before", before.json()).put("after", after.json()).put("presentationBefore", beforeState)
                .put("presentationAfter", presentation()).put("pageLoadsBefore", beforeLoads).put("pageLoadsAfter", fixture.loads())
                .put("sameSession", onMain { activity.controller.activeSession === session && session.isOpen })
                .put("sourcePageVisible", device.hasObject(By.pkg(context.packageName).text("Queue next track")))
                .put("playerHiddenOnOwnPage", !device.hasObject(tagged("home_media_player")))
        }
        fun readingFooter(): JSONObject {
            eventually("The retained player must be visible above the reading page search", 8_000) {
                device.hasObject(tagged("home_media_player")) && device.hasObject(tagged("home_address_bar"))
            }
            var swipes = 0
            fun observation(): JSONObject? {
                val dom = fixture.reading ?: return null
                val native = pageGeometry()
                val surface = rect(native.getJSONArray("surfaceBounds"))
                val root = rect(native.getJSONArray("rootBounds"))
                val document = rect(native.getJSONArray("documentBounds"))
                val player = rect(native.getJSONArray("playerBounds"))
                val address = rect(native.getJSONArray("addressBounds"))
                val css = dom.getJSONArray("footer"); val scale = dom.getDouble("devicePixelRatio")
                val footer = Rect((surface.left + css.getDouble(0) * scale).roundToInt(),
                    (surface.top + css.getDouble(1) * scale).roundToInt(),
                    (surface.left + css.getDouble(2) * scale).roundToInt(),
                    (surface.top + css.getDouble(3) * scale).roundToInt())
                val control = device.findObject(By.pkg(context.packageName).text("Media reading footer")) ?: return null
                val actual = control.visibleBounds
                if (surface != root || root != Rect(0, 0, device.displayWidth, device.displayHeight) ||
                    !control.isEnabled || !control.isClickable || actual.isEmpty || !document.contains(actual) || !document.contains(footer) ||
                    !footer.contains(actual.centerX(), actual.centerY()) || player.bottom > address.top ||
                    document.bottom > player.top - native.getInt("footerGapPx") + 2 ||
                    !native.getBoolean("surfaceValid") || !native.getBoolean("sessionBound")) return null
                return JSONObject().put("native", native).put("domBefore", JSONObject(dom.toString()))
                    .put("domBounds", bounds(footer)).put("nativeBounds", bounds(actual))
            }
            var observed = observation()
            while (observed == null && swipes < 6) {
                val frame = rect(pageGeometry().getJSONArray("documentBounds"))
                assertTrue(frame.height() > 120)
                val sequence = fixture.reading?.optLong("sequence") ?: 0
                assertTrue(device.swipe(frame.centerX(), frame.bottom - frame.height() / 8,
                    frame.centerX(), frame.top + frame.height() / 8, 24))
                swipes++
                eventually("The real reading page must report its native scroll", 2_000) {
                    (fixture.reading?.optLong("sequence") ?: 0) > sequence
                }
                device.waitForIdle(250)
                observed = observation()
            }
            assertTrue("The actual footer must scroll entirely above the player and search", observed != null && swipes > 0)
            var stableFrom = requireNotNull(fixture.reading)
            eventually("The real footer must settle before measuring and tapping it", 2_000) {
                val current = requireNotNull(fixture.reading)
                if (current.getJSONArray("footer").toString() != stableFrom.getJSONArray("footer").toString()) {
                    stableFrom = current; false
                } else if (current.getLong("receivedAtMs") - stableFrom.getLong("receivedAtMs") >= 250) {
                    observed = observation(); observed != null
                } else false
            }
            val result = requireNotNull(observed)
            val before = result.getJSONObject("domBefore")
            device.findObject(By.pkg(context.packageName).text("Media reading footer")).click()
            eventually("A native tap must reach the real reading-page footer", 3_000) {
                fixture.reading?.optInt("clicks") == before.getInt("clicks") + 1
            }
            return result.put("swipes", swipes).put("domAfter", JSONObject(requireNotNull(fixture.reading).toString()))
        }
        val playerSurfaces = JSONArray()
        val sourceReturns = JSONArray()
        var readingWindowId = ""
        val checkpoints = JSONArray()
        fun progressed(name: String, action: () -> Unit) {
            val before = probe()
            action()
            eventually("Actual audio time must advance through $name", 15_000) {
                probe().let { !it.paused && it.sequence > before.sequence && it.timeSeconds - before.timeSeconds >= 1.5 && it.receivedAtMs - before.receivedAtMs >= 1500 }
            }
            val after = probe()
            assertFalse("Playing page must stay active through $name", after.hidden)
            assertEquals("visible", after.visibilityState)
            assertEquals("The real pause-on-hidden policy must not fire during $name", hiddenPauseBaseline, after.hiddenPauseEvents)
            var same = false
            main { same = activity.controller.sessions[windowId] === session && session.isOpen }
            assertTrue("Same live Gecko session through $name", same)
            val notification = requireNotNull(mediaNotification())
            assertTrue("Foreground media notification through $name", notification.isOngoing)
            checkpoints.put(JSONObject().put("name", name).put("before", before.json()).put("after", after.json())
                .put("sameSession", same).put("foregroundService", notification.notification.flags and Notification.FLAG_FOREGROUND_SERVICE != 0))
        }
        progressed("window") {
            main {
                activity.controller.open(fixture.origin + "/reading", newWindow = true, isPrivate = false)
                readingWindowId = activity.home.activeWindowId; added.add(readingWindowId)
            }
            eventually("A different real reading page must be visible", 10_000) { device.hasObject(By.text("Other media reading window")) && fixture.reading != null }
        }
        val footer = readingFooter()
        playerSurfaces.put(playerView("other", true).put("footer", footer))
        // Invoke the actual native Slider accessibility action once. The page's
        // independent HTMLAudioElement clock, not a controller callback, proves
        // that the supported seek reached this same retained source.
        val seekNode = accessibilityNode("home_media_seek")
        val seekNodeRefreshed = seekNode.refresh()
        recentSeekPositionObservations.addLast(JSONObject().put("phase", "before-seek-action")
            .put("refreshSucceeded", seekNodeRefreshed).put("control", seekRangeObservation(seekNode))
            .put("positionState", playbackPositionObservation()))
        assertTrue("The native seek control must refresh before its single action", seekNodeRefreshed)
        assertEquals(context.packageName, seekNode.packageName?.toString())
        assertEquals("home_media_seek", seekNode.viewIdResourceName)
        val seekAction = AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.id
        val seekRange = requireNotNull(seekNode.rangeInfo)
        val seekActions = seekNode.actionList.map { it.id }.distinct().sorted()
        val seekRangeBefore = JSONObject().put("type", seekRange.type).put("min", seekRange.min)
            .put("max", seekRange.max).put("current", seekRange.current)
        assertTrue(seekNode.isVisibleToUser && seekNode.isEnabled)
        assertEquals("android.widget.SeekBar", seekNode.className.toString())
        assertEquals(AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_FLOAT, seekRange.type)
        assertEquals(0f, seekRange.min, 0f); assertEquals(600_000f, seekRange.max, 0f)
        assertTrue(seekActions.contains(seekAction))
        val seekBefore = probe()
        val requestedPosition = if (abs(seekBefore.timeSeconds - 90.0) <= 10.0) 30_000L else 90_000L
        val seekObservedBefore = SystemClock.elapsedRealtime()
        assertTrue(seekObservedBefore - seekBefore.receivedAtMs in 0..5_000)
        val seekAccepted = try {
            seekNode.performAction(seekAction, Bundle().apply {
                putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE, requestedPosition.toFloat())
            })
        } finally { @Suppress("DEPRECATION") seekNode.recycle() }
        assertTrue("The real Slider must accept its supported native set-progress action", seekAccepted)
        eventually("The actual retained audio must reach the native Slider's requested position", 10_000) {
            val current = probe()
            val elapsed = (current.receivedAtMs - seekObservedBefore) / 1000.0
            val normalProgress = (current.receivedAtMs - seekBefore.receivedAtMs) / 1000.0
            current.sequence > seekBefore.sequence && current.receivedAtMs >= seekObservedBefore &&
                !current.paused && !current.hidden && current.visibilityState == "visible" &&
                current.loadId == fixtureLoadId && current.track == 0 && current.endedEvents == 0 &&
                current.hiddenPauseEvents == hiddenPauseBaseline &&
                current.timeSeconds >= requestedPosition / 1000.0 - .5 &&
                current.timeSeconds <= requestedPosition / 1000.0 + elapsed + 1 &&
                abs((current.timeSeconds - seekBefore.timeSeconds) - normalProgress) >= 8
        }
        val seekAfter = probe()
        val seekObservedAfter = SystemClock.elapsedRealtime()
        assertTrue(seekObservedAfter - seekObservedBefore in 1..15_000)
        @Suppress("DEPRECATION")
        fun displayedSeekPosition(): JSONObject {
            // Keep each actual read before any assertion can abort the scenario.
            // The bounded journal remains available to the failure checkpoint.
            val observation = JSONObject().put("readStartedAtMs", SystemClock.elapsedRealtime())
            recentSeekPositionObservations.addLast(observation)
            while (recentSeekPositionObservations.size > 32) recentSeekPositionObservations.removeFirst()
            val control = accessibilityNode("home_media_seek")
            val position = try {
                // AccessibilityNodeInfo is a snapshot. Refresh the same native
                // node, and refuse an obsolete node instead of accepting it.
                val refreshed = control.refresh()
                observation.put("refreshSucceeded", refreshed)
                    .put("control", seekRangeObservation(control))
                assertTrue("The live native seek control must refresh successfully", refreshed)
                assertEquals(context.packageName, control.packageName?.toString())
                assertEquals("home_media_seek", control.viewIdResourceName)
                val range = requireNotNull(control.rangeInfo)
                assertTrue(control.isVisibleToUser && control.isEnabled)
                assertEquals("android.widget.SeekBar", control.className.toString())
                assertEquals(AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_FLOAT, range.type)
                assertEquals(0f, range.min, 0f); assertEquals(600_000f, range.max, 0f)
                assertTrue(range.current.isFinite() && range.current in 0f..600_000f)
                range.current.toDouble()
            } finally { control.recycle() }
            val audio = probe()
            val observedAt = SystemClock.elapsedRealtime()
            observation.put("observedAtMs", observedAt).put("currentMs", position)
                .put("sourceId", sourceId).put("probe", audio.json())
                .put("positionState", playbackPositionObservation())
            assertTrue(observedAt - audio.receivedAtMs in 0..5_000)
            assertTrue(!audio.paused && !audio.hidden && audio.visibilityState == "visible" &&
                audio.loadId == fixtureLoadId && audio.track == 0 && audio.endedEvents == 0 &&
                audio.hiddenPauseEvents == hiddenPauseBaseline)
            val sameSource = onMain {
                activity.home.activeWindowId == readingWindowId && !activity.controller.overviewVisible &&
                    activity.controller.sessions[windowId] === session && session.isOpen &&
                    activity.controller.media.nowPlaying?.let { it.sourceId == sourceId && it.playing && it.canSeek } == true
            }
            observation.put("sameSession", sameSource)
            assertTrue("The displayed seek position must still belong to the same playing source", sameSource)
            return JSONObject().put("observedAtMs", observedAt).put("currentMs", position)
                .put("sourceId", sourceId).put("sameSession", sameSource).put("probe", audio.json())
        }
        fun followsActualAudio(observation: JSONObject): Boolean =
            abs(observation.getDouble("currentMs") - observation.getJSONObject("probe").getDouble("timeSeconds") * 1000) <= 1500
        var positionBefore = displayedSeekPosition()
        eventually("The visible seek thumb must reach the actual playing audio position", 3_000) {
            positionBefore = displayedSeekPosition()
            followsActualAudio(positionBefore)
        }
        var positionAfter = positionBefore
        // Read the real native range twice without another playback command.
        // Allow one visible 1Hz redraw of lag, but refuse a frozen seek thumb.
        eventually("The visible seek thumb must advance with the same actual audio clock", 5_000) {
            val observed = displayedSeekPosition()
            val elapsed = observed.getLong("observedAtMs") - positionBefore.getLong("observedAtMs")
            val firstAudio = positionBefore.getJSONObject("probe")
            val nextAudio = observed.getJSONObject("probe")
            val positionAdvance = observed.getDouble("currentMs") - positionBefore.getDouble("currentMs")
            val audioAdvance = (nextAudio.getDouble("timeSeconds") - firstAudio.getDouble("timeSeconds")) * 1000
            (elapsed in 1200..5000 && nextAudio.getLong("sequence") > firstAudio.getLong("sequence") &&
                nextAudio.getLong("receivedAtMs") - firstAudio.getLong("receivedAtMs") >= 1000 &&
                positionAdvance >= 900 && audioAdvance >= 1000 && followsActualAudio(observed) &&
                abs(positionAdvance - audioAdvance) <= 1200).also { if (it) positionAfter = observed }
        }
        val seekSameSession = onMain {
            activity.controller.sessions[windowId] === session && session.isOpen &&
                activity.controller.media.nowPlaying?.sourceId == sourceId
        }
        assertTrue("Seeking must retain the exact owned source and Gecko session", seekSameSession)
        val uiSeek = JSONObject().put("method", "native-accessibility-set-progress/v1").put("control", "home_media_seek")
            .put("actionId", seekAction).put("actionCount", 1).put("actionAccepted", seekAccepted)
            .put("sourceId", sourceId).put("windowId", windowId).put("sameSession", seekSameSession)
            .put("requestedPositionMs", requestedPosition).put("durationMs", 600_000L)
            .put("before", seekBefore.json()).put("after", seekAfter.json())
            .put("observedBeforeMs", seekObservedBefore).put("observedAfterMs", seekObservedAfter)
            .put("rangeBefore", seekRangeBefore).put("actionIdsBefore", JSONArray(seekActions))
            .put("positionObservations", JSONArray().put(positionBefore).put(positionAfter))
        sourceReturns.put(sourceReturn("other") { action("home_media_source").click() })
        progressed("room") {
            main {
                val existingWindows = activity.home.windows.map { it.id }.toSet()
                var room = activity.home.rooms.firstOrNull { it.id != activity.home.activeRoomId }?.id
                if (room == null) {
                    activity.home.addRoom("Media fixture room")
                    room = activity.home.activeRoomId; addedRooms.add(room)
                }
                activity.controller.selectRoom(room)
                added.addAll(activity.home.windows.map { it.id }.filterNot(existingWindows::contains))
            }
        }
        progressed("overview") {
            main { activity.controller.select(windowId); activity.controller.showOverview() }
        }
        capture("home62-media-overview")
        playerSurfaces.put(playerView("home", true))
        sourceReturns.put(sourceReturn("home") { action("home_media_source").click() })
        progressed("background") {
            main { activity.controller.select(readingWindowId) }
            assertTrue(device.pressHome())
        }
        // Exercise the real Android battery-powered lifecycle on the emulator.
        // Do not whitelist the app or disable idle modes to make this pass.
        batteryUnpluggedForTest = true
        device.executeShellCommand("dumpsys battery unplug")
        eventually("The emulator must report an unplugged battery") { batteryPowered() }
        progressed("locked") { device.sleep(); assertFalse(device.isScreenOn) }
        val controls = nativeController()
        val lockedSamples = JSONArray()
        val longLocked = JSONObject().put("minimumDurationMs", 360_000).put("passed", false)
            .put("samples", lockedSamples).put("emulatedBatteryUnplugged", true)
            .put("forcedDoze", false).put("remoteStreamingVerified", false)
        fun lockedSample(): JSONObject {
            var sameSession = false
            var cpuWakeLockHeld = false
            main {
                sameSession = activity.controller.sessions[windowId] === session && session.isOpen
                cpuWakeLockHeld = MediaPlaybackService.holdsPlaybackWakeLock(activity.controller.media)
            }
            val notification = requireNotNull(mediaNotification())
            val actual = probe()
            val observedAt = SystemClock.elapsedRealtime()
            val row = JSONObject().put("observedAtMs", observedAt).put("probe", actual.json())
                .put("sameSession", sameSession).put("screenOff", !device.isScreenOn)
                .put("foregroundService", notification.isOngoing &&
                    notification.notification.flags and Notification.FLAG_FOREGROUND_SERVICE != 0)
                .put("androidPlaybackState", controls.playbackState?.state ?: -1)
                .put("cpuWakeLockHeld", cpuWakeLockHeld).put("batteryPowered", batteryPowered())
                .put("interactive", powerManager.isInteractive).put("deviceIdleMode", powerManager.isDeviceIdleMode)
                .put("batteryOptimizationExempt", powerManager.isIgnoringBatteryOptimizations(context.packageName))
            lockedSamples.put(row)
            longLocked.put("observationMs", observedAt - lockedSamples.getJSONObject(0).getLong("observedAtMs"))
            File(evidence, "home62-media-long-locked.json").writeText(longLocked.toString(2))
            assertTrue("The locked player must stay in its live session", sameSession)
            assertTrue("A real media foreground service and CPU lock must protect long playback",
                row.getBoolean("foregroundService") && cpuWakeLockHeld)
            assertTrue("The full observation must stay battery-powered with the display off",
                row.getBoolean("batteryPowered") && row.getBoolean("screenOff") && !row.getBoolean("interactive"))
            assertEquals(PlaybackState.STATE_PLAYING, row.getInt("androidPlaybackState"))
            assertTrue("Long playback requires a fresh observed audio clock", observedAt - actual.receivedAtMs in 0L..5_000L)
            assertFalse(actual.paused); assertFalse(actual.hidden); assertEquals("visible", actual.visibilityState)
            assertEquals(hiddenPauseBaseline, actual.hiddenPauseEvents)
            assertEquals(0, actual.track); assertEquals(0, actual.endedEvents)
            assertTrue(actual.durationSeconds >= 600)
            return row
        }
        lockedSample()
        val lockedStart = lockedSamples.getJSONObject(0).getLong("observedAtMs")
        while (lockedSamples.getJSONObject(lockedSamples.length() - 1).getLong("observedAtMs") - lockedStart < 360_000) {
            val previous = lockedSamples.getJSONObject(lockedSamples.length() - 1)
            val before = previous.getJSONObject("probe")
            val nextAt = previous.getLong("observedAtMs") + 30_000
            eventually("A fresh locked audio sample must arrive after each thirty-second interval", 35_000) {
                SystemClock.elapsedRealtime() >= nextAt && probe().let {
                    it.sequence > before.getLong("sequence") && it.receivedAtMs >= nextAt - 1000
                }
            }
            val next = lockedSample()
            val after = next.getJSONObject("probe")
            val elapsed = next.getLong("observedAtMs") - previous.getLong("observedAtMs")
            val advanced = after.getDouble("timeSeconds") - before.getDouble("timeSeconds")
            assertTrue("Every long-playback interval must be measured without gaps", elapsed in 1L..35_000L)
            assertTrue("The same audio clock must advance continuously without seeking or restarting",
                advanced >= elapsed / 1000.0 * .9 && advanced <= elapsed / 1000.0 * 1.1 + 2)
        }
        longLocked.put("passed", true)
        File(evidence, "home62-media-long-locked.json").writeText(longLocked.toString(2))
        val focusBefore = probe()
        val requestedFocus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setOnAudioFocusChangeListener({}, Handler(Looper.getMainLooper())).build()
        competingFocus = requestedFocus
        val focusRequestResult = audioManager.requestAudioFocus(requestedFocus)
        assertEquals("A genuine competing Android focus request must be granted", AudioManager.AUDIOFOCUS_REQUEST_GRANTED, focusRequestResult)
        eventually("Transient Android focus loss must pause actual Gecko audio") {
            probe().let { it.paused && it.sequence > focusBefore.sequence && !it.hidden && it.visibilityState == "visible" } &&
                controls.playbackState?.state == PlaybackState.STATE_PAUSED
        }
        val focusPauseBefore = probe()
        val focusPausedState = controls.playbackState?.state ?: -1
        eventually("A fresh interrupted sample must cover two seconds without playing", 12_000) {
            probe().let { it.paused && it.sequence > focusPauseBefore.sequence && it.receivedAtMs - focusPauseBefore.receivedAtMs >= 2000 }
        }
        val focusPauseAfter = probe()
        assertTrue("Interrupted audio must stop its real media clock", kotlin.math.abs(focusPauseAfter.timeSeconds - focusPauseBefore.timeSeconds) <= 0.2)
        val focusAbandonResult = audioManager.abandonAudioFocusRequest(requestedFocus)
        competingFocus = null
        assertEquals(AudioManager.AUDIOFOCUS_REQUEST_GRANTED, focusAbandonResult)
        eventually("Android focus gain must resume only the engine's interrupted player", 20_000) {
            probe().let { !it.paused && !it.hidden && it.visibilityState == "visible" &&
                it.timeSeconds - focusPauseAfter.timeSeconds >= 1.5 && it.receivedAtMs - focusPauseAfter.receivedAtMs >= 1500 } &&
                controls.playbackState?.state == PlaybackState.STATE_PLAYING
        }
        val focusResumed = probe()
        val focusPlayingState = controls.playbackState?.state ?: -1
        listOf(focusBefore, focusPauseBefore, focusPauseAfter, focusResumed).forEach {
            assertFalse("A temporary platform interruption must not become the site's own hidden-page pause", it.hidden)
            assertEquals("visible", it.visibilityState); assertEquals(hiddenPauseBaseline, it.hiddenPauseEvents)
        }
        assertFalse(device.isScreenOn)
        val focus = JSONObject().put("requestedGain", AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .put("requestResult", focusRequestResult).put("abandonResult", focusAbandonResult)
            .put("before", focusBefore.json()).put("pauseBefore", focusPauseBefore.json()).put("pauseAfter", focusPauseAfter.json())
            .put("resumeAfter", focusResumed.json()).put("pauseObservationMs", focusPauseAfter.receivedAtMs - focusPauseBefore.receivedAtMs)
            .put("androidPausedState", focusPausedState).put("androidPlayingState", focusPlayingState).put("screenOff", true)
        controls.transportControls.pause()
        eventually("Lock-screen native pause must release visibility and reach actual audio") {
            probe().let { it.paused && it.hidden && it.visibilityState == "hidden" && it.hiddenPauseEvents > hiddenPauseBaseline } &&
                controls.playbackState?.state == PlaybackState.STATE_PAUSED
        }
        val pauseBefore = probe()
        eventually("A fresh paused audio sample must cover at least two seconds", 12_000) {
            probe().let { it.paused && it.sequence > pauseBefore.sequence && it.receivedAtMs - pauseBefore.receivedAtMs >= 2000 }
        }
        val pauseAfter = probe()
        assertTrue(pauseAfter.paused)
        assertTrue(pauseAfter.hidden); assertEquals("hidden", pauseAfter.visibilityState)
        assertTrue("Paused content must not creep or auto-restart", kotlin.math.abs(pauseAfter.timeSeconds - pauseBefore.timeSeconds) <= 0.2)
        controls.transportControls.play()
        eventually("Lock-screen native play must resume actual audio", 20_000) {
            probe().let { !it.paused && !it.hidden && it.visibilityState == "visible" &&
                it.hiddenPauseEvents == pauseAfter.hiddenPauseEvents && it.timeSeconds - pauseAfter.timeSeconds >= 1.5 } &&
                controls.playbackState?.state == PlaybackState.STATE_PLAYING
        }
        val resumed = probe()
        val transport = JSONObject().put("pauseBefore", pauseBefore.json()).put("pauseAfter", pauseAfter.json())
            .put("resumeBefore", pauseAfter.json()).put("resumeAfter", resumed.json())
            .put("pauseObservationMs", pauseAfter.receivedAtMs - pauseBefore.receivedAtMs)
            .put("androidPaused", true).put("androidPlaying", true)
        val notificationAction = requireNotNull(mediaNotification()?.notification?.contentIntent)
        val matchedSessionActivity = notificationAction == controls.sessionActivity
        val intentOwned = notificationAction.creatorPackage == context.packageName
        val nativeSourceId = controls.metadata?.getString(MediaMetadata.METADATA_KEY_MEDIA_ID)
        val screenWasOff = !device.isScreenOn && !powerManager.isInteractive
        assertTrue(matchedSessionActivity && intentOwned && screenWasOff)
        assertEquals(sourceId, nativeSourceId)
        device.wakeUp(); device.pressMenu()
        val notificationReturn = sourceReturn("notification") { sendNotificationIntent(notificationAction) }
            .put("method", "notification-content-intent-send-after-unlock/v1").put("systemUiTapVerified", false)
            .put("senderBackgroundLaunchOptIn", Build.VERSION.SDK_INT >= 34)
            .put("screenWasOff", screenWasOff).put("screenOnAfterUnlock", device.isScreenOn)
            .put("sessionActivityMatched", matchedSessionActivity).put("ownedIntent", intentOwned).put("nativeMediaId", nativeSourceId)
            .put("capture", captureFiles("home62-media-source-notification"))
        // Preserve the old locked native transport gate above. Exercise the new
        // visible in-app buttons afterwards, so they cannot alter its baseline.
        main { activity.controller.showOverview() }
        eventually("The source-bound player must remain available on Home", 8_000) { device.hasObject(tagged("home_media_toggle")) }
        val uiBefore = probe()
        action("home_media_toggle").click()
        eventually("Visible player Pause must reach the same actual Gecko audio", 10_000) {
            probe().let { it.paused && it.sequence > uiBefore.sequence && it.hidden && it.hiddenPauseEvents > uiBefore.hiddenPauseEvents } &&
                controls.playbackState?.state == PlaybackState.STATE_PAUSED
        }
        val uiPauseBefore = probe()
        val pausedPlayer = playerView("paused", false)
        eventually("Visible player pause must hold the real clock for two seconds", 5_000) {
            probe().let { it.paused && it.sequence > uiPauseBefore.sequence && it.receivedAtMs - uiPauseBefore.receivedAtMs >= 2000 }
        }
        val uiPauseAfter = probe()
        val uiAndroidPausedState = controls.playbackState?.state ?: -1
        assertEquals(PlaybackState.STATE_PAUSED, uiAndroidPausedState)
        assertTrue(kotlin.math.abs(uiPauseAfter.timeSeconds - uiPauseBefore.timeSeconds) <= .2)
        action("home_media_toggle").click()
        eventually("Visible player Play must resume its same real audio source", 10_000) {
            probe().let { !it.paused && !it.hidden && it.loadId == fixtureLoadId && it.sequence > uiPauseAfter.sequence &&
                it.timeSeconds - uiPauseAfter.timeSeconds >= 1.2 && it.receivedAtMs - uiPauseAfter.receivedAtMs >= 1200 &&
                it.hiddenPauseEvents == uiPauseAfter.hiddenPauseEvents } && controls.playbackState?.state == PlaybackState.STATE_PLAYING
        }
        val uiResumed = probe()
        val resumedPlayer = playerView("resumed", true)
        val uiTransport = JSONObject().put("before", uiBefore.json()).put("pauseBefore", uiPauseBefore.json())
            .put("pauseAfter", uiPauseAfter.json()).put("resumeAfter", uiResumed.json())
            .put("pauseObservationMs", uiPauseAfter.receivedAtMs - uiPauseBefore.receivedAtMs)
            .put("androidPausedState", uiAndroidPausedState).put("androidPlayingState", controls.playbackState?.state ?: -1)
            .put("pausedView", pausedPlayer).put("resumedView", resumedPlayer)
        sourceReturns.put(sourceReturn("after-controls") { action("home_media_source").click() })
        eventually("Actual playlist cue must be visible") { device.hasObject(By.text("Queue next track")) }
        device.findObject(By.text("Queue next track")).click()
        eventually("The fixture must seek to its real first track's end") {
            probe().let { it.track == 0 && it.timeSeconds >= it.durationSeconds - 4 && !it.paused }
        }
        val handoffBefore = probe()
        device.pressHome(); device.sleep()
        eventually("Natural end must hand off to the next real track with the display off", 20_000) {
            probe().let { it.track == 1 && it.endedEvents >= 1 && !it.paused && !it.hidden &&
                it.visibilityState == "visible" && it.timeSeconds >= 1.5 }
        }
        val handoffAfter = probe()
        var handoffSameSession = false
        main { handoffSameSession = activity.controller.sessions[windowId] === session && session.isOpen }
        val handoffForeground = requireNotNull(mediaNotification()).notification.flags and Notification.FLAG_FOREGROUND_SERVICE != 0
        assertTrue(handoffSameSession); assertTrue(handoffForeground); assertFalse(device.isScreenOn)
        val handoff = JSONObject().put("before", handoffBefore.json()).put("after", handoffAfter.json())
            .put("sameSession", handoffSameSession).put("foregroundService", handoffForeground).put("screenOff", true)
        device.wakeUp(); device.pressMenu()
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        eventually("Mouse must return after playlist handoff") { device.hasObject(By.pkg(context.packageName)) }
        main { activity.controller.close(windowId) }
        eventually("Closing the player must remove its notification") { mediaNotification() == null }
        var released = false
        main { released = !session.isOpen && activity.controller.sessions[windowId] == null }
        assertTrue(released)
        val closedBefore = presentation()
        val staleStart = SystemClock.elapsedRealtime()
        sendNotificationIntent(notificationAction)
        instrumentation.waitForIdleSync()
        eventually("A delivered stale source action must remain inert", 2_000) { SystemClock.elapsedRealtime() - staleStart >= 1000 }
        val closedAfter = presentation()
        assertEquals(closedBefore.toString(), closedAfter.toString())
        val staleReleased = onMain { !session.isOpen && activity.controller.sessions[windowId] == null && activity.controller.media.nowPlaying == null }
        assertTrue(staleReleased); assertNull(mediaNotification()); assertEquals(1, fixture.loads())
        val staleSourceIntent = JSONObject().put("delivered", true).put("sourceId", sourceId)
            .put("observationMs", SystemClock.elapsedRealtime() - staleStart).put("before", closedBefore).put("after", closedAfter)
            .put("sessionRemainsClosed", staleReleased).put("notificationAbsent", mediaNotification() == null)
            .put("pageLoads", fixture.loads())
        // Private playback has functional controls, but no content metadata leaves the private session.
        main {
            activity.controller.open(fixture.origin + "/player?tag=private", newWindow = true, isPrivate = true)
            added.add(activity.home.activeWindowId)
        }
        eventually("Private fixture must be visible") { device.hasObject(By.text("Play private fixture")) }
        device.findObject(By.text("Play private fixture")).click()
        eventually("Private Gecko audio must really play") { fixture.probes["private"]?.let { !it.paused && it.timeSeconds > 1.0 } == true && mediaNotification() != null }
        val privateMedia = nativeController()
        val metadata = requireNotNull(privateMedia.metadata)
        val notification = requireNotNull(mediaNotification()).notification
        val redacted = metadata.getString(MediaMetadata.METADATA_KEY_TITLE) == "Mouse · Инкогнито" &&
            metadata.getString(MediaMetadata.METADATA_KEY_ARTIST).isNullOrEmpty() &&
            metadata.getString(MediaMetadata.METADATA_KEY_ALBUM).isNullOrEmpty() &&
            notification.extras.getCharSequence(Notification.EXTRA_TITLE).toString() == "Mouse · Инкогнито" &&
            onMain { activity.controller.media.nowPlaying?.let {
                it.title == "Mouse · Инкогнито" && it.sourceTitle == "Mouse · Инкогнито" && it.sourceHost.isEmpty()
            } == true }
        assertTrue("Private titles/artist/album must never reach Android media history", redacted)
        main { activity.controller.closePrivate() }
        eventually("Ending private mode must stop service/notification") { mediaNotification() == null }
        capture("home62-media-finished")
        File(evidence, "home62-media-playback.json").writeText(JSONObject()
            .put("schema", "mouse-home62-media-playback/v1").put("passed", true)
            .put("actualGecko", true).put("actualHtmlAudioElement", true).put("localHttpFixture", true)
            .put("visibilityPolicy", "pause-on-hidden/v1").put("hiddenPauseBaseline", hiddenPauseBaseline)
            .put("fixtureLoadId", fixtureLoadId)
            .put("physicalPhoneVerified", false).put("checkpoints", checkpoints).put("nativeTransport", transport)
            .put("longLockedPlayback", longLocked)
            .put("audioFocus", focus)
            .put("playerUi", JSONObject().put("source", sourceIdentity).put("nativeIdentity", nativeIdentity)
                .put("surfaces", playerSurfaces).put("sourceReturns", sourceReturns).put("transport", uiTransport)
                .put("seek", uiSeek)
                .put("notificationReturn", notificationReturn).put("staleSourceIntent", staleSourceIntent))
            .put("playlistHandoff", handoff)
            .put("privateMetadataRedacted", redacted).put("privateClosedCleanup", true).put("closedSessionReleased", released).toString(2))
    }

    @After fun cleanup() {
        competingFocus?.let { runCatching { audioManager.abandonAudioFocusRequest(it) } }; competingFocus = null
        if (batteryUnpluggedForTest) runCatching { device.executeShellCommand("dumpsys battery reset") }
        batteryUnpluggedForTest = false
        runCatching { device.wakeUp(); device.pressMenu() }
        if (::activity.isInitialized) runCatching { main {
            if (activity.home.windows.any { it.id == originalWindow }) activity.controller.select(originalWindow)
            added.forEach { id -> if (activity.home.windows.any { it.id == id }) activity.controller.close(id) }
            activity.home.rooms.removeAll { it.id in addedRooms }
            activity.home.changed()
            activity.controller.showOverview()
        } }
        if (::fixture.isInitialized) fixture.close()
    }

    private fun batteryPowered(): Boolean = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        ?.getIntExtra(BatteryManager.EXTRA_PLUGGED, -1) == 0

    private data class Probe(val sequence: Long, val timeSeconds: Double, val durationSeconds: Double, val loadId: String,
                             val paused: Boolean, val receivedAtMs: Long, val track: Int, val endedEvents: Int,
                             val hidden: Boolean, val visibilityState: String, val hiddenPauseEvents: Int) {
        fun json() = JSONObject().put("sequence", sequence).put("timeSeconds", timeSeconds).put("paused", paused).put("receivedAtMs", receivedAtMs)
            .put("durationSeconds", durationSeconds)
            .put("loadId", loadId)
            .put("track", track).put("endedEvents", endedEvents)
            .put("hidden", hidden).put("visibilityState", visibilityState).put("hiddenPauseEvents", hiddenPauseEvents)
    }

    private class AudioFixture : AutoCloseable {
        private val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(4)
        val origin = "http://127.0.0.1:${socket.localPort}"
        val probes = ConcurrentHashMap<String, Probe>()
        private val pageLoads = ConcurrentHashMap<String, Int>()
        @Volatile var reading: JSONObject? = null
            private set
        fun loads(tag: String = "normal") = pageLoads[tag] ?: 0
        private val history = ArrayDeque<Pair<String, Probe>>()
        @Volatile private var closed = false
        private val audio = WavTone()
        init { Thread({ while (!closed) try { val client = socket.accept(); workers.execute { runCatching { serve(client) } } } catch (_: Exception) { if (closed) break } }, "mouse-media-fixture").apply { isDaemon = true; start() } }
        private fun serve(client: Socket) = client.use { peer ->
            peer.soTimeout = 5000
            val reader = peer.getInputStream().bufferedReader()
            val line = reader.readLine() ?: return@use
            val path = line.split(' ').getOrNull(1) ?: return@use
            val headers = mutableMapOf<String, String>()
            while (true) { val header = reader.readLine() ?: break; if (header.isEmpty()) break; headers[header.substringBefore(':').lowercase()] = header.substringAfter(':').trim() }
            val uri = URI(path)
            val query = uri.rawQuery.orEmpty().split('&').mapNotNull { part -> part.takeIf { '=' in it }?.let { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") } }.toMap()
            var bytes = ByteArray(0)
            var type: String
            var start = 0; var end = 0
            var code = "200 OK"; var extra = ""
            when (uri.path) {
                "/tone.wav" -> {
                    type = "audio/wav"; end = audio.size - 1
                    headers["range"]?.let { range ->
                        val value = range.removePrefix("bytes=").substringBefore(',')
                        start = value.substringBefore('-').toIntOrNull()?.coerceIn(0, end) ?: 0
                        end = value.substringAfter('-').toIntOrNull()?.coerceIn(start, end) ?: end
                        code = "206 Partial Content"; extra = "Content-Range: bytes $start-$end/${audio.size}\r\n"
                    }
                }
                "/probe" -> {
                    val tag = query["tag"].orEmpty()
                    val probe = Probe(query["sequence"]?.toLongOrNull() ?: -1, query["time"]?.toDoubleOrNull() ?: -1.0,
                        query["duration"]?.toDoubleOrNull() ?: -1.0, query["loadId"].orEmpty(),
                        query["paused"] != "false", SystemClock.elapsedRealtime(), query["track"]?.toIntOrNull() ?: -1, query["ended"]?.toIntOrNull() ?: -1,
                        query["hidden"] != "false", query["visibility"].orEmpty(), query["hiddenPauses"]?.toIntOrNull() ?: -1)
                    probes.compute(tag) { _, previous ->
                        if (previous == null || probe.loadId != previous.loadId || probe.sequence > previous.sequence) {
                            remember(tag, probe); probe
                        } else previous
                    }
                    bytes = "ok".toByteArray(); type = "text/plain"; end = bytes.lastIndex
                }
                "/player" -> {
                    val tag = if (query["tag"] == "private") "private" else "normal"
                    pageLoads.compute(tag) { _, count -> (count ?: 0) + 1 }
                    bytes = page(tag).toByteArray(); type = "text/html; charset=utf-8"; end = bytes.lastIndex
                }
                "/reading" -> { bytes = readingPage().toByteArray(); type = "text/html; charset=utf-8"; end = bytes.lastIndex }
                "/reading-probe" -> {
                    val report = JSONObject(query["value"] ?: "{}").put("receivedAtMs", SystemClock.elapsedRealtime())
                    if (report.optLong("sequence") > (reading?.optLong("sequence") ?: 0L)) reading = report
                    bytes = "ok".toByteArray(); type = "text/plain"; end = bytes.lastIndex
                }
                else -> { code = "404 Not Found"; bytes = "Not found".toByteArray(); type = "text/plain"; end = bytes.lastIndex }
            }
            peer.getOutputStream().use { out ->
                out.write("HTTP/1.1 $code\r\nContent-Type: $type\r\nContent-Length: ${end - start + 1}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nConnection: close\r\n$extra\r\n".toByteArray())
                if (uri.path == "/tone.wav") audio.writeTo(out, start, end) else out.write(bytes, start, end - start + 1)
            }
        }
        private fun page(tag: String): String {
            val loadId = UUID.randomUUID().toString()
            return """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Mouse media fixture</title><style>body{margin:80px 20px;font:20px sans-serif;background:#eee;color:#111}button{font-size:22px;padding:18px}audio{display:block;width:95%}</style>
            <h1>Browser audio fixture</h1><button id="play">${if (tag == "private") "Play private fixture" else "Play media fixture"}</button><button id="queue">Queue next track</button><audio id="audio" controls preload="auto" src="/tone.wav"></audio>
            <script>const a=document.getElementById('audio');let sequence=0,track=0,endedEvents=0,queueNext=false,hiddenPauseEvents=0;function report(){fetch('/probe?'+new URLSearchParams({tag:'$tag',loadId:'$loadId',sequence:++sequence,time:a.currentTime,duration:Number.isFinite(a.duration)?a.duration:-1,paused:a.paused,track,ended:endedEvents,hidden:document.hidden,visibility:document.visibilityState,hiddenPauses:hiddenPauseEvents})).catch(()=>{});}
            document.addEventListener('visibilitychange',()=>{if(document.hidden){hiddenPauseEvents++;a.pause();}report();});
            document.getElementById('play').onclick=()=>a.play();['timeupdate','playing','pause','ended'].forEach(e=>a.addEventListener(e,report));setInterval(report,1000);
            document.getElementById('queue').onclick=()=>{queueNext=true;a.currentTime=a.duration-3;report();};
            a.addEventListener('ended',()=>{endedEvents++;report();if(queueNext){queueNext=false;track++;a.src='/tone.wav?track='+track;a.play().catch(report);}});
            navigator.mediaSession.metadata=new MediaMetadata({title:'${if (tag == "private") "Private fixture title must not escape" else "Mouse audio fixture"}',artist:'Fixture artist',album:'Fixture album'});
            </script>""".trimIndent()
        }
        private fun readingPage() = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Other reading fixture</title><style>body{margin:0;background:#e7edf5;color:#18212f;font:20px sans-serif}main{padding:24px}.space{height:155vh}button{font-size:20px;padding:18px;max-width:100%}</style>
            <main><h1>Other media reading window</h1><p>This real document scrolls behind the retained player.</p><div class="space"></div><button id="footer">Media reading footer</button></main>
            <script>let sequence=0,clicks=0;const footer=document.getElementById('footer');function report(){const r=footer.getBoundingClientRect();fetch('/reading-probe?value='+encodeURIComponent(JSON.stringify({sequence:++sequence,clicks,scrollY:scrollY,devicePixelRatio:devicePixelRatio,footer:[r.left,r.top,r.right,r.bottom]}))).catch(()=>{});}
            footer.onclick=()=>{clicks++;report()};addEventListener('scroll',report);addEventListener('resize',report);setInterval(report,250);report();</script>""".trimIndent()
        /** Serve a ten-minute real WAV, retaining only one second of PCM. */
        private class WavTone {
            private val rate = 16000
            private val dataSize = rate * 600 * 2
            val size = 44 + dataSize
            private val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
                put("RIFF".toByteArray()).putInt(dataSize + 36).put("WAVEfmt ".toByteArray()).putInt(16)
                    .putShort(1.toShort()).putShort(1.toShort()).putInt(rate).putInt(rate * 2).putShort(2.toShort()).putShort(16.toShort())
                    .put("data".toByteArray()).putInt(dataSize)
            }.array()
            private val pcm = ByteBuffer.allocate(rate * 2).order(ByteOrder.LITTLE_ENDIAN).apply {
                repeat(rate) { putShort((sin(2 * Math.PI * 440 * it / rate) * 3000).toInt().toShort()) }
            }.array()
            fun writeTo(out: OutputStream, start: Int, end: Int) {
                var cursor = start
                while (cursor <= end) {
                    val source = if (cursor < header.size) header else pcm
                    val offset = if (cursor < header.size) cursor else (cursor - header.size) % pcm.size
                    val count = minOf(source.size - offset, end - cursor + 1)
                    out.write(source, offset, count)
                    cursor += count
                }
            }
        }
        @Synchronized private fun remember(tag: String, probe: Probe) {
            history.addLast(tag to probe)
            while (history.size > 240) history.removeFirst()
        }
        @Synchronized fun diagnostics(): JSONObject {
            val latest = JSONObject()
            probes.forEach { (tag, probe) -> latest.put(tag, probe.json()) }
            val samples = JSONArray()
            history.forEach { (tag, probe) -> samples.put(probe.json().put("tag", tag)) }
            return JSONObject().put("latest", latest).put("recentProbes", samples).put("historyLimit", 240)
        }
        override fun close() { closed = true; socket.close(); workers.shutdownNow() }
    }
}
