package black.mouse.tv.filter;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Thread-safe live policy; request workers see a complete immutable settings snapshot. */
public final class FilterPolicy {
    private final RuleMatcher matcher;
    private volatile Settings settings;

    public FilterPolicy(RuleMatcher matcher, boolean enabled, Set<String> exemptHosts) {
        this.matcher = matcher;
        Set<String> checked = new HashSet<>();
        if (exemptHosts != null) for (String host : exemptHosts) {
            if (host == null || checked.size() >= 500) continue;
            String normalized = RuleMatcher.normalizedHost("https://" + (host.indexOf(':') >= 0 ? "[" + host + "]" : host) + "/");
            if (!normalized.isEmpty() && normalized.equals(host)) checked.add(host);
        }
        this.settings = new Settings(enabled, checked);
    }

    public boolean isEnabled() { return settings.enabled; }

    public synchronized void setEnabled(boolean enabled) {
        Settings previous = settings;
        settings = new Settings(enabled, previous.exemptHosts);
    }

    public boolean isSiteExempt(String pageUrl) {
        String host = RuleMatcher.normalizedHost(pageUrl);
        return !host.isEmpty() && settings.exemptHosts.contains(host);
    }

    /** Exemptions belong to the exact top-page host, never the subresource host. */
    public synchronized void setSiteExempt(String pageUrl, boolean exempt) {
        String host = RuleMatcher.normalizedHost(pageUrl);
        if (host.isEmpty()) return;
        Settings previous = settings;
        Set<String> hosts = new HashSet<>(previous.exemptHosts);
        if (exempt) {
            if (hosts.size() >= 500 && !hosts.contains(host)) return;
            hosts.add(host);
        } else hosts.remove(host);
        settings = new Settings(previous.enabled, hosts);
    }

    public boolean shouldBlock(String requestUrl, String pageUrl, String resourceType, boolean mainFrame) {
        Settings current = settings;
        if (!current.enabled || mainFrame || current.exemptHosts.contains(RuleMatcher.normalizedHost(pageUrl))) return false;
        return matcher.shouldBlock(requestUrl, pageUrl, resourceType, false);
    }

    public String cosmeticCss(String pageUrl) {
        Settings current = settings;
        if (!current.enabled || current.exemptHosts.contains(RuleMatcher.normalizedHost(pageUrl))) return "";
        return matcher.cosmeticCss(pageUrl);
    }

    Settings snapshot() { return settings; }

    static final class Settings {
        final boolean enabled;
        final Set<String> exemptHosts;
        Settings(boolean enabled, Set<String> exemptHosts) {
            this.enabled = enabled;
            this.exemptHosts = Collections.unmodifiableSet(new HashSet<>(exemptHosts));
        }
    }
}
