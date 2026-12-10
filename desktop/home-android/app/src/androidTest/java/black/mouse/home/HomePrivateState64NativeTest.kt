package black.mouse.home

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import black.mouse.home.model.HomeState
import black.mouse.home.model.InstalledWebApp
import org.json.JSONArray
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
                fun assertNoPrivateValue(value: Any?) {
                    when (value) {
                        is JSONObject -> {
                            val keys = value.keys()
                            while (keys.hasNext()) assertNoPrivateValue(value.get(keys.next()))
                        }
                        is JSONArray -> for (index in 0 until value.length()) assertNoPrivateValue(value.get(index))
                        is String -> {
                            assertFalse("Private title or URL token must not enter persisted values", value.contains(secret))
                            assertNotEquals("Private window ID must not enter persisted values", privateWindow.id, value)
                            assertNotEquals("Private URL must not enter persisted values", privateWindow.url, value)
                            assertNotEquals("Legacy private ID must not enter persisted values", "old-private", value)
                        }
                    }
                }
                fun persistedNormalProfile(): JSONObject {
                    val bytes = file.readText()
                    assertFalse(bytes.contains(secret))
                    assertFalse(bytes.contains(privateWindow.id))
                    assertFalse(bytes.contains("old-private"))
                    // Read JSON values: a valid JSON writer may escape URL slashes.
                    val saved = JSONObject(bytes)
                    assertNoPrivateValue(saved)
                    assertEquals(normal.id, saved.getString("activeWindow"))
                    val windows = saved.getJSONArray("windows")
                    assertEquals(1, windows.length())
                    assertEquals(normal.id, windows.getJSONObject(0).getString("id"))
                    assertEquals(normal.roomId, windows.getJSONObject(0).getString("roomId"))
                    assertEquals("https://normal.example/kept", windows.getJSONObject(0).getString("url"))
                    assertEquals("Kept window", windows.getJSONObject(0).getString("title"))
                    val history = saved.getJSONArray("history")
                    assertEquals(1, history.length())
                    assertEquals("https://normal.example/kept", history.getJSONObject(0).getString("url"))
                    val bookmarks = saved.getJSONArray("bookmarks")
                    assertEquals(1, bookmarks.length())
                    assertEquals("https://normal.example/kept", bookmarks.getJSONObject(0).getString("url"))
                    assertEquals("Kept bookmark", bookmarks.getJSONObject(0).getString("title"))
                    assertEquals(0, saved.getJSONArray("webApps").length())
                    return saved
                }
                persistedNormalProfile()
                val restarted = HomeState(context)
                assertFalse(restarted.privateMode)
                assertTrue(restarted.windows.none { it.privateMode })
                assertEquals(normal.id, restarted.current?.id)
                assertEquals("https://normal.example/kept", restarted.current?.url)
                assertEquals(listOf("https://normal.example/kept"), restarted.history.map { it.url })
                assertEquals(listOf("https://normal.example/kept"), restarted.bookmarks.map { it.url })
                assertTrue(restarted.webApps.isEmpty())
                state.closeWindow(privateWindow.id)
                assertFalse(state.privateMode)
                assertEquals(normal.id, state.current?.id)
                assertTrue(state.windows.none { it.privateMode })

                // A legacy/imported explicitly marked private record must not
                // silently become a normal tab on the next process start.
                val snapshot = persistedNormalProfile()
                snapshot.getJSONArray("windows").put(JSONObject().put("id", "old-private")
                    .put("roomId", normal.roomId).put("url", privateWindow.url).put("privateMode", true))
                snapshot.put("activeWindow", "old-private")
                file.writeText(snapshot.toString())
                val legacy = HomeState(context)
                assertFalse(legacy.privateMode)
                assertTrue(legacy.windows.none { it.privateMode })
                assertFalse(legacy.windows.any { it.id == "old-private" })
                assertEquals(normal.id, legacy.current?.id)
                assertEquals("https://normal.example/kept", legacy.current?.url)
                persistedNormalProfile()
            }
        } finally {
            directory.deleteRecursively()
            base.deleteSharedPreferences(prefix + "mouse-home-preferences")
        }
    }
}
