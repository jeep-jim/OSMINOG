package black.mouse.tv.filter;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Immutable native port of Mouse's bounded ABP network-rule subset.
 * No rule-supplied regex, JavaScript, response rewriting, or network access.
 * WebView exposes only the top page here, not a trustworthy frame initiator.
 */
public final class RuleMatcher {
    private static final int TOKEN_SIZE = 5;
    private static final int MAX_RULE = 1024;
    private static final int DOCUMENT = 1 << 11;
    private static final int MAX_CSS_CHARS = 48 * 1024;
    private final PublicSuffixes suffixes;
    private final RuleIndex blocks;
    private final RuleIndex allows;
    private final RuleIndex documents;
    private final RuleIndex cosmeticAllows;
    private final Map<String, List<CosmeticRule>> cosmeticRules;
    private final List<CosmeticRule> globalCosmeticExceptions;
    public final int networkRuleCount;
    public final int blockingRuleCount;
    public final int cosmeticRuleCount;

    private RuleMatcher(PublicSuffixes suffixes, Map<String, Rule> rules, Set<String> disabled,
            List<Rule> cosmeticAllows, List<CosmeticRule> cosmetics) {
        this.suffixes = suffixes;
        RuleIndex blockIndex = new RuleIndex(), allowIndex = new RuleIndex(), documentIndex = new RuleIndex();
        int count = 0, blockCount = 0;
        for (Map.Entry<String, Rule> entry : rules.entrySet()) {
            if (disabled.contains(entry.getKey())) continue;
            Rule rule = entry.getValue();
            (rule.document ? documentIndex : rule.exception ? allowIndex : blockIndex).add(rule);
            count++;
            if (!rule.exception) blockCount++;
        }
        this.blocks = blockIndex.freeze();
        this.allows = allowIndex.freeze();
        this.documents = documentIndex.freeze();
        RuleIndex cosmeticAllowIndex = new RuleIndex();
        for (Rule rule : cosmeticAllows) cosmeticAllowIndex.add(rule);
        this.cosmeticAllows = cosmeticAllowIndex.freeze();
        Map<String, List<CosmeticRule>> byDomain = new HashMap<>();
        List<CosmeticRule> globalExceptions = new ArrayList<>();
        int cosmeticCount = 0;
        for (CosmeticRule rule : cosmetics) {
            if (rule.includeDomains.length == 0) {
                if (rule.exception) globalExceptions.add(rule);
                continue; // Generic hiding is deliberately outside the TV MVP.
            }
            for (String domain : rule.includeDomains) {
                byDomain.computeIfAbsent(domain, key -> new ArrayList<>()).add(rule);
            }
            cosmeticCount++;
        }
        byDomain.replaceAll((key, value) -> Collections.unmodifiableList(value));
        this.cosmeticRules = Collections.unmodifiableMap(byDomain);
        this.globalCosmeticExceptions = Collections.unmodifiableList(globalExceptions);
        this.networkRuleCount = count;
        this.blockingRuleCount = blockCount;
        this.cosmeticRuleCount = cosmeticCount;
    }

