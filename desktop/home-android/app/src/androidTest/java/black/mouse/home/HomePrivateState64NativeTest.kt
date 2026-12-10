package black.mouse.home

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import black.mouse.home.model.HomeState
import black.mouse.home.model.InstalledWebApp
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.UUID

/** Exercises the actual AtomicFile schema and SharedPreferences, isolated from the user's profile. */
@RunWith(AndroidJUnit4::class)
class HomePrivateState64NativeTest {
    @Test fun privateVisitsNeverEnterDiskAndClosingTheLastWindowReturnsToNormal() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val base = instrumentation.targetContext
        val prefix = "privacy64-${UUID.randomUUID()}-"
        val directory = File(base.cacheDir, prefix).apply { mkdirs() }
        val context = object : ContextWrapper(base) {
            override fun getFilesDir(): File = directory
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences = base.getSharedPreferences(prefix + name, mode)
        }
        try {
            instrumentation.runOnMainSync {
                val state = HomeState(context)
                val normal = requireNotNull(state.current)
                state.updateWindow(normal.id) { it.copy(url = "https://normal.example/kept", title = "Kept window") }
                state.rememberVisit(requireNotNull(state.current))
                state.bookmark("https://normal.example/kept", "Kept bookmark")
                val secret = "private-${UUID.randomUUID()}"
                val privateWindow = state.newWindow(true, "https://private.example/$secret")
                state.updateWindow(privateWindow.id) { it.copy(title = secret) }
                state.rememberVisit(requireNotNull(state.current))
                state.bookmark(privateWindow.url, secret)
                state.saveWebApp(InstalledWebApp(secret, secret, privateWindow.url, "https://private.example/"))
                state.persist()
                val file = File(directory, "home/${state.profileKey}.json")
                val bytes = file.readText()
                assertFalse(bytes.contains(secret))
                assertFalse(bytes.contains(privateWindow.id))
                assertTrue(bytes.contains("https://normal.example/kept"))
                val restarted = HomeState(context)
                assertFalse(restarted.privateMode)
                assertTrue(restarted.windows.none { it.privateMode })
                assertEquals(normal.id, restarted.current?.id)
                assertEquals(listOf("https://normal.example/kept"), restarted.history.map { it.url })
                assertEquals(1, restarted.bookmarks.size)
                assertTrue(restarted.webApps.isEmpty())
                state.closeWindow(privateWindow.id)
                assertFalse(state.privateMode)
                assertEquals(normal.id, state.current?.id)
                assertTrue(state.windows.none { it.privateMode })

                // A legacy/imported explicitly marked private record must not
                // silently become a normal tab on the next process start.
                val snapshot = JSONObject(file.readText())
                snapshot.getJSONArray("windows").put(JSONObject().put("id", "old-private")
                    .put("roomId", normal.roomId).put("url", privateWindow.url).put("privateMode", true))
                snapshot.put("activeWindow", "old-private")
                file.writeText(snapshot.toString())
                val legacy = HomeState(context)
                assertFalse(legacy.windows.any { it.id == "old-private" })
                assertEquals(normal.id, legacy.current?.id)
                assertFalse(file.readText().contains(secret))
            }
        } finally {
            directory.deleteRecursively()
            base.deleteSharedPreferences(prefix + "mouse-home-preferences")
        }
    }
}
