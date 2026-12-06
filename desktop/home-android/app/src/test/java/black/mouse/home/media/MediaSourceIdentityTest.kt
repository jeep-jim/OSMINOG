package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaSourceIdentityTest {
    @Test fun sourceHostCannotExposeCredentialsPathPortOrQuery() {
        val source = mediaSourceIdentity(false, "Music page", "https://name:secret@EXAMPLE.com:8443/account/token?key=secret#private")
        assertEquals("example.com", source.host)
        assertEquals("Music page", source.title)
        assertEquals("example.com · Music page", source.label)
    }

    @Test fun privateSourceIsRedactedBeforeAnyUrlParsing() {
        for (url in listOf("https://secret.example/account?token=secret", "malformed private content")) {
            val source = mediaSourceIdentity(true, "Secret title", url)
            assertEquals("Mouse · Инкогнито", source.title)
            assertEquals("", source.host)
            assertEquals("Mouse · Инкогнито", source.label)
        }
    }

    @Test fun malformedAndNonWebUrlsNeverBecomeSourceLabels() {
        for (url in listOf("https://", "not a URL", "file:///private/file", "data:text/plain,secret", "javascript:alert(1)")) {
            val source = mediaSourceIdentity(false, "", url)
            assertEquals("", source.host)
            assertEquals("Mouse", source.title)
        }
    }

    @Test fun pageNamesAreBoundedAndRemoveDirectionAndControlCharacters() {
        assertEquals("Music", mediaSourceIdentity(false, "\n Mu\u202Esic\t", "https://example.com").title)
        assertEquals(200, mediaSourceIdentity(false, "x".repeat(1000), "https://example.com").title.length)
        assertEquals("example.com", mediaSourceIdentity(false, "", "https://example.com/path").title)
    }
}
