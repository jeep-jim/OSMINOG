package black.mouse.home.model

import org.junit.Assert.*
import org.junit.Test

class HomeUrlsTest {
    @Test fun escapedPathsAndQueriesAreNotDoubleEncoded() {
        val input = "https://example.com/a%2Fb?next=%2Fhome%3Fx%3D1#part%20two"
        assertEquals(input, HomeUrls.address(input))
    }
    @Test fun internationalHostAndPortSurviveNormalization() {
        assertEquals("https://xn--e1afmkfd.xn--p1ai:8443/path", HomeUrls.address("https://пример.рф:8443/path"))
        assertEquals("https://example.com", HomeUrls.origin("HTTPS://EXAMPLE.com:443/a"))
        assertEquals("http://[::1]:8080", HomeUrls.origin("http://[::1]:8080/a"))
    }
    @Test fun ordinarySearchUsesTheChosenEngineWithoutInterpretingScript() {
        assertEquals("https://www.google.com/search?q=weather+tomorrow", HomeUrls.address("weather tomorrow"))
        assertEquals("https://duckduckgo.com/?q=hello", HomeUrls.address("hello", "duckduckgo"))
        assertNull(HomeUrls.address("javascript:alert(1)"))
        assertNull(HomeUrls.address("file:///data/private.txt"))
        assertNull(HomeUrls.address("https://user:password@example.com/"))
        assertNull(HomeUrls.address("https://example.com:99999/"))
    }
    @Test fun authenticationCallbacksNeverBecomeWorkspaceOrHistory() {
        listOf("https://example.com/callback?code=abc&state=xyz", "https://example.com/?access_token=secret", "https://example.com/#access_token=secret", "https://example.com/?%70assword=secret", "https://example.com/#/callback?token=secret", "https://example.com/login?code=abc").forEach { assertFalse(it, HomeUrls.safeToRemember(it)) }
        assertTrue(HomeUrls.safeToRemember("https://example.com/search?q=ordinary"))
        assertTrue(HomeUrls.safeToRemember("https://example.com/docs?code=example"))
        assertTrue(HomeUrls.safeToRemember(HomeUrls.START))
    }
}
