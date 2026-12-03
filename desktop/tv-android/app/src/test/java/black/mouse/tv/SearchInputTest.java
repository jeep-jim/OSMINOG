package black.mouse.tv;

import static org.junit.Assert.*;
import org.junit.Test;

public final class SearchInputTest {
    @Test public void queriesAreEncodedOnce() {
        assertEquals("https://duckduckgo.com/?q=mouse+tv", SearchInput.resolve("  mouse tv  "));
        assertEquals("https://duckduckgo.com/?q=%D0%BC%D1%8B%D1%88%D1%8C", SearchInput.resolve("мышь"));
        assertEquals("", SearchInput.resolve(" "));
    }
    @Test public void websitesRetainPathQueryAndFragments() {
        assertEquals("https://example.com/watch?a=1&b=2#player", SearchInput.resolve("example.com/watch?a=1&b=2#player"));
        assertEquals("http://127.0.0.1:8080/test", SearchInput.resolve("http://127.0.0.1:8080/test"));
        assertEquals("https://xn--e1afmkfd.xn--p1ai/", SearchInput.resolve("пример.рф/"));
    }
    @Test public void executableFileAndCredentialUrlsAreRejected() {
        for (String value : new String[]{"javascript:alert(1)", "file:///etc/passwd", "content://owner/private",
                "intent://app", "data:text/html,test", "https://user:password@example.com/",
                "https:///missing", "https://example.com:70000/", "search\u0000text"}) {
            try { SearchInput.resolve(value); fail(value); }
            catch (IllegalArgumentException expected) { /* refused */ }
        }
    }
    @Test public void lossyIdnaMappingsCannotNavigateToAnotherSite() {
        for (String value : new String[]{"https://faß.de/watch", "faß.de", "https://ab\u200dc.com/"}) {
            try { SearchInput.resolve(value); fail("Lossy host accepted: " + value); }
            catch (IllegalArgumentException expected) { /* no navigation */ }
        }
        assertEquals("https://fass.de/", SearchInput.resolve("https://fass.de/"));
        assertEquals("https://xn--fa-hia.de/", SearchInput.resolve("https://xn--fa-hia.de/"));
        assertEquals(SearchInput.resolve("https://éxample.com/"), SearchInput.resolve("https://e\u0301xample.com/"));
    }
}
