package black.mouse.home.tv;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.Inet4Address;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.URI;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Standalone JVM UDP SSDP + HTTP/SOAP fixture; not Android or physical Hisense acceptance. */
public final class DlnaControllerFixture {
    private static final String AV = "urn:schemas-upnp-org:service:AVTransport:1";
    private static final String SOAP = "http://schemas.xmlsoap.org/soap/envelope/";
    private static int assertions;

    public static void main(String[] args) throws Exception {
        InetAddress fixtureAddress = InetAddress.getByName("127.0.0.1");
        check(!DlnaNetwork.privateAddress(fixtureAddress), "Production LAN policy rejects loopback");
        DlnaNetwork.Lan privateLan = new DlnaNetwork.Lan(null, (Inet4Address) InetAddress.getByName("192.168.42.5"), (short) 24);
        check(privateLan.contains(InetAddress.getByName("192.168.42.6")), "Production subnet accepts an on-link private peer");
        check(!privateLan.contains(InetAddress.getByName("192.168.43.6")), "Production subnet rejects off-link private peers");
        check(!privateLan.contains(InetAddress.getByName("192.168.42.255")), "Production subnet rejects directed broadcast");
        check(!privateLan.contains(InetAddress.getByName("127.0.0.1")), "Production subnet rejects fixture loopback");
        try (Receiver receiver = new Receiver(fixtureAddress)) {
            commandRoundTrip(receiver);
            rejectInvalidMedia(receiver);
            rejectUnverifiedDevices(receiver);
            rejectUnsafeDiscovery(receiver);
            rejectControlFailures(receiver);
            closingDoesNotStop(receiver);
        }
        System.out.println("DLNA_FIXTURE_PASS " + assertions + " assertions; UDP discovery, HTTP/SOAP, bounded XML, faults, independent playback");
    }

    private static void commandRoundTrip(Receiver receiver) throws Exception {
        receiver.reset();
        try (DlnaController controller = receiver.controller()) {
            DlnaController.Device device = only(get(controller.discover(1200)));
            check(device.name.equals("Fixture TV"), "Friendly name from verified description");
            check(device.manufacturer.equals("Fixture") && device.model.equals("Protocol Receiver"), "Identity metadata");
            check(device.supportsPause && device.supportsStop && device.hasRenderingControl, "Actual advertised control capabilities");
            receiver.actions.clear();
            URI media = URI.create("https://media.example/movie.mp4?token=opaque123&language=ru");
            DlnaController.Status accepted = get(controller.loadMedia(device, media));
            check(accepted.transportState.equals("TRANSITIONING") && !accepted.isPlaying(), "Play ACK must not fabricate PLAYING");
            check(receiver.actions.equals(Arrays.asList("SetAVTransportURI", "Play", "GetTransportInfo")), "Ordered set, play, actual status requests");
            check(receiver.lastSetBody.contains("https://media.example/movie.mp4?token=opaque123&amp;language=ru"), "Media URI escaped as XML text");
            check(receiver.lastSetBody.contains("&lt;DIDL-Lite") && receiver.lastSetBody.contains("http-get:*:video/mp4:*"), "DIDL metadata for actual candidate type");
            receiver.state = "PLAYING";
            check(get(controller.status(device)).isPlaying(), "Actual PLAYING state is reported");
            check(get(controller.pause(device)).transportState.equals("PAUSED_PLAYBACK"), "Pause round trip");
            check(get(controller.stop(device)).transportState.equals("STOPPED"), "Explicit Stop round trip");
            try (DlnaController another = receiver.controller()) {
                expectCode(another.status(device), "UNKNOWN_DEVICE");
            }
            check(receiver.locationRequests.get() == 1, "Duplicate SSDP responses deduplicated");
            check(receiver.avDescriptionRequests.get() == 1 && receiver.renderingDescriptionRequests.get() == 1,
                    "Services verified using real SCPD responses");
        }
    }

