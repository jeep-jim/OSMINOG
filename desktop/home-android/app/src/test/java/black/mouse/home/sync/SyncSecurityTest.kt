package black.mouse.home.sync

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SyncSecurityTest {
    private fun fixture() = JSONObject(requireNotNull(javaClass.classLoader?.getResourceAsStream("desktop-sync-fixture.json")).bufferedReader().use { it.readText() })
    @Test fun acceptsActualDesktopExportAndRetainsSideLaneGeometry() {
        val original = fixture(); val validated = HomeSyncSchema.validate(original)
        assertTrue(HomeSyncMerge.equal(original, validated))
        assertEquals("side", validated.getJSONArray("tabs").getJSONObject(1).getString("lane"))
        assertTrue(validated.getJSONObject("desktops").getJSONArray("items").getJSONObject(0).getJSONObject("layout").getBoolean("aiOpen"))
    }
    @Test fun credentialsAuthCallbacksAndUnknownFieldsCannotEnterSync() {
        for (url in listOf("https://x.test/?access_token=secret", "https://x.test/#token=secret", "https://x.test/oauth/callback?code=secret", "https://x.test/?code=secret&state=id",
            "https://x.test/#/callback?code=secret", "https://user:pass@x.test/", "file:///private/secret", "javascript:alert(1)", "data:text/plain,password")) {
            val value = fixture(); value.getJSONArray("tabs").getJSONObject(0).put("url", url)
            assertThrows("URL must not sync: $url", Exception::class.java) { HomeSyncSchema.validate(value) }
        }
        for (field in listOf("passwords", "history", "cookies", "account", "downloads", "privateWindows", "accessToken")) {
            val value = fixture().put(field, JSONObject())
            assertThrows(Exception::class.java) { HomeSyncSchema.validate(value) }
        }
        val tab = fixture(); tab.getJSONArray("tabs").getJSONObject(0).put("password", "secret")
        assertThrows(Exception::class.java) { HomeSyncSchema.validate(tab) }
        assertEquals("https://x.test/docs?code=example", HomeSyncSchema.safeUrl("https://x.test/docs?code=example"))
    }
    @Test fun malformedOptionalValuesAndWrongMembershipFailClosed() {
        for (field in listOf("start", "search", "layoutAlternatives")) assertThrows(Exception::class.java) { HomeSyncSchema.validate(fixture().put(field, "not an object")) }
        assertThrows(Exception::class.java) { HomeSyncSchema.validate(fixture().put("schema", 1.5)) }
        val bad = fixture(); bad.getJSONObject("desktops").getJSONObject("members").put(bad.getJSONArray("tabs").getJSONObject(0).getString("id"), "absent-room")
        assertThrows(Exception::class.java) { HomeSyncSchema.validate(bad) }
        val badTone = fixture(); badTone.getJSONObject("appearance").put("tones", false)
        assertThrows(Exception::class.java) { HomeSyncSchema.validate(badTone) }
    }
    @Test fun threeWayMergeKeepsIndependentEditsAndBothConflictingBookmarks() {
        val base = fixture(); val local = fixture(); val remote = fixture()
        local.getJSONObject("preferences").put("theme", "dark")
        remote.getJSONObject("preferences").put("locale", "en")
        local.getJSONArray("bookmarks").getJSONObject(0).put("title", "Local title")
        remote.getJSONArray("bookmarks").getJSONObject(0).put("title", "Remote title")
        val merged = HomeSyncMerge.merge(base, local, remote)
        assertEquals("dark", merged.getJSONObject("preferences").getString("theme"))
        assertEquals("en", merged.getJSONObject("preferences").getString("locale"))
        val bookmarks = merged.getJSONArray("bookmarks")
        assertEquals(2, bookmarks.length())
        val titles = (0 until bookmarks.length()).map { bookmarks.getJSONObject(it).getString("title") }
        assertTrue(titles.any { it == "Local title" }); assertTrue(titles.any { it.startsWith("Remote title") })
        assertTrue(HomeSyncMerge.equal(base.getJSONObject("desktops"), merged.getJSONObject("desktops")))
    }
    @Test fun simultaneousLayoutChangesPreserveRemoteAlternative() {
        val base = fixture(); val local = fixture(); val remote = fixture()
        local.getJSONObject("desktops").getJSONArray("items").getJSONObject(0).getJSONObject("layout").put("aiWidth", 400)
        remote.getJSONObject("desktops").getJSONArray("items").getJSONObject(0).getJSONObject("layout").put("aiWidth", 500)
        val merged = HomeSyncMerge.merge(base, local, remote)
        assertEquals(400, merged.getJSONObject("desktops").getJSONArray("items").getJSONObject(0).getJSONObject("layout").getInt("aiWidth"))
        assertEquals(500, merged.getJSONArray("layoutAlternatives").getJSONObject(0).getJSONObject("layout").getInt("aiWidth"))
    }
}
