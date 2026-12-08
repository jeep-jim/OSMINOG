package black.mouse.home.tv;

import java.io.IOException;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.ErrorHandler;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;

/** Bounded UPnP XML. No document can declare or resolve an entity or a DTD. */
final class DlnaXml {
    static final int MAX_BYTES = 128 * 1024;

    private DlnaXml() {}

    static Document parse(byte[] bytes) throws IOException {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw invalid();
        }
        final String xml;
        try {
            String decoded = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
            xml = decoded.startsWith("\ufeff") ? decoded.substring(1) : decoded;
        } catch (CharacterCodingException e) {
            throw invalid();
        }
        // Parse the decoded characters, never the original byte stream. Thus UTF-16,
        // an encoding declaration, or a BOM cannot hide a declaration from this gate.
        // Only comments and CDATA may use <! syntax; DTDs/ENTITY declarations fail
        // closed even on Android parsers lacking the optional Xerces features below.
        checkMarkup(xml);
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setExpandEntityReferences(false);
            try { factory.setXIncludeAware(false); } catch (UnsupportedOperationException ignored) { }
            feature(factory, "http://javax.xml.XMLConstants/feature/secure-processing", true);
            feature(factory, "http://apache.org/xml/features/disallow-doctype-decl", true);
            feature(factory, "http://xml.org/sax/features/external-general-entities", false);
            feature(factory, "http://xml.org/sax/features/external-parameter-entities", false);
            feature(factory, "http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
            try { factory.setAttribute("http://javax.xml.XMLConstants/property/accessExternalDTD", ""); }
            catch (IllegalArgumentException ignored) { }
            try { factory.setAttribute("http://javax.xml.XMLConstants/property/accessExternalSchema", ""); }
            catch (IllegalArgumentException ignored) { }
            DocumentBuilder builder = factory.newDocumentBuilder();
            builder.setEntityResolver((publicId, systemId) -> { throw new SAXException("External XML is disabled"); });
            builder.setErrorHandler(new ErrorHandler() {
                @Override public void warning(SAXParseException e) throws SAXException { throw e; }
                @Override public void error(SAXParseException e) throws SAXException { throw e; }
                @Override public void fatalError(SAXParseException e) throws SAXException { throw e; }
            });
            Document document = builder.parse(new InputSource(new StringReader(xml)));
            if (document.getDoctype() != null || document.getDocumentElement() == null) throw invalid();
            ArrayDeque<Node> nodes = new ArrayDeque<>();
            nodes.push(document.getDocumentElement());
            int count = 0;
            while (!nodes.isEmpty()) {
                Node node = nodes.pop();
                if (++count > 8192 || node.getNodeType() == Node.ENTITY_REFERENCE_NODE) throw invalid();
                for (Node child = node.getFirstChild(); child != null; child = child.getNextSibling()) nodes.push(child);
            }
            return document;
        } catch (ParserConfigurationException | SAXException e) {
            throw invalid();
        }
    }

    private static void feature(DocumentBuilderFactory factory, String name, boolean value) {
        try { factory.setFeature(name, value); }
        catch (ParserConfigurationException ignored) {
            // checkMarkup rejects declarations before any parser runs; the resolver
            // independently rejects external resolution. Optional features are extra.
        }
    }

    private static void checkMarkup(String xml) throws IOException {
        int depth = 0;
        int elements = 0;
        for (int i = 0; i < xml.length(); i++) {
            char ch = xml.charAt(i);
            if (ch == 0 || (ch < 0x20 && ch != '\n' && ch != '\r' && ch != '\t')) throw invalid();
            if (ch != '<') continue;
            if (xml.startsWith("<!--", i) || xml.startsWith("<![CDATA[", i)) {
                String end = xml.startsWith("<!--", i) ? "-->" : "]]>";
                int last = xml.indexOf(end, i + 4);
                if (last < 0) throw invalid();
                i = last + end.length() - 1;
                continue;
            }
            if (xml.startsWith("<!", i)) throw invalid();
            if (xml.startsWith("<?", i)) {
                int last = xml.indexOf("?>", i + 2);
                if (last < 0) throw invalid();
                i = last + 1;
                continue;
            }
            int last = i + 1;
            char quote = 0;
            for (; last < xml.length(); last++) {
                char current = xml.charAt(last);
                if (quote != 0) { if (current == quote) quote = 0; }
                else if (current == '\'' || current == '"') quote = current;
                else if (current == '>') break;
                else if (current == '<') throw invalid();
            }
            if (last >= xml.length() || last - i > 8192) throw invalid();
            if (xml.startsWith("</", i)) depth--;
            else {
                if (++elements > 2048) throw invalid();
                if (xml.charAt(last - 1) != '/') depth++;
            }
            if (depth < 0 || depth > 48) throw invalid();
            i = last;
        }
        if (depth != 0) throw invalid();
    }

    static Element child(Element parent, String namespace, String name) throws IOException {
        Element found = null;
        for (Element candidate : children(parent, namespace, name)) {
            if (found != null) throw invalid();
            found = candidate;
        }
        return found;
    }

    static List<Element> children(Element parent, String namespace, String name) {
        List<Element> result = new ArrayList<>();
        for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element && name.equals(node.getLocalName())
                    && namespace.equals(node.getNamespaceURI())) result.add((Element) node);
        }
        return result;
    }

    static String text(Element parent, String namespace, String name, int limit, boolean required) throws IOException {
        Element value = child(parent, namespace, name);
        if (value == null) { if (required) throw invalid(); return ""; }
        // These protocol fields are text, not an arbitrary nested document.
        for (Node n = value.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element) throw invalid();
        }
        String result = value.getTextContent().trim();
        if (result.length() > limit || (required && result.isEmpty())) throw invalid();
        return result;
    }

    static String escape(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }

    private static IOException invalid() { return new IOException("Invalid or unsafe TV XML response"); }
}
