package black.mouse.tv.filter;

import org.junit.Test;

import java.io.IOException;
import java.io.StringReader;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Behavioral tests against the production Java matcher, including the actual bundled snapshots. */
public class RuleMatcherTest {
    private static final String PAGE = "https://publisher.example/";
    private static final String AD = "https://ads.example.test/banner.png";

    private static PublicSuffixes suffixes() throws IOException {
        return PublicSuffixes.read(new StringReader(new String(Files.readAllBytes(asset("public-suffixes.txt")), StandardCharsets.UTF_8)));
    }

    private static RuleMatcher matcher(String... lists) throws IOException {
        return RuleMatcher.compile(suffixes(), Arrays.asList(lists));
    }

    private static Path asset(String filename) throws IOException {
        String override = System.getProperty("mouseTvFilterAssets");
        if (override != null) return Path.of(override, filename);
        for (String base : new String[]{"src/main/assets/filter", "app/src/main/assets/filter", "desktop/tv-android/app/src/main/assets/filter"}) {
            Path path = Path.of(base, filename);
            if (Files.isRegularFile(path)) return path;
        }
        throw new IOException("Bundled filter asset not found: " + filename);
    }

    private static void yes(boolean value) { if (!value) throw new AssertionError("Expected true"); }
    private static void no(boolean value) { if (value) throw new AssertionError("Expected false"); }
    private static void equal(Object expected, Object actual) {
        if (!expected.equals(actual)) throw new AssertionError("Expected " + expected + ", got " + actual);
    }

