package black.mouse.home.tv;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;

/** No DNS, redirects, proxies, credentials or off-device service URLs for UPnP. */
final class DlnaNetwork {
    static final class Lan {
        final NetworkInterface network;
        final Inet4Address address;
        final short prefix;
        Lan(NetworkInterface network, Inet4Address address, short prefix) {
            this.network = network; this.address = address; this.prefix = prefix;
        }
        boolean contains(InetAddress peer) {
            if (!(peer instanceof Inet4Address) || !privateAddress(peer)) return false;
            byte[] local = address.getAddress(), remote = peer.getAddress();
            int bits = prefix;
            for (int i = 0; i < 4; i++) {
                int mask = bits >= 8 ? 255 : bits <= 0 ? 0 : (255 << (8 - bits)) & 255;
                if ((local[i] & mask) != (remote[i] & mask)) return false;
                bits -= 8;
            }
            // Reject this subnet's directed broadcast and network address.
            long number = ipv4Number(remote);
            long mask = (0xffffffffL << (32 - prefix)) & 0xffffffffL;
            long host = number & ~mask;
            return host != 0 && host != (~mask & 0xffffffffL);
        }
    }

    static List<Lan> localNetworks() throws IOException {
        List<Lan> result = new ArrayList<>();
        for (NetworkInterface network : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!network.isUp() || network.isLoopback() || network.isPointToPoint()) continue;
            for (InterfaceAddress address : network.getInterfaceAddresses()) {
                if (address.getAddress() instanceof Inet4Address && privateAddress(address.getAddress())
                        && address.getNetworkPrefixLength() >= 8 && address.getNetworkPrefixLength() <= 30) {
                    result.add(new Lan(network, (Inet4Address) address.getAddress(), address.getNetworkPrefixLength()));
                    if (result.size() == 8) return result;
                }
            }
        }
        return result;
    }

    static boolean privateAddress(InetAddress address) {
        if (!(address instanceof Inet4Address)) return false;
        byte[] b = address.getAddress();
        int first = b[0] & 255, second = b[1] & 255;
        return first == 10 || first == 172 && second >= 16 && second <= 31 || first == 192 && second == 168;
    }

    static boolean isLocalPeer(InetAddress peer, List<Lan> networks) {
        for (Lan network : networks) if (network.contains(peer)) return true;
        return false;
    }

    static URI endpoint(String value, URI base, InetAddress peer) throws IOException {
        try {
            if (value == null || value.length() > 2048 || unsafeCharacters(value)) throw new URISyntaxException("", "Invalid URL");
            URI uri = base == null ? new URI(value) : base.resolve(new URI(value));
            if (!uri.isAbsolute() || uri.isOpaque() || (!"http".equalsIgnoreCase(uri.getScheme())
                    && !"https".equalsIgnoreCase(uri.getScheme())) || uri.getRawUserInfo() != null
                    || uri.getRawFragment() != null || !peer.getHostAddress().equals(uri.getHost())
                    || (uri.getPort() != -1 && (uri.getPort() < 1 || uri.getPort() > 65535))) {
                throw new URISyntaxException("", "Invalid URL");
            }
            return uri;
        } catch (IllegalArgumentException | URISyntaxException e) {
            throw new IOException("TV service address does not match its local discovery address");
        }
    }

    /** Conservative media candidates; the renderer still decides actual format support. */
    static String mediaType(URI uri) throws IOException {
        if (uri == null || !uri.isAbsolute() || uri.isOpaque() || uri.toASCIIString().length() > 4096
                || unsafeCharacters(uri.toString()) || uri.getRawUserInfo() != null || uri.getRawFragment() != null
                || (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme()))
                || uri.getHost() == null || (uri.getPort() != -1 && (uri.getPort() < 1 || uri.getPort() > 65535))) {
            throw new IOException("Use a direct HTTP or HTTPS media link without credentials");
        }
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (host.equals("localhost") || host.endsWith(".localhost") || host.equals("[::]")
                || host.equals("[::1]") || host.contains(":") || host.endsWith(".localdomain")) {
            throw new IOException("This media address is not reachable by the TV");
        }
        if (host.matches("[0-9.]+")) {
            String[] pieces = host.split("\\.", -1);
            if (pieces.length != 4) throw new IOException("Invalid media address");
            int[] values = new int[4];
            for (int i = 0; i < 4; i++) {
                if (!pieces[i].matches("0|[1-9][0-9]{0,2}")) throw new IOException("Invalid media address");
                values[i] = Integer.parseInt(pieces[i]);
                if (values[i] > 255) throw new IOException("Invalid media address");
            }
            if (values[0] == 0 || values[0] == 127 || values[0] >= 224
                    || values[0] == 169 && values[1] == 254) throw new IOException("Invalid media address");
        }
        String path = uri.getPath();
        if (path == null) throw new IOException("Use a direct media link, not a website page");
        path = path.toLowerCase(Locale.ROOT);
        if (path.endsWith(".mp4") || path.endsWith(".m4v")) return "video/mp4";
        if (path.endsWith(".webm")) return "video/webm";
        if (path.endsWith(".mkv")) return "video/x-matroska";
        if (path.endsWith(".mov")) return "video/quicktime";
        if (path.endsWith(".ts") || path.endsWith(".m2ts")) return "video/mp2t";
        if (path.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
        if (path.endsWith(".mpd")) return "application/dash+xml";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        if (path.endsWith(".m4a")) return "audio/mp4";
        if (path.endsWith(".aac")) return "audio/aac";
        if (path.endsWith(".wav")) return "audio/wav";
        if (path.endsWith(".flac")) return "audio/flac";
        if (path.endsWith(".ogg")) return "audio/ogg";
        throw new IOException("Use a direct media link, not a website page");
    }

    static boolean unsafeCharacters(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch <= 0x20 || ch == 0x7f || ch == '\\') return true;
        }
        String lower = value.toLowerCase(Locale.ROOT);
        return lower.contains("%00") || lower.contains("%0d") || lower.contains("%0a");
    }

    static final class Response {
        final int code;
        final byte[] body;
        Response(int code, byte[] body) { this.code = code; this.body = body; }
    }

    static Response request(URI address, String action, byte[] body, long deadline,
                            AtomicReference<HttpURLConnection> active) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) address.toURL().openConnection(Proxy.NO_PROXY);
        active.set(connection);
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(remaining(deadline, 1800));
            connection.setReadTimeout(remaining(deadline, 2000));
            connection.setRequestProperty("Accept", "text/xml, application/xml");
            connection.setRequestProperty("Accept-Encoding", "identity");
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                connection.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\"");
                connection.setRequestProperty("SOAPAction", "\"" + action + "\"");
                try (OutputStream output = connection.getOutputStream()) { output.write(body); }
            }
            int code = connection.getResponseCode();
            if (code >= 300 && code < 400) throw new IOException("TV service redirects are not allowed");
            long length = connection.getContentLengthLong();
            if (length > DlnaXml.MAX_BYTES) throw new IOException("TV response is too large");
            String encoding = connection.getContentEncoding();
            if (encoding != null && !encoding.equalsIgnoreCase("identity")) throw new IOException("Unsupported TV response encoding");
            InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) return new Response(code, new byte[0]);
            try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (;;) {
                    connection.setReadTimeout(remaining(deadline, 2000));
                    int read = input.read(buffer);
                    if (read < 0) break;
                    if (output.size() + read > DlnaXml.MAX_BYTES) throw new IOException("TV response is too large");
                    output.write(buffer, 0, read);
                }
                remaining(deadline, 2000);
                return new Response(code, output.toByteArray());
            }
        } finally {
            active.compareAndSet(connection, null);
            connection.disconnect();
        }
    }

    static int remaining(long deadline, int maximum) throws IOException {
        long millis = (deadline - System.nanoTime()) / 1_000_000;
        if (Thread.currentThread().isInterrupted() || millis <= 0) throw new IOException("TV request timed out or was cancelled");
        return (int) Math.max(1, Math.min(millis, maximum));
    }

    private static long ipv4Number(byte[] bytes) {
        return ((bytes[0] & 255L) << 24) | ((bytes[1] & 255L) << 16) | ((bytes[2] & 255L) << 8) | (bytes[3] & 255L);
    }
}
