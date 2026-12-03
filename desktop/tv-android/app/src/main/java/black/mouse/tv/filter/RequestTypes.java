package black.mouse.tv.filter;

import java.util.Locale;
import java.util.Map;

/** Conservative request classification: URL extensions alone are not reliable WebView evidence. */
final class RequestTypes {
    private RequestTypes() {}

    static String infer(Map<String, String> headers) {
        String destination = header(headers, "Sec-Fetch-Dest").trim().toLowerCase(Locale.ROOT);
        switch (destination) {
            case "script": case "worker": case "sharedworker": case "serviceworker": return "script";
            case "image": return "image";
            case "style": return "stylesheet";
            case "font": return "font";
            case "audio": case "video": case "track": return "media";
            case "iframe": case "frame": return "subdocument";
            case "object": case "embed": return "object";
            case "document": return "document";
            case "empty": return "unknown"; // fetch/XHR type cannot safely be inferred from its URL or Accept.
            default: break;
        }
        if (!destination.isEmpty()) return "unknown";
        String accept = header(headers, "Accept").trim().toLowerCase(Locale.ROOT);
        if (accept.contains("text/html") || accept.contains("application/xhtml")) return "unknown";
        if (accept.startsWith("image/")) return "image";
        if (accept.startsWith("text/css")) return "stylesheet";
        if (accept.startsWith("audio/") || accept.startsWith("video/")) return "media";
        if (accept.startsWith("font/") || accept.startsWith("application/font-") || accept.startsWith("application/vnd.ms-fontobject")) return "font";
        if (accept.startsWith("text/javascript") || accept.startsWith("application/javascript")) return "script";
        return "unknown";
    }

    private static String header(Map<String, String> headers, String name) {
        if (headers == null) return "";
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (name.equalsIgnoreCase(entry.getKey())) return entry.getValue() == null ? "" : entry.getValue();
        }
        return "";
    }
}
