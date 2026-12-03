package black.mouse.tv;

import java.net.IDN;
import java.net.URI;
import java.net.URLEncoder;
import java.text.Normalizer;
import java.util.Locale;

/** Resolves ordinary search text without accepting executable or local schemes. */
public final class SearchInput {
    private SearchInput() {}

    public static String resolve(String input) {
        String value = input == null ? "" : input.trim();
        if (value.isEmpty()) return "";
        if (value.length() > 4096) throw new IllegalArgumentException("Input is too long");
        for (int i = 0; i < value.length(); i++) {
            if (Character.isISOControl(value.charAt(i))) throw new IllegalArgumentException("Invalid control character");
        }
        if (value.matches("(?i)^https?://.*")) return requireWebUrl(value);
        // Other explicit schemes cannot be executed through the address field.
        if (value.matches("(?i)^[a-z][a-z0-9+.-]*:.*") && !value.matches("^[^:/]+:[0-9]{1,5}(/.*)?$")) {
            throw new IllegalArgumentException("Only HTTP and HTTPS addresses are supported");
        }
        if (!value.matches(".*\\s.*")) {
            String authority = value.split("[/?#]", 2)[0];
            if (authority.contains(".") || authority.equalsIgnoreCase("localhost")
                    || authority.startsWith("localhost:") || authority.startsWith("[")) {
                return requireWebUrl("https://" + value);
            }
        }
        try { return "https://duckduckgo.com/?q=" + URLEncoder.encode(value, "UTF-8"); }
        catch (java.io.UnsupportedEncodingException impossible) { throw new AssertionError(impossible); }
    }

    public static String requireWebUrl(String input) {
        if (input == null || input.length() > 8192) throw new IllegalArgumentException("Invalid address");
        try {
            URI uri = new URI(input);
            String scheme = uri.getScheme();
            if (!("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                    || uri.getRawUserInfo() != null || uri.getRawAuthority() == null) {
                throw new IllegalArgumentException("Only HTTP and HTTPS addresses are supported");
            }
            String host = uri.getHost();
            if (host == null) {
                // URI.getHost does not accept Unicode names; normalize only the
                // authority, keeping the original path/query/fragment intact.
                String authority = uri.getRawAuthority();
                if (authority.contains("@") || authority.contains("%") || authority.contains(":")) {
                    throw new IllegalArgumentException("Invalid host");
                }
                String ascii = IDN.toASCII(authority, IDN.USE_STD3_ASCII_RULES);
                String original = Normalizer.normalize(authority, Normalizer.Form.NFC);
                String roundTrip = Normalizer.normalize(IDN.toUnicode(ascii), Normalizer.Form.NFC);
                // Android's java.net.IDN uses legacy IDNA mappings. A lossy
                // mapping such as faß.de -> fass.de navigates a different site.
                // Accept only a reversible host; explicit ASCII punycode can
                // still be entered and is passed to WebView unchanged.
                if (!original.equalsIgnoreCase(roundTrip)) {
                    throw new IllegalArgumentException("Host cannot be normalized without changing its identity");
                }
                uri = new URI(scheme.toLowerCase(Locale.ROOT) + "://" + ascii
                        + (uri.getRawPath() == null ? "" : uri.getRawPath())
                        + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery())
                        + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment()));
                host = uri.getHost();
            }
            if (host == null || host.isEmpty() || uri.getPort() > 65535 || uri.getPort() == 0) {
                throw new IllegalArgumentException("Invalid host or port");
            }
            return uri.toASCIIString();
        } catch (java.net.URISyntaxException error) {
            throw new IllegalArgumentException("Invalid address", error);
        }
    }
}
