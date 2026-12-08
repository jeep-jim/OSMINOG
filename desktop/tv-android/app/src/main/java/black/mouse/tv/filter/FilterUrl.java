package black.mouse.tv.filter;

import java.net.IDN;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Locale;

/** Strict HTTP(S) URL view. Invalid, opaque and credential-bearing URLs fail open. */
final class FilterUrl {
    static final int MAX_URL = 8192;
    final String host;
    final String href;
    final String tail;
    final String lowerHref;
    final String lowerTail;

    private FilterUrl(String host, String href, String tail) {
        this.host = host;
        this.href = href;
        this.tail = tail;
        this.lowerHref = href.toLowerCase(Locale.ROOT);
        this.lowerTail = tail.toLowerCase(Locale.ROOT);
    }

    static FilterUrl parse(String input) {
        if (input == null || input.isEmpty() || input.length() > MAX_URL) return null;
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c <= ' ' || c == 127 || c == '\\') return null;
        }
        try {
            URI uri = new URI(input).normalize();
            String scheme = uri.getScheme();
            if (scheme == null) return null;
            scheme = scheme.toLowerCase(Locale.ROOT);
            if (!scheme.equals("https") && !scheme.equals("http")) return null;
            String authority = uri.getRawAuthority();
            if (authority == null || authority.isEmpty() || authority.indexOf('@') >= 0
                    || authority.indexOf('%') >= 0) return null;
            String host;
            String portText = "";
            boolean ipv6 = authority.startsWith("[");
            if (ipv6) {
                int end = authority.indexOf(']');
                if (end < 0 || uri.getHost() == null) return null;
                host = authority.substring(1, end).toLowerCase(Locale.ROOT);
                if (end + 1 < authority.length()) {
                    if (authority.charAt(end + 1) != ':') return null;
                    portText = authority.substring(end + 2);
                    if (portText.isEmpty()) return null;
                }
            } else {
                int colon = authority.lastIndexOf(':');
                if (colon >= 0) {
                    portText = authority.substring(colon + 1);
                    if (portText.isEmpty()) return null;
                    authority = authority.substring(0, colon);
                }
                host = hostname(authority);
                if (host.isEmpty()) return null;
            }
            int port = -1;
            if (!portText.isEmpty()) {
                for (int i = 0; i < portText.length(); i++) {
                    if (portText.charAt(i) < '0' || portText.charAt(i) > '9') return null;
                }
                port = Integer.parseInt(portText);
                if (port < 0 || port > 65535) return null;
                if ((scheme.equals("http") && port == 80) || (scheme.equals("https") && port == 443)) port = -1;
            }
            String path = uri.getRawPath();
            if (path == null || path.isEmpty()) path = "/";
            if (!path.startsWith("/")) return null;
            String query = uri.getRawQuery();
            String hostPort = (ipv6 ? "[" + host + "]" : host) + (port < 0 ? "" : ":" + port);
            String tail = hostPort + ascii(path) + (query == null ? "" : "?" + ascii(query));
            return new FilterUrl(host, scheme + "://" + tail, tail);
        } catch (IllegalArgumentException | java.net.URISyntaxException e) {
            return null;
        }
    }

    static String hostname(String raw) {
        if (raw == null || raw.isEmpty() || raw.length() > 253) return "";
        try {
            String host = raw.toLowerCase(Locale.ROOT);
            if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
            String original = Normalizer.normalize(host, Normalizer.Form.NFC);
            host = IDN.toASCII(original, IDN.USE_STD3_ASCII_RULES).toLowerCase(Locale.ROOT);
            // Java's IDNA2003 can map distinct modern browser hosts (e.g. ß -> ss)
            // together. Do not let a site's exemption cross such a mapping.
            boolean nonAscii = false;
            for (int i = 0; i < original.length(); i++) if (original.charAt(i) > 127) { nonAscii = true; break; }
            if (nonAscii && !original.equals(Normalizer.normalize(IDN.toUnicode(host).toLowerCase(Locale.ROOT), Normalizer.Form.NFC))) return "";
            if (host.isEmpty() || host.length() > 253) return "";
            String[] labels = host.split("\\.", -1);
            for (String label : labels) {
                if (label.isEmpty() || label.length() > 63 || label.startsWith("-") || label.endsWith("-")) return "";
                for (int i = 0; i < label.length(); i++) {
                    char c = label.charAt(i);
                    if (!(c >= 'a' && c <= 'z') && !(c >= '0' && c <= '9') && c != '-') return "";
                }
            }
            return host;
        } catch (IllegalArgumentException e) {
            return "";
        }
    }

    static boolean sameOrSubdomain(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    private static String ascii(String value) {
        StringBuilder result = new StringBuilder(value.length());
        for (int i = 0; i < value.length();) {
            int cp = value.codePointAt(i);
            i += Character.charCount(cp);
            if (cp < 128) result.append((char) cp);
            else for (byte b : new String(Character.toChars(cp)).getBytes(StandardCharsets.UTF_8)) {
                int unsigned = b & 255;
                result.append('%').append("0123456789ABCDEF".charAt(unsigned >>> 4))
                        .append("0123456789ABCDEF".charAt(unsigned & 15));
            }
        }
        return result.toString();
    }
}
