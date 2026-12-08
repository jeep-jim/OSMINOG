package black.mouse.tv;

import static org.junit.Assert.*;
import org.junit.Test;
import java.net.URI;
import java.net.URLDecoder;
import java.util.HashSet;
import java.util.Set;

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

    @Test public void profilesWithoutNewPreferenceKeepDuckDuckGo() {
        assertEquals("duckduckgo", SearchInput.normalizeEngine(null));
        assertEquals("duckduckgo", SearchInput.normalizeEngine("removed-provider"));
        assertEquals(SearchInput.resolve("mouse tv"), SearchInput.resolve("mouse tv", null));
        for (SearchInput.Engine engine : SearchInput.engines()) assertEquals(engine.id, SearchInput.normalizeEngine(engine.id));
        Set<String> ids = new HashSet<>();
        for (SearchInput.Engine engine : SearchInput.engines()) assertTrue(ids.add(engine.id));
        assertEquals(12, ids.size());
        try { SearchInput.engines().clear(); fail("Catalog must be immutable"); }
        catch (UnsupportedOperationException expected) { /* immutable catalog */ }
    }

    @Test public void everyProviderReceivesTheExactUtf8QueryWithoutExtraParameters() throws Exception {
        String[][] cases = {
            {"google", "www.google.com", "q"}, {"bing", "www.bing.com", "q"},
            {"duckduckgo", "duckduckgo.com", "q"}, {"yandex", "yandex.ru", "text"},
            {"baidu", "www.baidu.com", "wd"}, {"naver", "search.naver.com", "query"},
            {"seznam", "search.seznam.cz", "q"}, {"coccoc", "coccoc.com", "query"},
            {"ecosia", "www.ecosia.org", "q"}, {"brave", "search.brave.com", "q"},
            {"yahoo", "search.yahoo.com", "p"}, {"yahoo-jp", "search.yahoo.co.jp", "p"}
        };
        String query = "мышь 中文 한국어 日本語 Cốc Cốc & + ? # / %";
        for (String[] item : cases) {
            URI uri = new URI(SearchInput.resolve(query, item[0]));
            assertEquals(item[0], "https", uri.getScheme());
            assertEquals(item[0], item[1], uri.getHost());
            assertNull(uri.getRawFragment()); assertNull(uri.getRawUserInfo());
            String found = null;
            for (String pair : uri.getRawQuery().split("&")) {
                String[] parts = pair.split("=", 2);
                if (parts[0].equals(item[2])) { assertNull(found); found = URLDecoder.decode(parts[1], "UTF-8"); }
                else assertTrue(item[0], parts[0].equals("ie") || parts[0].equals("ei") || parts[0].equals("where"));
            }
            assertEquals(item[0], query, found);
        }
    }

    @Test public void providerSelectionCannotAlterAddressSafetyOrNavigation() {
        for (SearchInput.Engine engine : SearchInput.engines()) {
            assertEquals("https://example.com/watch?a=1&b=2#player", SearchInput.resolve("example.com/watch?a=1&b=2#player", engine.id));
            assertEquals("", SearchInput.resolve(" ", engine.id));
            for (String input : new String[]{"javascript:alert(1)", "file:///etc/passwd", "content://owner/private", "data:text/html,test", "intent://app", "https://u:p@example.com/", "search\u0000text"}) {
                try { SearchInput.resolve(input, engine.id); fail(engine.id + " accepted unsafe input"); }
                catch (IllegalArgumentException expected) { /* same safety for every engine */ }
            }
        }
    }
}