    private static void rejectInvalidMedia(Receiver receiver) throws Exception {
        receiver.reset();
        try (DlnaController controller = receiver.controller()) {
            DlnaController.Device device = only(get(controller.discover(1100)));
            receiver.actions.clear();
            for (String uri : new String[] {
                    "https://movie.example/watch/123", "https://movie.example/watch.html", "file:///tmp/movie.mp4",
                    "javascript:alert(1)", "https://name:password@media.example/movie.mp4",
                    "https://media.example/movie.mp4#fragment", "http://127.0.0.1/private.mp4",
                    "http://169.254.169.254/metadata.mp4", "http://2130706433/a.mp4",
                    "http://localhost/a.mp4", "https://media.example/a.mp4?x=%0d%0aHeader:value" }) {
                expectCode(controller.loadMedia(device, URI.create(uri)), "MEDIA_LINK_REQUIRED");
            }
            check(receiver.actions.isEmpty(), "Rejected links never reach TV transport");
        }
    }

    private static void rejectUnverifiedDevices(Receiver receiver) throws Exception {
        for (String mode : new String[] { "not-renderer", "wrong-udn", "missing-action", "wrong-service-namespace",
                "duplicate-service-type", "duplicate-location" }) {
            receiver.reset(); receiver.mode = mode;
            try (DlnaController controller = receiver.controller()) {
                check(get(controller.discover(1000)).isEmpty(), "Unverified device excluded: " + mode);
            }
            check(receiver.actions.isEmpty(), "Discovery never invokes playback: " + mode);
        }
        receiver.reset(); receiver.mode = "no-optional-actions";
        try (DlnaController controller = receiver.controller()) {
            DlnaController.Device device = only(get(controller.discover(1100)));
            check(!device.supportsPause && !device.supportsStop, "Optional controls reflect actual advertised actions");
            expectCode(controller.pause(device), "UNSUPPORTED_ACTION");
            expectCode(controller.stop(device), "UNSUPPORTED_ACTION");
            check(receiver.actions.isEmpty(), "Unadvertised actions are never sent");
        }
        receiver.reset(); receiver.mode = "bad-rendering-service";
        try (DlnaController controller = receiver.controller()) {
            DlnaController.Device device = only(get(controller.discover(1100)));
            check(!device.hasRenderingControl, "Broken optional RenderingControl does not hide usable AVTransport");
        }
        receiver.reset(); receiver.mode = "utf8-bom";
        try (DlnaController controller = receiver.controller()) {
            only(get(controller.discover(1100)));
        }
    }

