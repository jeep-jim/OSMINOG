package black.mouse.tv.filter;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Immutable ICANN + PRIVATE public suffix rules from the bundled tldts snapshot. */
public final class PublicSuffixes {
    private final Set<String> exact;
    private final Set<String> wildcard;
    private final Set<String> exceptions;

    private PublicSuffixes(Set<String> exact, Set<String> wildcard, Set<String> exceptions) {
        this.exact = Collections.unmodifiableSet(exact);
        this.wildcard = Collections.unmodifiableSet(wildcard);
        this.exceptions = Collections.unmodifiableSet(exceptions);
    }

    public static PublicSuffixes read(Reader source) throws IOException {
        Set<String> exact = new HashSet<>(), wildcard = new HashSet<>(), exceptions = new HashSet<>();
        BufferedReader reader = new BufferedReader(source);
        String line;
        while ((line = reader.readLine()) != null) {
            line = line.trim();
            if (line.isEmpty() || line.startsWith("//")) continue;
            if (line.startsWith("!")) exceptions.add(line.substring(1));
            else if (line.startsWith("*.")) wildcard.add(line.substring(2));
            else exact.add(line);
        }
        if (!exact.contains("com") || !exact.contains("co.uk") || !exact.contains("github.io")
                || !wildcard.contains("ck") || !exceptions.contains("www.ck")) {
            throw new IOException("Incomplete public suffix snapshot");
        }
        return new PublicSuffixes(exact, wildcard, exceptions);
    }

    /** Host must already be normalized. IP addresses and single labels are their own sites. */
    public String registrableDomain(String host) {
        if (host.isEmpty() || host.indexOf(':') >= 0 || isIpv4(host)) return host;
        String[] labels = host.split("\\.");
        int suffixLabels = 1;
        for (int i = 0; i < labels.length; i++) {
            String suffix = join(labels, i);
            int length = labels.length - i;
            if (exceptions.contains(suffix)) return join(labels, Math.max(0, i));
            if (exact.contains(suffix)) suffixLabels = Math.max(suffixLabels, length);
            if (i > 0 && wildcard.contains(suffix)) suffixLabels = Math.max(suffixLabels, length + 1);
        }
        return join(labels, Math.max(0, labels.length - suffixLabels - 1));
    }

    private static String join(String[] labels, int from) {
        StringBuilder value = new StringBuilder();
        for (int i = from; i < labels.length; i++) {
            if (i > from) value.append('.');
            value.append(labels[i]);
        }
        return value.toString();
    }

    private static boolean isIpv4(String host) {
        boolean dot = false;
        for (int i = 0; i < host.length(); i++) {
            char c = host.charAt(i);
            if (c == '.') dot = true;
            else if (c < '0' || c > '9') return false;
        }
        return dot;
    }
}
