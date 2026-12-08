package black.mouse.home.tv;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.MulticastSocket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Explicit, local-network DLNA media control. Discovery verifies actual MediaRenderer
 * and AVTransport capabilities; a model name never grants support. All I/O is queued
 * off the caller thread. UI consumers must marshal future completion to their UI.
 * The TV fetches media itself. close() never sends Stop or changes TV playback.
 */
public final class DlnaController implements AutoCloseable {
    private static final String DEVICE_NS = "urn:schemas-upnp-org:device-1-0";
    private static final String SERVICE_NS = "urn:schemas-upnp-org:service-1-0";
    private static final String SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";
    private static final String CONTROL_NS = "urn:schemas-upnp-org:control-1-0";
    private static final String MEDIA_RENDERER = "urn:schemas-upnp-org:device:MediaRenderer:";
    private static final String AV_TRANSPORT = "urn:schemas-upnp-org:service:AVTransport:";
    private static final String RENDERING_CONTROL = "urn:schemas-upnp-org:service:RenderingControl:";
    private static final int MAX_CANDIDATES = 16;
    private final Object owner = new Object();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final AtomicReference<HttpURLConnection> activeHttp = new AtomicReference<>();
    private final Set<MulticastSocket> activeSockets = ConcurrentHashMap.newKeySet();
    private final Set<CompletableFuture<?>> pending = ConcurrentHashMap.newKeySet();
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(16), task -> {
                Thread thread = new Thread(task, "mouse-dlna"); thread.setDaemon(true); return thread;
            });
    private final InetSocketAddress discoveryTarget;
    private final NetworkScope networkScope;

    interface NetworkScope {
        List<DlnaNetwork.Lan> networks() throws IOException;
        boolean allows(InetAddress peer, List<DlnaNetwork.Lan> networks);
    }

    private static final NetworkScope LOCAL_NETWORK = new NetworkScope() {
        @Override public List<DlnaNetwork.Lan> networks() throws IOException { return DlnaNetwork.localNetworks(); }
        @Override public boolean allows(InetAddress peer, List<DlnaNetwork.Lan> networks) {
            return DlnaNetwork.isLocalPeer(peer, networks);
        }
    };

    public DlnaController() {
        this(new InetSocketAddress("239.255.255.250", 1900), LOCAL_NETWORK);
    }

    // Dependency injection for local socket fixtures without a Wi-Fi interface.
    // The public API always uses private, on-link IPv4 networks. Endpoint and XML
    // validation do not change for fixtures; only their exact loopback peer is allowed.
    DlnaController(InetSocketAddress discoveryTarget, NetworkScope networkScope) {
        this.discoveryTarget = discoveryTarget; this.networkScope = networkScope;
    }

    public static final class Device {
        public final String id, name, manufacturer, model;
        public final boolean supportsPause, supportsStop, hasRenderingControl;
        private final Object owner;
        private final InetAddress address;
        private final Service transport;
        private Device(Object owner, InetAddress address, String id, String name, String manufacturer,
                       String model, Service transport, boolean hasRenderingControl) {
            this.owner = owner; this.address = address; this.id = id; this.name = name;
            this.manufacturer = manufacturer; this.model = model; this.transport = transport;
            this.supportsPause = transport.actions.contains("Pause");
            this.supportsStop = transport.actions.contains("Stop");
            this.hasRenderingControl = hasRenderingControl;
        }
    }

    public static final class Status {
        public final String transportState, transportStatus, speed;
        private Status(String transportState, String transportStatus, String speed) {
            this.transportState = transportState; this.transportStatus = transportStatus; this.speed = speed;
        }
        public boolean isPlaying() { return "PLAYING".equals(transportState); }
    }

    public static final class DlnaException extends IOException {
        private static final long serialVersionUID = 1L;
        public final String code;
        public final int upnpErrorCode;
        DlnaException(String code, String message) { this(code, message, 0); }
        DlnaException(String code, String message, int upnpErrorCode) {
            super(message); this.code = code; this.upnpErrorCode = upnpErrorCode;
        }
    }

    /** 1–15 seconds, including bounded description/SCPD validation. IPv4 LAN only. */
    public CompletableFuture<List<Device>> discover(int timeoutMillis) {
        return submit(() -> discoverNow(Math.max(1000, Math.min(timeoutMillis, 15000))));
    }

    public CompletableFuture<Status> loadMedia(Device device, URI media) {
        return submit(() -> {
            requireDevice(device);
            final String type;
            try { type = DlnaNetwork.mediaType(media); }
            catch (IOException invalid) { throw new DlnaException("MEDIA_LINK_REQUIRED", invalid.getMessage()); }
            long deadline = deadline(9000);
            String mediaUrl = media.toASCIIString();
            String itemClass = type.startsWith("audio/") ? "object.item.audioItem" : "object.item.videoItem";
            String metadata = "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" "
                    + "xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\">"
                    + "<item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>Mouse</dc:title><upnp:class>"
                    + itemClass + "</upnp:class><res protocolInfo=\"http-get:*:" + type + ":*\">"
                    + DlnaXml.escape(mediaUrl) + "</res></item></DIDL-Lite>";
            soap(device.transport, "SetAVTransportURI", "<InstanceID>0</InstanceID><CurrentURI>"
                    + DlnaXml.escape(mediaUrl) + "</CurrentURI><CurrentURIMetaData>"
                    + DlnaXml.escape(metadata) + "</CurrentURIMetaData>", deadline);
            soap(device.transport, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>", deadline);
            return statusNow(device, deadline);
        });
    }

    public CompletableFuture<Status> play(Device device) { return action(device, "Play", "<Speed>1</Speed>"); }
    public CompletableFuture<Status> pause(Device device) { return action(device, "Pause", ""); }
    public CompletableFuture<Status> stop(Device device) { return action(device, "Stop", ""); }
    public CompletableFuture<Status> status(Device device) {
        return submit(() -> { requireDevice(device); return statusNow(device, deadline(4000)); });
    }

    private CompletableFuture<Status> action(Device device, String action, String arguments) {
        return submit(() -> {
            requireDevice(device);
            long deadline = deadline(6500);
            soap(device.transport, action, "<InstanceID>0</InstanceID>" + arguments, deadline);
            return statusNow(device, deadline);
        });
    }

    private Status statusNow(Device device, long deadline) throws IOException {
        Element result = soap(device.transport, "GetTransportInfo", "<InstanceID>0</InstanceID>", deadline);
        // SOAP response children are unqualified in UPnP, with the action itself
        // qualified. Some TVs qualify the children too; accept those two forms only.
        String state = responseText(result, "CurrentTransportState", 48);
        String status = responseText(result, "CurrentTransportStatus", 48);
        String speed = responseText(result, "CurrentSpeed", 24);
        if (!state.matches("[A-Z_]{1,48}") || (!status.equals("OK") && !status.equals("ERROR_OCCURRED"))) {
            throw new DlnaException("INVALID_RESPONSE", "TV returned an invalid playback status");
        }
        if (status.equals("ERROR_OCCURRED")) {
            throw new DlnaException("TV_PLAYBACK_ERROR", "TV reported a playback error; the media may be unsupported or unavailable");
        }
        return new Status(state, status, speed);
    }

    private List<Device> discoverNow(int timeoutMillis) throws IOException {
        List<DlnaNetwork.Lan> networks = networkScope.networks();
        if (networks.isEmpty()) throw new DlnaException("NO_LOCAL_NETWORK", "Connect to the same local network as the TV");
        long deadline = deadline(timeoutMillis);
        long searchDeadline = Math.min(deadline, deadline(Math.min(3000, Math.max(300, timeoutMillis * 2 / 5))));
        List<MulticastSocket> sockets = new ArrayList<>();
        Map<String, Candidate> candidates = new LinkedHashMap<>();
        try {
            for (DlnaNetwork.Lan network : networks) {
                MulticastSocket socket = null;
                try {
                    socket = new MulticastSocket(null);
                    activeSockets.add(socket);
                    socket.setReuseAddress(true);
                    socket.bind(new InetSocketAddress(network.address, 0));
                    if (discoveryTarget.getAddress().isMulticastAddress()) socket.setNetworkInterface(network.network);
                    socket.setTimeToLive(1);
                    socket.setSoTimeout(60);
                    for (String target : new String[] { MEDIA_RENDERER + "1", AV_TRANSPORT + "1" }) {
                        byte[] query = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n"
                                + "MAN: \"ssdp:discover\"\r\nMX: 1\r\nST: " + target + "\r\n\r\n")
                                .getBytes(StandardCharsets.US_ASCII);
                        socket.send(new DatagramPacket(query, query.length, discoveryTarget));
                    }
                    sockets.add(socket);
                } catch (IOException ignored) {
                    // Other interfaces can still discover receivers. No IP scan fallback.
                    if (socket != null) { activeSockets.remove(socket); socket.close(); }
                }
            }
            if (sockets.isEmpty()) throw new DlnaException("DISCOVERY_FAILED", "TV discovery could not open the local network");
            int packets = 0;
            while (!closed.get() && System.nanoTime() < searchDeadline && packets < 96 && candidates.size() < MAX_CANDIDATES) {
                for (MulticastSocket socket : sockets) {
                    if (socket.isClosed() || System.nanoTime() >= searchDeadline) continue;
                    byte[] bytes = new byte[8193];
                    DatagramPacket packet = new DatagramPacket(bytes, bytes.length);
                    try {
                        socket.receive(packet); packets++;
                        if (packet.getLength() > 8192 || !networkScope.allows(packet.getAddress(), networks)) continue;
                        Candidate candidate = candidate(packet);
                        if (candidate != null) candidates.putIfAbsent(candidate.id + "@" + candidate.peer.getHostAddress(), candidate);
                    } catch (SocketTimeoutException ignored) { }
                    catch (IOException ignored) { }
                }
            }
        } finally {
            for (MulticastSocket socket : sockets) { activeSockets.remove(socket); socket.close(); }
        }
        List<Device> found = new ArrayList<>();
        for (Candidate candidate : candidates.values()) {
            if (closed.get() || System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(100) >= deadline) break;
            try {
                Device device = verify(candidate, deadline);
                if (device != null) found.add(device);
            } catch (IOException ignored) {
                // An SSDP announcement is not a verified receiver. Bad/oversized XML,
                // redirects, cross-device endpoints and unsupported services are excluded.
            }
        }
        if (closed.get()) throw new DlnaException("CLOSED", "TV controller is closed");
        return Collections.unmodifiableList(found);
    }

    private Candidate candidate(DatagramPacket packet) throws IOException {
        String response = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.US_ASCII);
        String[] lines = response.split("\r?\n", -1);
        if (lines.length > 64 || !lines[0].matches("HTTP/1\\.[01] 200(?: .*)?")) return null;
        Map<String, String> headers = new HashMap<>();
        for (int i = 1; i < lines.length && !lines[i].isEmpty(); i++) {
            int colon = lines[i].indexOf(':');
            if (colon <= 0 || lines[i].length() > 2200 || Character.isWhitespace(lines[i].charAt(0))) return null;
            String key = lines[i].substring(0, colon).toLowerCase(Locale.ROOT);
            if (headers.put(key, lines[i].substring(colon + 1).trim()) != null) return null;
        }
        String st = headers.get("st"), usn = headers.get("usn");
        if (!versioned(st, MEDIA_RENDERER) && !versioned(st, AV_TRANSPORT) || usn == null) return null;
        String id = usn.split("::", 2)[0];
        if (!id.matches("uuid:[A-Za-z0-9][A-Za-z0-9._:-]{1,180}")) return null;
        URI location = DlnaNetwork.endpoint(headers.get("location"), null, packet.getAddress());
        return new Candidate(id, packet.getAddress(), location);
    }

    private Device verify(Candidate candidate, long deadline) throws IOException {
        Element root = getXml(candidate.location, deadline).getDocumentElement();
        if (!"root".equals(root.getLocalName()) || !DEVICE_NS.equals(root.getNamespaceURI())) return null;
        String urlBase = DlnaXml.text(root, DEVICE_NS, "URLBase", 2048, false);
        URI base = urlBase.isEmpty() ? candidate.location : DlnaNetwork.endpoint(urlBase, candidate.location, candidate.peer);
        Element device = DlnaXml.child(root, DEVICE_NS, "device");
        if (device == null) return null;
        Element renderer = findRenderer(device, candidate.id, 0);
        if (renderer == null) return null;
        Element services = DlnaXml.child(renderer, DEVICE_NS, "serviceList");
        if (services == null) return null;
        Service transport = null;
        List<Element> advertised = DlnaXml.children(services, DEVICE_NS, "service");
        for (Element service : advertised) {
            String type = DlnaXml.text(service, DEVICE_NS, "serviceType", 160, true);
            if (!versioned(type, AV_TRANSPORT)) continue;
            Service verified = verifyService(service, type, base, candidate.peer, deadline);
            if (verified.actions.contains("SetAVTransportURI") && verified.actions.contains("Play")
                    && verified.actions.contains("GetTransportInfo")) { transport = verified; break; }
        }
        if (transport == null) return null;
        boolean hasRendering = false;
        // Optional volume capability cannot invalidate a verified transport. Read it
        // only after AVTransport so a slow/malformed optional service cannot hide TV playback.
        for (Element service : advertised) {
            if (System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(150) >= deadline) break;
            try {
                String type = DlnaXml.text(service, DEVICE_NS, "serviceType", 160, true);
                if (!versioned(type, RENDERING_CONTROL)) continue;
                Service rendering = verifyService(service, type, base, candidate.peer, deadline);
                hasRendering = rendering.actions.contains("GetVolume") && rendering.actions.contains("SetVolume");
            } catch (IOException ignored) { }
        }
        return new Device(owner, candidate.peer, candidate.id,
                DlnaXml.text(renderer, DEVICE_NS, "friendlyName", 128, true),
                DlnaXml.text(renderer, DEVICE_NS, "manufacturer", 128, false),
                DlnaXml.text(renderer, DEVICE_NS, "modelName", 128, false), transport, hasRendering);
    }

    private Service verifyService(Element service, String type, URI base, InetAddress peer, long deadline) throws IOException {
        URI control = DlnaNetwork.endpoint(DlnaXml.text(service, DEVICE_NS, "controlURL", 2048, true), base, peer);
        URI scpd = DlnaNetwork.endpoint(DlnaXml.text(service, DEVICE_NS, "SCPDURL", 2048, true), base, peer);
        return new Service(type, control, readActions(getXml(scpd, deadline)));
    }

    private Element findRenderer(Element device, String id, int depth) throws IOException {
        if (depth > 8) throw new IOException("Too many nested TV devices");
        String type = DlnaXml.text(device, DEVICE_NS, "deviceType", 160, true);
        String udn = DlnaXml.text(device, DEVICE_NS, "UDN", 192, true);
        if (versioned(type, MEDIA_RENDERER) && id.equalsIgnoreCase(udn)) return device;
        Element list = DlnaXml.child(device, DEVICE_NS, "deviceList");
        if (list != null) for (Element child : DlnaXml.children(list, DEVICE_NS, "device")) {
            Element found = findRenderer(child, id, depth + 1); if (found != null) return found;
        }
        return null;
    }

    private Set<String> readActions(Document document) throws IOException {
        Element root = document.getDocumentElement();
        if (!"scpd".equals(root.getLocalName()) || !SERVICE_NS.equals(root.getNamespaceURI())) throw new IOException("Invalid TV service description");
        Element list = DlnaXml.child(root, SERVICE_NS, "actionList");
        if (list == null) throw new IOException("TV service has no advertised actions");
        Set<String> result = new HashSet<>();
        for (Element action : DlnaXml.children(list, SERVICE_NS, "action")) {
            String name = DlnaXml.text(action, SERVICE_NS, "name", 64, true);
            if (!name.matches("[A-Za-z][A-Za-z0-9_]{0,63}") || !result.add(name) || result.size() > 128) {
                throw new IOException("Invalid TV service actions");
            }
        }
        return Collections.unmodifiableSet(result);
    }

    private Document getXml(URI uri, long deadline) throws IOException {
        DlnaNetwork.Response response = DlnaNetwork.request(uri, null, null, deadline, activeHttp);
        if (response.code != 200) throw new IOException("TV description request failed");
        return DlnaXml.parse(response.body);
    }

    private Element soap(Service service, String action, String arguments, long deadline) throws IOException {
        if (!service.actions.contains(action)) throw new DlnaException("UNSUPPORTED_ACTION", "This TV does not advertise the requested control");
        String payload = "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"" + SOAP_NS
                + "\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:" + action
                + " xmlns:u=\"" + service.type + "\">" + arguments + "</u:" + action + "></s:Body></s:Envelope>";
        final DlnaNetwork.Response response;
        try {
            response = DlnaNetwork.request(service.control, service.type + "#" + action,
                    payload.getBytes(StandardCharsets.UTF_8), deadline, activeHttp);
        } catch (IOException e) {
            throw new DlnaException("NETWORK_ERROR", "Could not reach the TV; check its network connection");
        }
        final Document document;
        try { document = DlnaXml.parse(response.body); }
        catch (IOException e) { throw new DlnaException("INVALID_RESPONSE", "TV returned an invalid control response"); }
        Element envelope = document.getDocumentElement();
        if (!"Envelope".equals(envelope.getLocalName()) || !SOAP_NS.equals(envelope.getNamespaceURI())) {
            throw new DlnaException("INVALID_RESPONSE", "TV returned an invalid control response");
        }
        Element body = DlnaXml.child(envelope, SOAP_NS, "Body");
        if (body == null) throw new DlnaException("INVALID_RESPONSE", "TV control response has no body");
        Element fault = DlnaXml.child(body, SOAP_NS, "Fault");
        if (fault != null) {
            int code = 0;
            Element detail = plainChild(fault, "detail");
            if (detail != null) {
                Element error = DlnaXml.child(detail, CONTROL_NS, "UPnPError");
                if (error != null) {
                    String number = DlnaXml.text(error, CONTROL_NS, "errorCode", 8, false);
                    if (number.matches("[0-9]{1,6}")) code = Integer.parseInt(number);
                }
            }
            throw new DlnaException("TV_REJECTED", "TV rejected the request" + (code > 0 ? " (UPnP " + code + ")" : ""), code);
        }
        if (response.code != 200) throw new DlnaException("HTTP_ERROR", "TV control request failed (HTTP " + response.code + ")");
        Element result = DlnaXml.child(body, service.type, action + "Response");
        if (result == null) throw new DlnaException("INVALID_RESPONSE", "TV did not acknowledge the requested action");
        return result;
    }

    private static Element plainChild(Element parent, String name) throws IOException {
        Element result = null;
        for (org.w3c.dom.Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (!(n instanceof Element) || !name.equals(n.getLocalName())) continue;
            String ns = n.getNamespaceURI();
            if (ns != null && !ns.isEmpty() && !ns.equals(parent.getNamespaceURI())) continue;
            if (result != null) throw new IOException("Duplicate TV response field");
            result = (Element) n;
        }
        return result;
    }

    private static String responseText(Element parent, String name, int limit) throws IOException {
        Element element = plainChild(parent, name);
        if (element == null) throw new DlnaException("INVALID_RESPONSE", "TV playback status is incomplete");
        for (org.w3c.dom.Node n = element.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element) throw new DlnaException("INVALID_RESPONSE", "TV playback status is invalid");
        }
        String value = element.getTextContent().trim();
        if (value.isEmpty() || value.length() > limit) throw new DlnaException("INVALID_RESPONSE", "TV playback status is invalid");
        return value;
    }

    private void requireDevice(Device device) throws IOException {
        if (device == null || device.owner != owner) throw new DlnaException("UNKNOWN_DEVICE", "Select a TV found by this controller");
        if (!networkScope.allows(device.address, networkScope.networks())) {
            throw new DlnaException("NETWORK_CHANGED", "Reconnect to the TV's local network and search again");
        }
    }

    private <T> CompletableFuture<T> submit(Operation<T> operation) {
        CompletableFuture<T> result = new CompletableFuture<>();
        if (closed.get()) { result.completeExceptionally(new DlnaException("CLOSED", "TV controller is closed")); return result; }
        pending.add(result);
        try {
            executor.execute(() -> {
                try {
                    if (closed.get()) throw new DlnaException("CLOSED", "TV controller is closed");
                    if (!result.isCancelled()) result.complete(operation.run());
                } catch (Exception e) { result.completeExceptionally(e); }
                finally { pending.remove(result); }
            });
        } catch (RejectedExecutionException e) {
            pending.remove(result);
            result.completeExceptionally(new DlnaException("BUSY", "TV controller is busy; try again"));
        }
        return result;
    }

    @Override public void close() {
        if (!closed.compareAndSet(false, true)) return;
        for (MulticastSocket socket : activeSockets) socket.close();
        HttpURLConnection connection = activeHttp.getAndSet(null);
        if (connection != null) connection.disconnect();
        executor.shutdownNow();
        for (CompletableFuture<?> future : pending) future.completeExceptionally(new DlnaException("CLOSED", "TV controller is closed"));
        pending.clear();
    }

    private static boolean versioned(String value, String prefix) {
        return value != null && value.startsWith(prefix) && value.substring(prefix.length()).matches("[1-9][0-9]{0,2}");
    }
    private static long deadline(int millis) { return System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(millis); }
    private interface Operation<T> { T run() throws Exception; }
    private static final class Service {
        final String type; final URI control; final Set<String> actions;
        Service(String type, URI control, Set<String> actions) { this.type = type; this.control = control; this.actions = actions; }
    }
    private static final class Candidate {
        final String id; final InetAddress peer; final URI location;
        Candidate(String id, InetAddress peer, URI location) { this.id = id; this.peer = peer; this.location = location; }
    }
}