    @Test public void hostAnchorsRespectAuthorityAndDnsLabelBoundaries() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^");
        for (String url : new String[]{AD, "https://a.ads.example.test/x", "https://ADS.EXAMPLE.TEST.:443/x", "http://ads.example.test:8123/x"}) {
            yes(engine.shouldBlock(url, PAGE, "image"));
        }
        for (String url : new String[]{"https://notads.example.test/x", "https://ads.example.test.evil/x",
                "https://safe.example/ads.example.test/x", "https://safe.example/?to=https://ads.example.test/",
                "https://ads.example.test@safe.example/x", "https://safe.example/#https://ads.example.test/"}) {
            no(engine.shouldBlock(url, PAGE, "image"));
        }
    }

    @Test public void literalGlobsAnchorsAndSeparatorsPreserveUrlBoundaries() throws Exception {
        RuleMatcher engine = matcher("|https://specific.example/track*pixel^\n/metrics-end|\n/banner^");
        yes(engine.shouldBlock("https://specific.example/track/a/pixel?x=1", PAGE, "image"));
        no(engine.shouldBlock("https://other.example/?next=https://specific.example/track/pixel", PAGE, "image"));
        yes(engine.shouldBlock("https://safe.example/metrics-end", PAGE, "unknown"));
        no(engine.shouldBlock("https://safe.example/metrics-end?x=1", PAGE, "unknown"));
        yes(engine.shouldBlock("https://safe.example/banner?x=1", PAGE, "unknown"));
        no(engine.shouldBlock("https://safe.example/banner%2Fdata", PAGE, "unknown"));
        no(engine.shouldBlock("https://safe.example/banner-data", PAGE, "unknown"));
    }

    @Test public void exceptionsTakePriorityAndDoNotLeakAcrossHosts() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^\n@@||ads.example.test/allowed/$image");
        no(engine.shouldBlock("https://ads.example.test/allowed/asset.png", PAGE, "image"));
        yes(engine.shouldBlock("https://ads.example.test/allowed/asset.js", PAGE, "script"));
        yes(engine.shouldBlock(AD, PAGE, "image"));
        // A missing type makes exception handling more permissive, never more aggressive.
        no(engine.shouldBlock("https://ads.example.test/allowed/asset", PAGE, "unknown"));
    }

    @Test public void pageDocumentWhitelistIsDifferentFromCosmeticWhitelist() throws Exception {
        RuleMatcher document = matcher("||ads.example.test^\n@@||publisher.example^$document");
        no(document.shouldBlock(AD, PAGE, "image"));
        yes(document.shouldBlock(AD, "https://other.example/", "image"));
        RuleMatcher cosmetics = matcher("||ads.example.test^\n@@||publisher.example^$elemhide\npublisher.example##.ad-box");
        yes(cosmetics.shouldBlock(AD, PAGE, "image"));
        equal("", cosmetics.cosmeticCss(PAGE));
    }

    @Test public void domainConstraintsUseKnownTopPageAndDomainBoundaries() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^$domain=publisher.example|~quiet.publisher.example");
        yes(engine.shouldBlock(AD, PAGE, "image"));
        yes(engine.shouldBlock(AD, "https://video.publisher.example/", "image"));
        no(engine.shouldBlock(AD, "https://quiet.publisher.example/", "image"));
        no(engine.shouldBlock(AD, "https://publisher.example.evil/", "image"));
        no(engine.shouldBlock(AD, "", "image"));
    }

    @Test public void thirdPartyUsesPrivateSuffixesWildcardsAndExceptions() throws Exception {
        PublicSuffixes psl = suffixes();
        equal("example.co.uk", psl.registrableDomain("cdn.example.co.uk"));
        equal("alice.github.io", psl.registrableDomain("alice.github.io"));
        equal("foo.bar.ck", psl.registrableDomain("a.foo.bar.ck"));
        equal("www.ck", psl.registrableDomain("a.www.ck"));
        equal("city.kawasaki.jp", psl.registrableDomain("a.city.kawasaki.jp"));
        equal("127.0.0.1", psl.registrableDomain("127.0.0.1"));
        RuleMatcher engine = matcher("/tracking-pixel$third-party");
        no(engine.shouldBlock("https://cdn.example.co.uk/tracking-pixel", "https://www.example.co.uk/", "image"));
        yes(engine.shouldBlock("https://other.co.uk/tracking-pixel", "https://example.co.uk/", "image"));
        yes(engine.shouldBlock("https://alice.github.io/tracking-pixel", "https://bob.github.io/", "image"));
        no(engine.shouldBlock("https://cdn.alice.github.io/tracking-pixel", "https://alice.github.io/", "image"));
        no(engine.shouldBlock("https://other.example/tracking-pixel", "", "image"));
    }

    @Test public void unknownTypeDoesNotGuessPositiveOrNegativeResourceConditions() throws Exception {
        RuleMatcher images = matcher("||ads.example.test^$image");
        yes(images.shouldBlock(AD, PAGE, "image"));
        no(images.shouldBlock(AD, PAGE, "unknown"));
        no(images.shouldBlock(AD, PAGE, "script"));
        RuleMatcher negative = matcher("||ads.example.test^$~xmlhttprequest");
        yes(negative.shouldBlock(AD, PAGE, "image"));
        no(negative.shouldBlock(AD, PAGE, "xmlhttprequest"));
        no(negative.shouldBlock(AD, PAGE, "unknown"));
        yes(matcher("||ads.example.test^").shouldBlock(AD, PAGE, "unknown"));
    }

    @Test public void mainFramesAndNonHttpRequestsAreNeverBlocked() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^");
        no(engine.shouldBlock(AD, PAGE, "image", true));
        no(engine.shouldBlock(AD, PAGE, "document", false));
        no(engine.shouldBlock("wss://ads.example.test/socket", PAGE, "websocket"));
        no(engine.shouldBlock("blob:https://ads.example.test/id", PAGE, "media"));
        no(engine.shouldBlock("javascript:ads.example.test", PAGE, "script"));
        no(engine.shouldBlock("data:text/plain,ads.example.test", PAGE, "image"));
        no(engine.shouldBlock("https://ads.example.test:999999/x", PAGE, "image"));
        no(engine.shouldBlock("https://ads.example.test/" + "x".repeat(8192), PAGE, "image"));
    }

    @Test public void badfilterAndUnsupportedModifiersCannotBroadenBlocks() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^$image,third-party\n||ads.example.test^$third-party,badfilter,image");
        no(engine.shouldBlock(AD, PAGE, "image"));
        equal(0, engine.blockingRuleCount);
        RuleMatcher unsupported = matcher("||ads.example.test^$redirect=noopjs\n||other.example^$removeparam=a\n/ads[0-9]+/");
        equal(0, unsupported.blockingRuleCount);
        RuleMatcher conservativeException = matcher("||ads.example.test^\n@@||ads.example.test^$unknown-option");
        no(conservativeException.shouldBlock(AD, PAGE, "image"));
    }

    @Test public void matchCaseOnlyChangesLiteralPathMatching() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test/CasePath$match-case");
        yes(engine.shouldBlock("https://ads.example.test/CasePath", PAGE, "image"));
        no(engine.shouldBlock("https://ads.example.test/casepath", PAGE, "image"));
        yes(matcher("||ads.example.test/CasePath").shouldBlock("https://ads.example.test/casepath", PAGE, "image"));
    }

    @Test public void cosmeticCssIsScopedBoundedAndHonorsExceptions() throws Exception {
        RuleMatcher engine = matcher("publisher.example##.ad-box\n##.global-ad\npublisher.example##.keep\n#@#.keep\n"
                + "publisher.example,~quiet.publisher.example##.scoped\nother.example##.other\n"
                + "publisher.example##+js(remove, ads)\npublisher.example##.ad:has-text(Ad)\npublisher.example##x{color:red}");
        String css = engine.cosmeticCss(PAGE);
        yes(css.contains(".ad-box{display:none!important;}"));
        yes(css.contains(".scoped{display:none!important;}"));
        no(css.contains("global-ad"));
        no(css.contains(".keep"));
        no(css.contains(".other"));
        no(css.contains("+js"));
        no(css.contains("has-text"));
        no(css.contains("color:red"));
        no(engine.cosmeticCss("https://quiet.publisher.example/").contains(".scoped"));
        equal("", engine.cosmeticCss("https://unrelated.example/"));
    }

    @Test public void policyToggleAndExactPageExemptionsApplyToNetworkAndCosmetics() throws Exception {
        FilterPolicy policy = new FilterPolicy(matcher("||ads.example.test^\npublisher.example##.ad-box"), true, Collections.emptySet());
        yes(policy.shouldBlock(AD, PAGE, "image", false));
        policy.setSiteExempt(PAGE, true);
        no(policy.shouldBlock(AD, PAGE, "image", false));
        equal("", policy.cosmeticCss(PAGE));
        yes(policy.shouldBlock(AD, "https://sub.publisher.example/", "image", false));
        yes(policy.shouldBlock(AD, "https://other.example/", "image", false));
        // Exempting the request host never exempts unrelated top pages.
        policy.setSiteExempt(AD, true);
        yes(policy.shouldBlock(AD, "https://other.example/", "image", false));
        policy.setSiteExempt(PAGE, false);
        yes(policy.shouldBlock(AD, PAGE, "image", false));
        policy.setEnabled(false);
        no(policy.shouldBlock(AD, PAGE, "image", false));
        equal("", policy.cosmeticCss(PAGE));
        policy.setEnabled(true);
        yes(policy.shouldBlock(AD, PAGE, "image", false));
        no(policy.shouldBlock(AD, PAGE, "image", true));
        FilterPolicy restored = new FilterPolicy(matcher("||ads.example.test^"), true, Set.of("publisher.example", "publisher.example.evil", "https://invalid.example"));
        yes(restored.isSiteExempt("https://PUBLISHER.EXAMPLE.:443/path"));
        no(restored.isSiteExempt("https://sub.publisher.example/"));
    }

    @Test public void requestClassificationNeverGuessesTypeFromExtension() {
        equal("unknown", RequestTypes.infer(Collections.emptyMap()));
        equal("image", RequestTypes.infer(Map.of("Accept", "image/avif,image/webp,*/*;q=0.8")));
        equal("unknown", RequestTypes.infer(Map.of("Accept", "text/html,application/xhtml+xml,*/*")));
        equal("script", RequestTypes.infer(Map.of("sec-fetch-dest", "script", "Accept", "*/*")));
        equal("subdocument", RequestTypes.infer(Map.of("Sec-Fetch-Dest", "iframe")));
        equal("unknown", RequestTypes.infer(Map.of("Sec-Fetch-Dest", "empty", "Accept", "image/png")));
        equal("unknown", RequestTypes.infer(Map.of("Accept", "application/json")));
    }

    @Test public void lossyLegacyIdnNormalizationCannotShareASiteExemption() throws Exception {
        equal("xn--bcher-kva.example", RuleMatcher.normalizedHost("https://bücher.example/path"));
        equal("xn--fa-hia.de", RuleMatcher.normalizedHost("https://xn--fa-hia.de/"));
        equal("", RuleMatcher.normalizedHost("https://faß.de/"));
        FilterPolicy policy = new FilterPolicy(matcher("||ads.example.test^"), true, Set.of("fass.de"));
        yes(policy.isSiteExempt("https://fass.de/"));
        no(policy.isSiteExempt("https://faß.de/"));
        no(policy.isSiteExempt("https://xn--fa-hia.de/"));
        yes(policy.shouldBlock(AD, "https://faß.de/", "image", false));
    }

    @Test public void immutableMatcherAndSettingsRemainSafeAcrossRequestWorkers() throws Exception {
        RuleMatcher engine = matcher("||ads.example.test^\n@@||ads.example.test/allowed/\npublisher.example##.ad-box");
        FilterPolicy policy = new FilterPolicy(engine, true, Collections.emptySet());
        ExecutorService workers = Executors.newFixedThreadPool(4);
        try {
            Future<?> first = workers.submit(() -> {
                for (int i = 0; i < 1000; i++) {
                    yes(engine.shouldBlock(AD, PAGE, "image"));
                    no(engine.shouldBlock("https://ads.example.test/allowed/x", PAGE, "image"));
                    policy.shouldBlock(AD, PAGE, "image", false);
                    policy.cosmeticCss(PAGE);
                }
            });
            Future<?> second = workers.submit(() -> {
                for (int i = 0; i < 500; i++) policy.setSiteExempt(PAGE, (i & 1) == 0);
                policy.setSiteExempt(PAGE, true);
            });
            Future<?> third = workers.submit(() -> {
                for (int i = 0; i < 500; i++) policy.setEnabled((i & 1) == 0);
                policy.setEnabled(true);
                policy.setSiteExempt("https://second.example/", true);
            });
            first.get(); second.get(); third.get();
            yes(policy.isEnabled());
            yes(policy.isSiteExempt(PAGE));
            yes(policy.isSiteExempt("https://second.example/"));
        } finally { workers.shutdownNow(); }
    }

    @Test public void actualBundledRulesBlockLocalFixtureAndHonorRealListException() throws Exception {
        long start = System.nanoTime();
        RuleMatcher engine = RuleMatcher.compile(suffixes(), Arrays.asList(
                new String(Files.readAllBytes(asset("easylist.txt")), StandardCharsets.UTF_8),
                new String(Files.readAllBytes(asset("ruadlist.txt")), StandardCharsets.UTF_8)));
        yes(engine.blockingRuleCount > 10000);
        String page = "http://127.0.0.1:8123/test.html";
        String blocked = "http://127.0.0.1:8123/ads/!rotator/mouse-tv-test.png";
        String allowed = "http://127.0.0.1:8123/wp-content/plugins/blockalyzer-adblock-counter/ads/!rotator/mouse-tv-test.png";
        yes(engine.shouldBlock(blocked, page, "image"));
        yes(engine.shouldBlock(blocked, page, "unknown"));
        no(engine.shouldBlock(allowed, page, "image"));
        no(engine.shouldBlock(blocked, page, "image", true));
        no(engine.shouldBlock("http://127.0.0.1:8123/ordinary-content.png", page, "image"));
        System.out.println("Bundled Java filter: " + engine.networkRuleCount + " network rules, "
                + engine.blockingRuleCount + " blocks, " + engine.cosmeticRuleCount + " scoped cosmetics; compile/test "
                + ((System.nanoTime() - start) / 1_000_000) + " ms on this host");
    }

    /** Standalone runner for source-only environments; the same @Test methods run in Gradle/JUnit. */
    public static void main(String[] args) throws Exception {
        RuleMatcherTest tests = new RuleMatcherTest();
        int count = 0;
        for (Method method : RuleMatcherTest.class.getDeclaredMethods()) {
            if (method.getAnnotation(Test.class) == null) continue;
            try { method.invoke(tests); }
            catch (InvocationTargetException e) { throw new AssertionError(method.getName(), e.getCause()); }
            System.out.println("PASS " + method.getName());
            count++;
        }
        System.out.println("Passed " + count + " filter tests");
    }
}
