package black.mouse.home.engine

import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.attribute.FileTime
import java.nio.file.attribute.PosixFilePermission
import java.security.MessageDigest
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class HomeRendererStartupConfigTest {
    @get:Rule val temporary = TemporaryFolder()
    private val expected = "prefs:\n  gfx.webrender.software: true\n  gfx.webrender.software.opengl: false\n".toByteArray(Charsets.UTF_8)
    private val fileName = "mouse-gecko-swgl-v1.yaml"

    @Test fun onlyExactEmulatorHardwareMayTouchConfigurationStorage() {
        for (hardware in listOf("", "unknown", "mt6789", "qcom", "RANCHU", "ranchu64", " ranchu", "goldfish ", "goldfish-device")) {
            val result = HomeRendererStartupConfig.prepare(hardware) {
                fail("Non-matching hardware must not inspect or create files")
                temporary.root
            }
            assertEquals(hardware, result.metadata.hardware)
            assertEquals("default", result.metadata.requestedMode)
            assertEquals("default", result.metadata.configuredMode)
            assertFalse(result.metadata.configurationAvailable)
            assertNull(result.configFilePath)
            assertNull(result.metadata.errorClass)
        }
        assertTrue(temporary.root.listFiles().orEmpty().isEmpty())
    }

    @Test fun bothEmulatorNamesReceiveOnlyTheFixedPrivateStartupInput() {
        for (hardware in listOf("ranchu", "goldfish")) {
            val directory = temporary.newFolder(hardware)
            val result = HomeRendererStartupConfig.prepare(hardware) { directory }
            val file = File(requireNotNull(result.configFilePath))
            assertEquals(File(directory, fileName), file)
            assertArrayEquals(expected, file.readBytes())
            assertEquals(setOf(PosixFilePermission.OWNER_READ), Files.getPosixFilePermissions(file.toPath()))
            assertEquals(listOf(fileName), directory.listFiles().orEmpty().map { it.name })
            assertEquals("software-webrender-native-window", result.metadata.requestedMode)
            assertEquals("software-webrender-native-window", result.metadata.configuredMode)
            assertTrue(result.metadata.configurationAvailable)
            assertEquals(expected.size, result.metadata.configBytes)
            assertEquals(MessageDigest.getInstance("SHA-256").digest(expected).joinToString("") { "%02x".format(it) }, result.metadata.configSha256)
            assertNull(result.metadata.errorClass)
            assertEquals("unknown", result.metadata.activeBackend)
        }
    }

    @Test fun validInputIsReusedButStaleOversizedInputIsReplacedWithoutTouchingOtherFiles() {
        val directory = temporary.newFolder()
        val unrelated = File(directory, "other-app-data").apply { writeText("preserve") }
        val file = File(directory, fileName).apply { writeBytes(ByteArray(1024 * 1024) { 65 }) }
        val first = HomeRendererStartupConfig.prepare("ranchu") { directory }
        assertTrue(first.metadata.configurationAvailable)
        assertArrayEquals(expected, file.readBytes())
        val originalTime = FileTime.fromMillis(123000L)
        Files.setLastModifiedTime(file.toPath(), originalTime)
        val second = HomeRendererStartupConfig.prepare("ranchu") { directory }
        assertEquals(first, second)
        assertEquals(originalTime, Files.getLastModifiedTime(file.toPath()))
        assertEquals("preserve", unrelated.readText())
        assertEquals(setOf(fileName, unrelated.name), directory.listFiles().orEmpty().map { it.name }.toSet())
    }

    @Test fun boundedReaderRejectsTruncationExtraBytesAndUnboundedInput() {
        assertTrue(HomeRendererStartupConfig.matchesFixedContent(ByteArrayInputStream(expected)))
        assertFalse(HomeRendererStartupConfig.matchesFixedContent(ByteArrayInputStream(expected.copyOf(expected.size - 1))))
        assertFalse(HomeRendererStartupConfig.matchesFixedContent(ByteArrayInputStream(expected + 0)))
        var consumed = 0
        val endless = object : InputStream() {
            override fun read(): Int { consumed++; return 65 }
            override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
                buffer.fill(65, offset, offset + length)
                consumed += length
                return length
            }
        }
        assertFalse(HomeRendererStartupConfig.matchesFixedContent(endless))
        assertEquals(expected.size + 1, consumed)
    }

    @Test fun fileAndDirectorySymlinksCannotReadOrChangeTheirTargets() {
        val external = temporary.newFile("unrelated").apply { writeText("keep outside bytes") }
        val directory = temporary.newFolder()
        Files.createSymbolicLink(File(directory, fileName).toPath(), external.toPath())
        assertDefaultFallback(HomeRendererStartupConfig.prepare("ranchu") { directory })
        assertEquals("keep outside bytes", external.readText())
        assertTrue(Files.isSymbolicLink(File(directory, fileName).toPath()))
        val realDirectory = temporary.newFolder()
        val directoryLink = File(temporary.root, "directory-link")
        Files.createSymbolicLink(directoryLink.toPath(), realDirectory.toPath())
        assertDefaultFallback(HomeRendererStartupConfig.prepare("goldfish") { directoryLink })
        assertTrue(realDirectory.listFiles().orEmpty().isEmpty())
    }

    @Test fun unavailableStorageAndNonRegularDestinationKeepNormalStartupInput() {
        for (error in listOf(IOException("disk failure"), SecurityException("denied"))) {
            val result = HomeRendererStartupConfig.prepare("ranchu") { throw error }
            assertDefaultFallback(result)
            assertEquals(error.javaClass.name, result.metadata.errorClass)
        }
        val regularFile = temporary.newFile()
        assertDefaultFallback(HomeRendererStartupConfig.prepare("ranchu") { regularFile })
        val directory = temporary.newFolder()
        val blocked = File(directory, fileName).apply { mkdir() }
        val preserved = File(blocked, "keep").apply { writeText("untouched") }
        assertDefaultFallback(HomeRendererStartupConfig.prepare("ranchu") { directory })
        assertEquals("untouched", preserved.readText())
        assertEquals(listOf(fileName), directory.listFiles().orEmpty().map { it.name })
    }

    private fun assertDefaultFallback(result: HomeRendererStartupConfig.Prepared) {
        assertNull(result.configFilePath)
        assertEquals("software-webrender-native-window", result.metadata.requestedMode)
        assertEquals("default", result.metadata.configuredMode)
        assertFalse(result.metadata.configurationAvailable)
        assertNull(result.metadata.configSha256)
        assertNull(result.metadata.configBytes)
        assertNotNull(result.metadata.errorClass)
        assertEquals("unknown", result.metadata.activeBackend)
    }
}
