package black.mouse.home

import android.Manifest
import android.content.Intent
import android.os.SystemClock
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import black.mouse.home.engine.HomePermissions
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.GeckoSession
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/** Real Activity/page state at the native permission entry point; no OS consent is fabricated. */
@RunWith(AndroidJUnit4::class)
class HomePromptPresentationNativeTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private fun <T> main(action: () -> T): T {
        val result = AtomicReference<T>()
        instrumentation.runOnMainSync { result.set(action()) }
        return result.get()
    }
    private fun eventually(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.elapsedRealtime() + 30_000L
        while (!condition() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(100)
        assertTrue(message, condition())
    }
    private class Answer : GeckoSession.PermissionDelegate.Callback {
        var granted = false
        var rejected = false
        override fun grant() { granted = true }
        override fun reject() { rejected = true }
    }

    @Test fun backgroundPagesCannotPresentInteractivePromptsAndCompletionScopeSurvivesPause() {
        Fixture().use { fixture ->
            val activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            HomeNativeNavigation.completeWelcomeIfShown(device)
            eventually("Normal Mouse startup must finish") { main { activity.accountReady && activity.controller.ready } }
            val original = main { activity.home.activeWindowId }
            val added = mutableListOf<String>()
            try {
                val session = main {
                    activity.controller.open(fixture.origin, newWindow = true, isPrivate = false)
                    added.add(activity.home.activeWindowId)
                    requireNotNull(activity.controller.activeSession)
                }
                eventually("The actual fixture must be the visible selected page") {
                    main { activity.lifecycle.currentState == Lifecycle.State.RESUMED && activity.hasWindowFocus() &&
                        activity.controller.visibleBrowserView()?.session === session } && device.hasObject(By.text("Prompt visibility fixture"))
                }
                var requests = 0
                var completionValid: (() -> Boolean)? = null
                var completion: GeckoSession.PermissionDelegate.Callback? = null
                val permissions = main { HomePermissions(activity, activity.home, activity.controller) { _, valid, callback ->
                    requests++; completionValid = valid; completion = callback
                } }
                fun request(): Answer = main {
                    Answer().also { permissions.onAndroidPermissionsRequest(session, arrayOf(Manifest.permission.RECORD_AUDIO), it) }
                }

                val foreground = request()
                assertEquals("A displayed page may initiate the Android permission flow", 1, main { requests })
                assertFalse(main { foreground.rejected || foreground.granted })

                device.pressHome()
                eventually("The real Activity must leave the foreground") {
                    main { !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) }
                }
                val background = request()
                assertTrue("A background page must not start another Android prompt", main { background.rejected && !background.granted })
                assertEquals(1, main { requests })
                assertTrue("A permission result may return while its Activity is paused", main { requireNotNull(completionValid).invoke() })
                // Exercise the existing callback seam, not an actual OS permission grant.
                main { requireNotNull(completion).grant() }
                assertTrue("Presentation visibility must not invalidate an already admitted result", main { foreground.granted && !foreground.rejected })

                context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                eventually("The same Activity and page must become visible again") {
                    main { activity.lifecycle.currentState == Lifecycle.State.RESUMED && activity.hasWindowFocus() &&
                        activity.controller.visibleBrowserView()?.session === session }
                }
                main { activity.controller.showOverview() }
                eventually("Home overview must be presented") { main { activity.controller.overviewVisible } }
                val overview = request()
                assertTrue("A retained selected session behind Home must not present UI", main { overview.rejected && !overview.granted })
                assertEquals(1, main { requests })

                main {
                    activity.controller.open(fixture.origin + "/second", newWindow = true, isPrivate = false)
                    added.add(activity.home.activeWindowId)
                }
                eventually("Another real page must own the native view") {
                    main {
                        val selected = activity.controller.activeSession
                        selected != null && selected !== session && activity.controller.visibleBrowserView()?.session === selected
                    }
                }
                val otherTab = request()
                assertTrue("A different tab must not present over the selected page", main { otherTab.rejected && !otherTab.granted })
                assertEquals(1, main { requests })
                assertFalse("Changing the selected document must still invalidate the old completion scope", main { requireNotNull(completionValid).invoke() })
            } finally {
                context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                main {
                    added.forEach { id -> if (activity.home.windows.any { it.id == id }) activity.controller.close(id) }
                    if (activity.home.windows.any { it.id == original }) activity.controller.select(original)
                }
            }
        }
    }

    private class Fixture : AutoCloseable {
        private val server = ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))
        private val worker = Executors.newSingleThreadExecutor()
        val origin = "http://127.0.0.1:${server.localPort}"
        init {
            worker.execute {
                while (!server.isClosed) {
                    val socket = try { server.accept() } catch (_: Exception) { break }
                    socket.use {
                        runCatching {
                            it.soTimeout = 2000
                            val input = it.getInputStream()
                            var ending = 0
                            var count = 0
                            while (ending != 0x0d0a0d0a && count++ < 16_384) {
                                val byte = input.read()
                                if (byte < 0) return@runCatching
                                ending = (ending shl 8) or byte
                            }
                            if (ending != 0x0d0a0d0a) return@runCatching
                            val body = "<!doctype html><meta name='viewport' content='width=device-width'><h1>Prompt visibility fixture</h1>".toByteArray()
                            val header = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${body.size}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n".toByteArray()
                            it.getOutputStream().write(header)
                            it.getOutputStream().write(body)
                        }
                    }
                }
            }
        }
        override fun close() { server.close(); worker.shutdownNow() }
    }
}