    private static void rejectUnsafeDiscovery(Receiver receiver) throws Exception {
        for (String mode : new String[] { "xxe", "utf16-xxe", "oversize", "chunked-oversize", "deep-xml",
                "external-location", "external-control", "external-urlbase", "redirect", "duplicate-xml-field" }) {
            receiver.reset(); receiver.mode = mode;
            long started = System.nanoTime();
            try (DlnaController controller = receiver.controller()) {
                check(get(controller.discover(1000)).isEmpty(), "Unsafe discovery excluded: " + mode);
            }
            check(receiver.sensitiveRequests.get() == 0, "No external entity/redirect target fetched: " + mode);
            check(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started) < 2500, "Discovery bounded: " + mode);
        }
    }

    private static void rejectControlFailures(Receiver receiver) throws Exception {
        receiver.reset();
        try (DlnaController controller = receiver.controller()) {
            DlnaController.Device device = only(get(controller.discover(1100)));
            receiver.mode = "soap-fault";
            DlnaController.DlnaException fault = expectCode(controller.loadMedia(device, URI.create("https://media.example/video.mp4?secret=hidden")), "TV_REJECTED");
            check(fault.upnpErrorCode == 714, "Actual UPnP error code preserved");
            check(!fault.getMessage().contains("hidden") && !fault.getMessage().contains("password"), "Untrusted descriptions/query secrets not exposed in errors");
            check(receiver.actions.equals(Collections.singletonList("SetAVTransportURI")), "No Play after a SetURI SOAP fault");
            receiver.mode = "wrong-ack";
            expectCode(controller.play(device), "INVALID_RESPONSE");
            receiver.mode = "soap-xxe";
            expectCode(controller.status(device), "INVALID_RESPONSE");
            check(receiver.sensitiveRequests.get() == 0, "SOAP entity target not fetched");
            receiver.mode = "soap-oversize";
            expectCode(controller.status(device), "NETWORK_ERROR");
            receiver.mode = "soap-redirect";
            expectCode(controller.status(device), "NETWORK_ERROR");
            check(receiver.sensitiveRequests.get() == 0, "SOAP redirect not followed");
            receiver.mode = "incomplete-status";
            expectCode(controller.status(device), "INVALID_RESPONSE");
            receiver.mode = "normal";
            receiver.transportStatus = "ERROR_OCCURRED";
            expectCode(controller.status(device), "TV_PLAYBACK_ERROR");
        }
    }

    private static void closingDoesNotStop(Receiver receiver) throws Exception {
        receiver.reset();
        DlnaController controller = receiver.controller();
        DlnaController.Device device = only(get(controller.discover(1100)));
        get(controller.loadMedia(device, URI.create("https://media.example/video.mp4")));
        receiver.state = "PLAYING";
        int before = receiver.actions.size();
        controller.close();
        check(receiver.state.equals("PLAYING") && receiver.actions.size() == before, "Closing phone controller sends no Stop");
        expectCode(controller.status(device), "CLOSED");
        try (DlnaController later = receiver.controller()) {
            DlnaController.Device rediscovered = only(get(later.discover(1100)));
            check(get(later.status(rediscovered)).isPlaying(), "Reconnection reads independently retained TV playback");
        }
    }

    private static <T> T get(CompletableFuture<T> future) throws Exception { return future.get(6, TimeUnit.SECONDS); }

    private static DlnaController.Device only(List<DlnaController.Device> devices) {
        check(devices.size() == 1, "Exactly one verified fixture receiver; got " + devices.size());
        return devices.get(0);
    }

    private static DlnaController.DlnaException expectCode(CompletableFuture<?> future, String code) throws Exception {
        try { get(future); throw new AssertionError("Expected " + code); }
        catch (ExecutionException e) {
            check(e.getCause() instanceof DlnaController.DlnaException, "Typed error for " + code + ": " + e.getCause());
            DlnaController.DlnaException cause = (DlnaController.DlnaException) e.getCause();
            check(cause.code.equals(code), "Error " + code + ", got " + cause.code);
            return cause;
        }
    }

    private static void check(boolean pass, String message) {
        assertions++;
        if (!pass) throw new AssertionError(message);
    }

    private static final class Receiver implements AutoCloseable {
        final InetAddress address;
        final HttpServer http;
        final DatagramSocket ssdp;
        final Thread discover;
        final String base;
        final List<String> actions = Collections.synchronizedList(new ArrayList<>());
        final AtomicInteger sensitiveRequests = new AtomicInteger();
        final AtomicInteger locationRequests = new AtomicInteger();
        final AtomicInteger avDescriptionRequests = new AtomicInteger();
        final AtomicInteger renderingDescriptionRequests = new AtomicInteger();
        volatile String mode = "normal", state = "STOPPED", transportStatus = "OK", lastSetBody = "";
        volatile boolean closed;

        Receiver(InetAddress address) throws Exception {
            this.address = address;
            http = HttpServer.create(new InetSocketAddress(address, 0), 8);
            base = "http://" + address.getHostAddress() + ":" + http.getAddress().getPort();
            http.setExecutor(Executors.newCachedThreadPool(task -> { Thread t = new Thread(task, "fixture-http"); t.setDaemon(true); return t; }));
            http.createContext("/", this::handle);
            http.start();
            ssdp = new DatagramSocket(new InetSocketAddress(address, 0));
            discover = new Thread(this::respondSsdp, "fixture-ssdp"); discover.setDaemon(true); discover.start();
        }

        DlnaController controller() throws Exception {
            List<DlnaNetwork.Lan> fixtureNetworks = Collections.singletonList(new DlnaNetwork.Lan(
                    NetworkInterface.getByInetAddress(address), (Inet4Address) address, (short) 8));
            return new DlnaController(new InetSocketAddress(address, ssdp.getLocalPort()), new DlnaController.NetworkScope() {
                @Override public List<DlnaNetwork.Lan> networks() { return fixtureNetworks; }
                @Override public boolean allows(InetAddress peer, List<DlnaNetwork.Lan> networks) { return peer.equals(address); }
            });
        }

        void reset() {
            mode = "normal"; state = "STOPPED"; transportStatus = "OK"; lastSetBody = "";
            actions.clear(); sensitiveRequests.set(0); locationRequests.set(0);
            avDescriptionRequests.set(0); renderingDescriptionRequests.set(0);
        }

        void respondSsdp() {
            while (!closed) {
                try {
                    DatagramPacket request = new DatagramPacket(new byte[4096], 4096);
                    ssdp.receive(request);
                    String query = new String(request.getData(), 0, request.getLength(), StandardCharsets.US_ASCII);
                    String st = query.contains("ST: " + AV) ? AV : "urn:schemas-upnp-org:device:MediaRenderer:1";
                    String location = mode.equals("external-location") ? "http://127.0.0.2:" + http.getAddress().getPort() + "/sensitive" : base + "/desc.xml";
                    String response = "HTTP/1.1 200 OK\r\nST: " + st + "\r\nUSN: uuid:fixture-tv::" + st
                            + "\r\nLOCATION: " + location + "\r\n"
                            + (mode.equals("duplicate-location") ? "LOCATION: " + base + "/sensitive\r\n" : "") + "\r\n";
                    byte[] bytes = response.getBytes(StandardCharsets.US_ASCII);
                    ssdp.send(new DatagramPacket(bytes, bytes.length, request.getSocketAddress()));
                } catch (SocketException e) { if (!closed) throw new RuntimeException(e); }
                catch (IOException e) { if (!closed) throw new RuntimeException(e); }
            }
        }

        void handle(HttpExchange exchange) throws IOException {
            try {
                String path = exchange.getRequestURI().getPath();
                if (path.equals("/sensitive")) { sensitiveRequests.incrementAndGet(); send(exchange, 200, "SHOULD_NOT_BE_READ", false); return; }
                if (path.equals("/desc.xml")) {
                    locationRequests.incrementAndGet();
                    if (mode.equals("redirect")) { redirect(exchange); return; }
                    if (mode.equals("oversize") || mode.equals("chunked-oversize")) {
                        send(exchange, 200, "x".repeat(DlnaXml.MAX_BYTES + 1), mode.equals("chunked-oversize")); return;
                    }
                    if (mode.equals("deep-xml")) { send(exchange, 200, "<root>" + "<a>".repeat(70) + "</a>".repeat(70) + "</root>", false); return; }
                    String description = description();
                    if (mode.equals("utf8-bom")) description = "\ufeff" + description;
                    if (mode.equals("xxe") || mode.equals("utf16-xxe")) {
                        description = "<!DOCTYPE root [<!ENTITY danger SYSTEM '" + base + "/sensitive'>]>" + description.replace("Fixture TV", "&danger;");
                        if (mode.equals("utf16-xxe")) {
                            byte[] bytes = ("<?xml version='1.0' encoding='UTF-16'?>" + description).getBytes(StandardCharsets.UTF_16);
                            exchange.sendResponseHeaders(200, bytes.length); exchange.getResponseBody().write(bytes); return;
                        }
                    }
                    send(exchange, 200, description, false); return;
                }
                if (path.equals("/av.xml") || path.equals("/rc.xml")) {
                    boolean rendering = path.equals("/rc.xml");
                    if (rendering) renderingDescriptionRequests.incrementAndGet(); else avDescriptionRequests.incrementAndGet();
                    if (rendering && mode.equals("bad-rendering-service")) { send(exchange, 404, "missing", false); return; }
                    String namespace = mode.equals("wrong-service-namespace") ? "urn:evil" : "urn:schemas-upnp-org:service-1-0";
                    StringBuilder body = new StringBuilder("<scpd xmlns='" + namespace + "'><actionList>");
                    List<String> supported = rendering ? Arrays.asList("GetVolume", "SetVolume") : new ArrayList<>(Arrays.asList("SetAVTransportURI", "Play", "Pause", "Stop", "GetTransportInfo"));
                    if (!rendering && mode.equals("missing-action")) supported.remove("SetAVTransportURI");
                    if (!rendering && mode.equals("no-optional-actions")) supported.removeAll(Arrays.asList("Pause", "Stop"));
                    for (String action : supported) body.append("<action><name>").append(action).append("</name></action>");
                    send(exchange, 200, body.append("</actionList></scpd>").toString(), false); return;
                }
                if (path.equals("/control")) {
                    String actionHeader = exchange.getRequestHeaders().getFirst("SOAPAction");
                    String action = actionHeader == null ? "" : actionHeader.substring(actionHeader.indexOf('#') + 1).replace("\"", "");
                    actions.add(action);
                    String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                    if (action.equals("SetAVTransportURI")) lastSetBody = requestBody;
                    if (mode.equals("soap-fault")) {
                        send(exchange, 500, envelope("<s:Fault><faultcode>s:Client</faultcode><faultstring>password hidden</faultstring><detail>"
                                + "<UPnPError xmlns='urn:schemas-upnp-org:control-1-0'><errorCode>714</errorCode><errorDescription>password hidden</errorDescription>"
                                + "</UPnPError></detail></s:Fault>"), false); return;
                    }
                    if (mode.equals("soap-redirect")) { redirect(exchange); return; }
                    if (mode.equals("soap-oversize")) { send(exchange, 200, "x".repeat(DlnaXml.MAX_BYTES + 1), true); return; }
                    if (mode.equals("soap-xxe")) { send(exchange, 200, "<!DOCTYPE s:Envelope [<!ENTITY x SYSTEM '" + base + "/sensitive'>]>" + envelope("&x;"), false); return; }
                    if (mode.equals("wrong-ack")) { send(exchange, 200, envelope("<u:PauseResponse xmlns:u='" + AV + "'/>"), false); return; }
                    if (action.equals("Play")) state = "TRANSITIONING";
                    if (action.equals("Pause")) state = "PAUSED_PLAYBACK";
                    if (action.equals("Stop")) state = "STOPPED";
                    String fields = "";
                    if (action.equals("GetTransportInfo")) {
                        fields = "<CurrentTransportState>" + state + "</CurrentTransportState><CurrentTransportStatus>" + transportStatus + "</CurrentTransportStatus>"
                                + (mode.equals("incomplete-status") ? "" : "<CurrentSpeed>1</CurrentSpeed>");
                    }
                    send(exchange, 200, envelope("<u:" + action + "Response xmlns:u='" + AV + "'>" + fields + "</u:" + action + "Response>"), false); return;
                }
                send(exchange, 404, "", false);
            } finally { exchange.close(); }
        }

        String description() {
            String type = mode.equals("not-renderer") ? "urn:schemas-upnp-org:device:MediaServer:1" : "urn:schemas-upnp-org:device:MediaRenderer:1";
            String control = mode.equals("external-control") ? "http://127.0.0.2:" + http.getAddress().getPort() + "/sensitive" : "/control";
            return "<root xmlns='urn:schemas-upnp-org:device-1-0'>"
                    + (mode.equals("external-urlbase") ? "<URLBase>http://127.0.0.2:" + http.getAddress().getPort() + "/</URLBase>" : "")
                    + "<device><deviceType>" + type + "</deviceType><friendlyName>Fixture TV</friendlyName>"
                    + (mode.equals("duplicate-xml-field") ? "<friendlyName>Other TV</friendlyName>" : "")
                    + "<manufacturer>Fixture</manufacturer><modelName>Protocol Receiver</modelName><UDN>"
                    + (mode.equals("wrong-udn") ? "uuid:wrong-tv" : "uuid:fixture-tv") + "</UDN><serviceList>"
                    + "<service><serviceType>" + AV + "</serviceType>"
                    + (mode.equals("duplicate-service-type") ? "<serviceType>" + AV + "</serviceType>" : "")
                    + "<controlURL>" + control + "</controlURL><SCPDURL>/av.xml</SCPDURL></service>"
                    + "<service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/render</controlURL><SCPDURL>/rc.xml</SCPDURL></service>"
                    + "</serviceList></device></root>";
        }

        void redirect(HttpExchange exchange) throws IOException {
            exchange.getResponseHeaders().set("Location", base + "/sensitive"); exchange.sendResponseHeaders(302, -1);
        }

        static String envelope(String body) { return "<s:Envelope xmlns:s='" + SOAP + "'><s:Body>" + body + "</s:Body></s:Envelope>"; }

        static void send(HttpExchange exchange, int status, String body, boolean chunked) throws IOException {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/xml; charset=utf-8");
            exchange.sendResponseHeaders(status, chunked ? 0 : bytes.length);
            exchange.getResponseBody().write(bytes);
        }

        @Override public void close() {
            closed = true; ssdp.close(); http.stop(0);
            try { discover.join(1000); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
    }
}
