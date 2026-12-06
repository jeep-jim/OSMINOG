package black.mouse.home

import android.app.Notification
import android.app.NotificationManager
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
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import black.mouse.home.media.MediaPlaybackService
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoSession
import java.io.File
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import kotlin.math.sin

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
    private lateinit var activity: MainActivity
    private lateinit var fixture: AudioFixture
    private val added = mutableListOf<String>()
    private var originalWindow = ""
    private val addedRooms = mutableListOf<String>()
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun main(action: () -> Unit) = instrumentation.runOnMainSync { action() }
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
    private fun capture(name: String) {
        assertTrue(device.takeScreenshot(File(evidence, "$name.png")))
        device.dumpWindowHierarchy(File(evidence, "$name.xml"))
    }
    private fun recordFailure(message: String) {
        // Preserve the actual last observations before @After closes the player.
        // The fixture reports only its own audio state, never a browsed URL/title.
        if (!::fixture.isInitialized) return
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
                    .put("cpuWakeLockHeld", MediaPlaybackService.holdsPlaybackWakeLock(media))
            }
            File(evidence, "home62-media-playback-failed.json").writeText(JSONObject()
                .put("schema", "mouse-home62-media-playback-failure/v1").put("passed", false)
                .put("assertion", message).put("receivedAtMs", SystemClock.elapsedRealtime())
                .put("screenOn", device.isScreenOn).put("presentation", document)
                .put("batteryPowered", batteryPowered()).put("deviceIdleMode", powerManager.isDeviceIdleMode)
                .put("androidPlaybackState", runCatching { nativeController().playbackState?.state ?: -1 }.getOrDefault(-1))
                .put("mediaNotification", notification != null)
                .put("foregroundService", notification?.notification?.flags?.let { it and Notification.FLAG_FOREGROUND_SERVICE != 0 } == true)
                .put("fixture", fixture.diagnostics()).toString(2))
        }
    }

    @Test fun actualGeckoAudioSurvivesBackgroundTransitions() {
        File(evidence, "home62-media-playback.json").delete()
        File(evidence, "home62-media-playback-failed.json").delete()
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
            main { activity.controller.newWindow(); added.add(activity.home.activeWindowId) }
        }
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
        progressed("background") { assertTrue(device.pressHome()) }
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
        device.wakeUp(); device.pressMenu()
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        eventually("Mouse must return from locked background") { device.hasObject(By.pkg(context.packageName)) }
        main { activity.controller.select(windowId) }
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
            notification.extras.getCharSequence(Notification.EXTRA_TITLE).toString() == "Mouse · Инкогнито"
        assertTrue("Private titles/artist/album must never reach Android media history", redacted)
        main { activity.controller.closePrivate() }
        eventually("Ending private mode must stop service/notification") { mediaNotification() == null }
        capture("home62-media-finished")
        File(evidence, "home62-media-playback.json").writeText(JSONObject()
            .put("schema", "mouse-home62-media-playback/v1").put("passed", true)
            .put("actualGecko", true).put("actualHtmlAudioElement", true).put("localHttpFixture", true)
            .put("visibilityPolicy", "pause-on-hidden/v1").put("hiddenPauseBaseline", hiddenPauseBaseline)
            .put("physicalPhoneVerified", false).put("checkpoints", checkpoints).put("nativeTransport", transport)
            .put("longLockedPlayback", longLocked)
            .put("audioFocus", focus)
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

    private data class Probe(val sequence: Long, val timeSeconds: Double, val durationSeconds: Double,
                             val paused: Boolean, val receivedAtMs: Long, val track: Int, val endedEvents: Int,
                             val hidden: Boolean, val visibilityState: String, val hiddenPauseEvents: Int) {
        fun json() = JSONObject().put("sequence", sequence).put("timeSeconds", timeSeconds).put("paused", paused).put("receivedAtMs", receivedAtMs)
            .put("durationSeconds", durationSeconds)
            .put("track", track).put("endedEvents", endedEvents)
            .put("hidden", hidden).put("visibilityState", visibilityState).put("hiddenPauseEvents", hiddenPauseEvents)
    }

    private class AudioFixture : AutoCloseable {
        private val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        private val workers = Executors.newFixedThreadPool(4)
        val origin = "http://127.0.0.1:${socket.localPort}"
        val probes = ConcurrentHashMap<String, Probe>()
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
                        query["duration"]?.toDoubleOrNull() ?: -1.0,
                        query["paused"] != "false", SystemClock.elapsedRealtime(), query["track"]?.toIntOrNull() ?: -1, query["ended"]?.toIntOrNull() ?: -1,
                        query["hidden"] != "false", query["visibility"].orEmpty(), query["hiddenPauses"]?.toIntOrNull() ?: -1)
                    probes.compute(tag) { _, previous ->
                        if (previous == null || probe.sequence > previous.sequence) {
                            remember(tag, probe); probe
                        } else previous
                    }
                    bytes = "ok".toByteArray(); type = "text/plain"; end = bytes.lastIndex
                }
                else -> { bytes = page(if (query["tag"] == "private") "private" else "normal").toByteArray(); type = "text/html; charset=utf-8"; end = bytes.lastIndex }
            }
            peer.getOutputStream().use { out ->
                out.write("HTTP/1.1 $code\r\nContent-Type: $type\r\nContent-Length: ${end - start + 1}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nConnection: close\r\n$extra\r\n".toByteArray())
                if (uri.path == "/tone.wav") audio.writeTo(out, start, end) else out.write(bytes, start, end - start + 1)
            }
        }
        private fun page(tag: String) = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Mouse media fixture</title><style>body{margin:80px 20px;font:20px sans-serif;background:#eee;color:#111}button{font-size:22px;padding:18px}audio{display:block;width:95%}</style>
            <h1>Browser audio fixture</h1><button id="play">${if (tag == "private") "Play private fixture" else "Play media fixture"}</button><button id="queue">Queue next track</button><audio id="audio" controls preload="auto" src="/tone.wav"></audio>
            <script>const a=document.getElementById('audio');let sequence=0,track=0,endedEvents=0,queueNext=false,hiddenPauseEvents=0;function report(){fetch('/probe?'+new URLSearchParams({tag:'$tag',sequence:++sequence,time:a.currentTime,duration:Number.isFinite(a.duration)?a.duration:-1,paused:a.paused,track,ended:endedEvents,hidden:document.hidden,visibility:document.visibilityState,hiddenPauses:hiddenPauseEvents})).catch(()=>{});}
            document.addEventListener('visibilitychange',()=>{if(document.hidden){hiddenPauseEvents++;a.pause();}report();});
            document.getElementById('play').onclick=()=>a.play();['timeupdate','playing','pause','ended'].forEach(e=>a.addEventListener(e,report));setInterval(report,1000);
            document.getElementById('queue').onclick=()=>{queueNext=true;a.currentTime=a.duration-3;report();};
            a.addEventListener('ended',()=>{endedEvents++;report();if(queueNext){queueNext=false;track++;a.src='/tone.wav?track='+track;a.play().catch(report);}});
            navigator.mediaSession.metadata=new MediaMetadata({title:'Private fixture title must not escape',artist:'Fixture artist',album:'Fixture album'});
            </script>""".trimIndent()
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
