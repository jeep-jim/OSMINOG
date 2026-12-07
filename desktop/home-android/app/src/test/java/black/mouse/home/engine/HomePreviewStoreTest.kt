package black.mouse.home.engine

import black.mouse.home.model.HomeUrls
import black.mouse.home.model.HomeWindow
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.UUID

class HomePreviewStoreTest {
    @get:Rule val temporary = TemporaryFolder()
    private val profile = "guest-${UUID.randomUUID()}"
    private fun key(id: String = "retained-window", url: String = "https://example.com/form", owner: String = profile) =
        requireNotNull(HomePreviewKey.of(owner, HomeWindow(id = id, roomId = "room", url = url)))

    @Test fun newReaderRestoresExactBytesAndCannotCrossAnyPartition() {
        val root = temporary.newFolder()
        val original = key()
        val bytes = byteArrayOf(3, 4, 7, 9, 11)
        assertTrue(HomePreviewStore(root).write(original, bytes))
        val restored = HomePreviewStore(root)
        assertArrayEquals(bytes, restored.read(original))
        assertNull(restored.read(key(id = "other-window")))
        assertNull(restored.read(key(url = "https://example.com/other")))
        assertNull(restored.read(key(owner = "account-42")))
        assertNull(restored.read(requireNotNull(HomePreviewKey.of(profile,
            HomeWindow(id = original.window, roomId = "room", url = original.url, desktopMode = true)))))
        assertFalse(root.walkTopDown().any { it.name.contains("example") || it.name.contains(profile) })
    }

    @Test fun privateAndCredentialCallbacksNeverReceiveDiskKeys() {
        for (window in listOf(
            HomeWindow(roomId = "room", privateMode = true, url = "https://example.com/"),
            HomeWindow(roomId = "room", url = HomeUrls.START),
            HomeWindow(roomId = "room", url = "https://example.com/oauth/callback?code=123&state=456"),
            HomeWindow(roomId = "room", url = "https://example.com/#access_token=secret"),
            HomeWindow(roomId = "room", url = "https://user:password@example.com/"))) {
            assertNull(HomePreviewKey.of(profile, window))
        }
        assertNull(HomePreviewKey.of("../account-42", HomeWindow(roomId = "room", url = "https://example.com/")))
    }

    @Test fun failedReplacementKeepsTheGoodFrameAndCorruptionIsRejected() {
        val root = temporary.newFolder()
        val store = HomePreviewStore(root)
        val key = key()
        val original = byteArrayOf(12, 34, 56)
        assertTrue(store.write(key, original))
        assertFalse(store.write(key, ByteArray(HomePreviewStore.MAX_IMAGE_BYTES + 1)))
        assertArrayEquals(original, store.read(key))
        val file = root.walkTopDown().single { it.isFile }
        val damaged = file.readBytes(); damaged[damaged.lastIndex] = (damaged.last().toInt() xor 1).toByte()
        file.writeBytes(damaged)
        assertNull(store.read(key))
        assertFalse(file.exists())
    }

    @Test fun countAndByteBudgetsEvictOldestWithoutDeletingAnotherProfilesLiveEntry() {
        val root = temporary.newFolder()
        val store = HomePreviewStore(root, maxEntries = 2, maxBytes = 1100)
        val a = key("a"); val b = key("b", owner = "account-42"); val c = key("c")
        assertTrue(store.write(a, ByteArray(300) { 1 }))
        root.walkTopDown().filter(File::isFile).forEach { it.setLastModified(1) }
        assertTrue(store.write(b, ByteArray(300) { 2 }))
        assertTrue(store.write(c, ByteArray(300) { 3 }))
        assertNull(store.read(a))
        assertNotNull(store.read(b)); assertNotNull(store.read(c))
        assertTrue(root.walkTopDown().filter(File::isFile).sumOf(File::length) <= 1100)
        store.remove(profile, "c")
        assertNull(store.read(c)); assertNotNull(store.read(b))
    }

    @Test fun newUrlReplacesOnlyTheSameWindowsOlderFrame() {
        val root = temporary.newFolder()
        val store = HomePreviewStore(root)
        val a = key(); val changed = key(url = "https://example.com/next"); val other = key("other")
        assertTrue(store.write(a, byteArrayOf(1)))
        assertTrue(store.write(other, byteArrayOf(2)))
        assertTrue(store.write(changed, byteArrayOf(3)))
        assertNull(store.read(a))
        assertArrayEquals(byteArrayOf(3), store.read(changed))
        assertArrayEquals(byteArrayOf(2), store.read(other))
        assertEquals(2, root.walkTopDown().count(File::isFile))
    }
}