    public static RuleMatcher compile(PublicSuffixes suffixes, List<String> subscriptions) throws IOException {
        if (suffixes == null || subscriptions == null) throw new IllegalArgumentException("Missing filter inputs");
        Map<String, Rule> rules = new LinkedHashMap<>();
        Set<String> disabled = new HashSet<>();
        List<Rule> cosmeticAllows = new ArrayList<>();
        List<CosmeticRule> cosmetics = new ArrayList<>();
        for (String text : subscriptions) {
            try (BufferedReader reader = new BufferedReader(new StringReader(text))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    Rule rule = parseRule(line);
                    if (rule != null) {
                        if (rule.badfilter) disabled.add(rule.canonical);
                        else rules.put(rule.canonical, rule);
                    }
                    CosmeticRule cosmetic = CosmeticRule.parse(line);
                    if (cosmetic != null) cosmetics.add(cosmetic);
                    Rule allow = parseCosmeticAllow(line);
                    if (allow != null && !allow.badfilter) cosmeticAllows.add(allow);
                }
            }
        }
        return new RuleMatcher(suffixes, rules, disabled, cosmeticAllows, cosmetics);
    }

    /** Unknown resource type is deliberately distinct from ABP's explicit "other". */
    public boolean shouldBlock(String requestUrl, String pageUrl, String resourceType, boolean mainFrame) {
        int type = typeMask(resourceType);
        if (mainFrame || type == DOCUMENT) return false;
        FilterUrl url = FilterUrl.parse(requestUrl);
        if (url == null) return false;
        FilterUrl source = FilterUrl.parse(pageUrl);
        Boolean thirdParty = source == null ? null
                : !suffixes.registrableDomain(url.host).equals(suffixes.registrableDomain(source.host));
        Context context = new Context(url, source == null ? "" : source.host, type, thirdParty);
        return blocks.matches(context) && !allows.matches(context) && !documentAllows(source);
    }

    public boolean shouldBlock(String requestUrl, String pageUrl, String resourceType) {
        return shouldBlock(requestUrl, pageUrl, resourceType, false);
    }

    /** Only ordinary, domain-scoped CSS hiding; bounded output and exact selector exceptions. */
    public String cosmeticCss(String pageUrl) {
        FilterUrl page = FilterUrl.parse(pageUrl);
        if (page == null || documentAllows(page)
                || cosmeticAllows.matches(new Context(page, page.host, DOCUMENT, false))) return "";
        Set<String> selectors = new LinkedHashSet<>(), exceptions = new HashSet<>();
        for (CosmeticRule rule : globalCosmeticExceptions) {
            if (rule.applies(page.host)) exceptions.add(rule.selector);
        }
        for (String host = page.host; !host.isEmpty();) {
            List<CosmeticRule> bucket = cosmeticRules.get(host);
            if (bucket != null) for (CosmeticRule rule : bucket) {
                if (rule.applies(page.host)) (rule.exception ? exceptions : selectors).add(rule.selector);
            }
            int dot = host.indexOf('.');
            if (dot < 0) break;
            host = host.substring(dot + 1);
        }
        selectors.removeAll(exceptions);
        StringBuilder css = new StringBuilder();
        for (String selector : selectors) {
            String declaration = selector + "{display:none!important;}\n";
            if (css.length() + declaration.length() > MAX_CSS_CHARS) break;
            // Separate declarations: an unsupported selector cannot invalidate other rules.
            css.append(declaration);
        }
        return css.toString();
    }

    public static String normalizedHost(String pageUrl) {
        FilterUrl url = FilterUrl.parse(pageUrl);
        return url == null ? "" : url.host;
    }

    private boolean documentAllows(FilterUrl page) {
        return page != null && documents.matches(new Context(page, page.host, DOCUMENT, false));
    }

    private static int typeMask(String raw) {
        if (raw == null) return 0;
        switch (raw.toLowerCase(Locale.ROOT)) {
            case "script": return 1;
            case "image": return 1 << 1;
            case "stylesheet": return 1 << 2;
            case "object": return 1 << 3;
            case "xmlhttprequest": case "xhr": return 1 << 4;
            case "subdocument": case "subframe": return 1 << 5;
            case "media": return 1 << 6;
            case "font": return 1 << 7;
            case "websocket": return 1 << 8;
            case "ping": return 1 << 9;
            case "other": return 1 << 10;
            case "document": case "mainframe": return DOCUMENT;
            default: return 0;
        }
    }

    private static boolean isCosmeticOption(String option) {
        return option.equals("elemhide") || option.equals("generichide") || option.equals("specifichide")
                || option.equals("ehide") || option.equals("ghide") || option.equals("shide");
    }

    private static Rule parseCosmeticAllow(String input) {
        String line = input.trim();
        if (!line.startsWith("@@")) return null;
        int dollar = line.indexOf('$');
        if (dollar < 0) return null;
        boolean relevant = false;
        List<String> options = new ArrayList<>();
        for (String option : line.substring(dollar + 1).split(",", -1)) {
            String lower = option.toLowerCase(Locale.ROOT);
            if (lower.equals("elemhide") || lower.equals("ehide")
                    || lower.equals("specifichide") || lower.equals("shide")) relevant = true;
            else if (!isCosmeticOption(lower) && !lower.equals("document")) options.add(option);
        }
        if (!relevant) return null;
        options.add("document");
        return parseRule(line.substring(0, dollar) + "$" + String.join(",", options));
    }

    private static Rule parseRule(String input) {
        String line = input.trim();
        if (line.isEmpty() || line.length() > MAX_RULE || line.charAt(0) == '!'
                || line.charAt(0) == '[' || line.indexOf('#') >= 0) return null;
        for (int i = 0; i < line.length(); i++) if (Character.isWhitespace(line.charAt(i))) return null;
        boolean exception = line.startsWith("@@");
        if (exception) line = line.substring(2);
        int dollar = line.indexOf('$');
        String originalPattern = dollar < 0 ? line : line.substring(0, dollar);
        String optionText = dollar < 0 ? "" : line.substring(dollar + 1);
        if (originalPattern.isEmpty() || optionText.indexOf('$') >= 0 || originalPattern.indexOf('\\') >= 0
                || (originalPattern.startsWith("/") && originalPattern.endsWith("/"))) return null;
        String[] options = optionText.isEmpty() ? new String[0] : optionText.split(",", -1);
        boolean cosmetic = false, document = false;
        List<String> canonicalOptions = new ArrayList<>();
        for (String option : options) {
            String lower = option.toLowerCase(Locale.ROOT);
            if (isCosmeticOption(lower)) cosmetic = true;
            if (lower.equals("document")) document = true;
            if (!lower.equals("badfilter")) canonicalOptions.add(option);
        }
        if (exception && cosmetic && !document) return null;
        Collections.sort(canonicalOptions);
        String canonical = (exception ? "@@" : "") + originalPattern
                + (canonicalOptions.isEmpty() ? "" : "$" + String.join(",", canonicalOptions));
        int includeTypes = 0, excludeTypes = 0;
        List<String> includeDomains = new ArrayList<>(), excludeDomains = new ArrayList<>();
        Boolean thirdParty = null;
        boolean matchCase = false, badfilter = false, hasDomainOption = false;
        for (String raw : options) {
            String option = raw.toLowerCase(Locale.ROOT);
            if (exception && isCosmeticOption(option)) continue;
            if (option.equals("badfilter")) { badfilter = true; continue; }
            if (option.equals("match-case")) { matchCase = true; continue; }
            if (option.equals("third-party") || option.equals("~third-party")) {
                if (thirdParty != null) return null;
                thirdParty = option.equals("third-party");
                continue;
            }
            if (option.startsWith("domain=")) {
                if (hasDomainOption) return null;
                hasDomainOption = true;
                List<String> positive = new ArrayList<>(), negative = new ArrayList<>();
                boolean invalid = false;
                for (String domain : raw.substring(7).split("\\|", -1)) {
                    boolean excluded = domain.startsWith("~");
                    String host = FilterUrl.hostname(excluded ? domain.substring(1) : domain);
                    if (host.isEmpty()) { invalid = true; break; }
                    (excluded ? negative : positive).add(host);
                }
                if (invalid) {
                    if (exception) continue; // Exceptions may become more permissive, never blocks.
                    return null;
                }
                includeDomains.addAll(positive);
                excludeDomains.addAll(negative);
                continue;
            }
            boolean negative = option.startsWith("~");
            String typeName = negative ? option.substring(1) : option;
            int type = typeMask(typeName);
            // Only standard list spellings, not aliases used by our request API.
            if (type == 0 || typeName.equals("xhr") || typeName.equals("subframe") || typeName.equals("mainframe")) {
                if (exception) continue;
                return null;
            }
            if (type == DOCUMENT && !negative && !exception) return null;
            if (negative) excludeTypes |= type;
            else includeTypes |= type;
        }
        if (document && (includeTypes != DOCUMENT || excludeTypes != 0)) return null;
        String pattern = originalPattern;
        boolean domainAnchor = pattern.startsWith("||"), leftAnchor = !domainAnchor && pattern.startsWith("|");
        if (domainAnchor) pattern = pattern.substring(2);
        else if (leftAnchor) pattern = pattern.substring(1);
        boolean rightAnchor = pattern.endsWith("|");
        if (rightAnchor) pattern = pattern.substring(0, pattern.length() - 1);
        if (pattern.isEmpty()) return null;
        int stars = 0;
        for (int i = 0; i < pattern.length(); i++) {
            char c = pattern.charAt(i);
            if (c < 33 || c > 126 || c == '|') return null;
            if (c == '*' && ++stars > 12) return null;
        }
        String hostKey = "";
        if (domainAnchor) {
            int end = 0;
            while (end < pattern.length() && isHostChar(pattern.charAt(end))) end++;
            if (end > 0 && (end == pattern.length() || "^/:?".indexOf(pattern.charAt(end)) >= 0)) {
                hostKey = FilterUrl.hostname(pattern.substring(0, end));
            }
        }
        String token = hostKey.isEmpty() ? longestToken(pattern) : "";
        if (hostKey.isEmpty() && token.isEmpty()) return null;
        return new Rule(exception, canonical, matchCase ? pattern : pattern.toLowerCase(Locale.ROOT),
                includeTypes, excludeTypes, includeDomains.toArray(new String[0]), excludeDomains.toArray(new String[0]),
                thirdParty, matchCase, document, badfilter, domainAnchor, leftAnchor, rightAnchor, hostKey, token);
    }

    private static boolean isHostChar(char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-';
    }

    private static boolean isTokenChar(char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
                || c == '%' || c == '_' || c == '-';
    }

    private static String longestToken(String pattern) {
        int start = 0, bestStart = 0, bestLength = 0;
        for (int i = 0; i <= pattern.length(); i++) {
            if (i == pattern.length() || !isTokenChar(pattern.charAt(i))) {
                if (i - start > bestLength) { bestStart = start; bestLength = i - start; }
                start = i + 1;
            }
        }
        return bestLength < TOKEN_SIZE ? "" : pattern.substring(bestStart, bestStart + TOKEN_SIZE).toLowerCase(Locale.ROOT);
    }

    private static boolean separator(char c) {
        return !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
                || c == '_' || c == '.' || c == '%' || c == '-');
    }

    /** Bounded literal glob; list text is never compiled as a regex. */
    private static boolean glob(String pattern, String value, int start) {
        int p = 0, v = start, star = -1, retry = -1;
        while (v < value.length()) {
            char pc = p < pattern.length() ? pattern.charAt(p) : 0;
            if (pc == '*') { star = p++; retry = v; }
            else if (pc == value.charAt(v) || (pc == '^' && separator(value.charAt(v)))) { p++; v++; }
            else if (star >= 0) { p = star + 1; v = ++retry; }
            else return false;
        }
        while (p < pattern.length() && (pattern.charAt(p) == '*' || pattern.charAt(p) == '^')) p++;
        return p == pattern.length();
    }

    private static final class Context {
        final FilterUrl url;
        final String sourceHost;
        final int type;
        final Boolean thirdParty;
        Context(FilterUrl url, String sourceHost, int type, Boolean thirdParty) {
            this.url = url; this.sourceHost = sourceHost; this.type = type; this.thirdParty = thirdParty;
        }
    }

    private static final class Rule {
        final boolean exception, matchCase, document, badfilter, domainAnchor;
        final String canonical, globPattern, hostKey, token;
        final int includeTypes, excludeTypes;
        final String[] includeDomains, excludeDomains;
        final Boolean thirdParty;
        Rule(boolean exception, String canonical, String pattern, int includeTypes, int excludeTypes,
                String[] includeDomains, String[] excludeDomains, Boolean thirdParty, boolean matchCase,
                boolean document, boolean badfilter, boolean domainAnchor, boolean leftAnchor,
                boolean rightAnchor, String hostKey, String token) {
            this.exception = exception; this.canonical = canonical;
            this.includeTypes = includeTypes; this.excludeTypes = excludeTypes;
            this.includeDomains = includeDomains; this.excludeDomains = excludeDomains;
            this.thirdParty = thirdParty; this.matchCase = matchCase; this.document = document;
            this.badfilter = badfilter; this.domainAnchor = domainAnchor;
            this.hostKey = hostKey; this.token = token;
            this.globPattern = (domainAnchor || leftAnchor ? "" : "*") + pattern + (rightAnchor ? "" : "*");
        }
        boolean matches(Context context) {
            if (context.type == 0) {
                if (!exception && (includeTypes != 0 || excludeTypes != 0)) return false;
                // With unknown type, an exception can only make blocking less aggressive.
            } else if ((includeTypes != 0 && (includeTypes & context.type) == 0)
                    || (excludeTypes & context.type) != 0) return false;
            if (thirdParty != null && !thirdParty.equals(context.thirdParty)) return false;
            if (includeDomains.length != 0 || excludeDomains.length != 0) {
                if (context.sourceHost.isEmpty()) return false;
                for (String domain : excludeDomains) if (FilterUrl.sameOrSubdomain(context.sourceHost, domain)) return false;
                if (includeDomains.length != 0) {
                    boolean included = false;
                    for (String domain : includeDomains) if (FilterUrl.sameOrSubdomain(context.sourceHost, domain)) { included = true; break; }
                    if (!included) return false;
                }
            }
            if (!domainAnchor) return glob(globPattern, matchCase ? context.url.href : context.url.lowerHref, 0);
            String subject = matchCase ? context.url.tail : context.url.lowerTail;
            if (glob(globPattern, subject, 0)) return true;
            for (int dot = context.url.host.indexOf('.'); dot >= 0; dot = context.url.host.indexOf('.', dot + 1)) {
                if (glob(globPattern, subject, dot + 1)) return true;
            }
            return false;
        }
    }

    private static final class RuleIndex {
        private Map<String, List<Rule>> hosts = new HashMap<>(), tokens = new HashMap<>();
        void add(Rule rule) {
            Map<String, List<Rule>> index = rule.hostKey.isEmpty() ? tokens : hosts;
            String key = rule.hostKey.isEmpty() ? rule.token : rule.hostKey;
            index.computeIfAbsent(key, ignored -> new ArrayList<>()).add(rule);
        }
        RuleIndex freeze() {
            hosts.replaceAll((key, value) -> Collections.unmodifiableList(value));
            tokens.replaceAll((key, value) -> Collections.unmodifiableList(value));
            hosts = Collections.unmodifiableMap(hosts);
            tokens = Collections.unmodifiableMap(tokens);
            return this;
        }
        boolean matches(Context context) {
            for (String host = context.url.host; !host.isEmpty();) {
                if (matchesBucket(hosts.get(host), context)) return true;
                int dot = host.indexOf('.');
                if (dot < 0) break;
                host = host.substring(dot + 1);
            }
            Set<String> seen = new HashSet<>();
            String value = context.url.lowerHref;
            for (int i = 0; i <= value.length() - TOKEN_SIZE; i++) {
                String token = value.substring(i, i + TOKEN_SIZE);
                if (seen.add(token) && matchesBucket(tokens.get(token), context)) return true;
            }
            return false;
        }
        private static boolean matchesBucket(List<Rule> bucket, Context context) {
            if (bucket != null) for (Rule rule : bucket) if (rule.matches(context)) return true;
            return false;
        }
    }

    private static final class CosmeticRule {
        final boolean exception;
        final String[] includeDomains, excludeDomains;
        final String selector;
        CosmeticRule(boolean exception, String[] include, String[] exclude, String selector) {
            this.exception = exception; this.includeDomains = include; this.excludeDomains = exclude; this.selector = selector;
        }
        boolean applies(String host) {
            for (String excluded : excludeDomains) if (FilterUrl.sameOrSubdomain(host, excluded)) return false;
            return true; // Included host already matched by suffix index, or this is a generic exception.
        }
        static CosmeticRule parse(String input) {
            String line = input.trim();
            if (line.isEmpty() || line.length() > MAX_RULE || line.startsWith("!")) return null;
            int marker = line.indexOf("#@#");
            boolean exception = marker >= 0;
            if (!exception) marker = line.indexOf("##");
            if (marker < 0) return null;
            String domains = line.substring(0, marker);
            String selector = line.substring(marker + (exception ? 3 : 2)).trim();
            if (selector.isEmpty() || selector.indexOf('{') >= 0 || selector.indexOf('}') >= 0
                    || selector.indexOf('<') >= 0 || selector.contains("/*") || selector.contains("*/")
                    || selector.startsWith("+js(") || selector.contains(":-abp-") || selector.contains(":has-text(")
                    || selector.contains(":contains(") || selector.contains(":xpath(") || selector.contains(":matches-")
                    || selector.contains(":remove(") || selector.contains(":style(") || selector.contains(":upward(")) return null;
            for (int i = 0; i < selector.length(); i++) if (selector.charAt(i) < 32 || selector.charAt(i) == 127) return null;
            List<String> positive = new ArrayList<>(), negative = new ArrayList<>();
            if (!domains.isEmpty()) for (String domain : domains.split(",", -1)) {
                boolean excluded = domain.startsWith("~");
                String host = FilterUrl.hostname(excluded ? domain.substring(1) : domain);
                if (host.isEmpty()) return null;
                (excluded ? negative : positive).add(host);
            }
            if (!exception && positive.isEmpty()) return null;
            return new CosmeticRule(exception, positive.toArray(new String[0]), negative.toArray(new String[0]), selector);
        }
    }
}
