package black.mouse.port.readback;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.util.Base64;
import android.util.Xml;
import android.view.Display;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import org.xmlpull.v1.XmlSerializer;

/** Reads the current OS hierarchy without suppressing the service under test.
 *
 * This runner targets its own empty package. Starting instrumentation against
 * the fixture or companion could restart the very app whose effects we read.
 * No test input, permission writes, or production service hooks are present.
 */
public final class Readback extends Instrumentation {
    private String request;
    private int count;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        request = arguments == null ? null : arguments.getString("request");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            if (request == null || !request.matches("[a-f0-9]{32}")) {
                throw new IllegalArgumentException("A fresh host request is required");
            }
            // Bind failed observations too: a later host retry must never
            // accept an earlier instrumentation response as fresh evidence.
            result.putString("mouseReadbackRequest", request);
            UiAutomation observer = getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            if (observer == null) throw new IllegalStateException("Native UiAutomation unavailable");
            AccessibilityServiceInfo info = observer.getServiceInfo();
            info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS | AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
            observer.setServiceInfo(info);
            observer.waitForIdle(200, 5000);
            AccessibilityNodeInfo root = observer.getRootInActiveWindow();
            if (root == null) throw new IllegalStateException("No active native window");
            StringWriter data = new StringWriter();
            XmlSerializer xml = Xml.newSerializer();
            xml.setOutput(data);
            xml.startDocument("UTF-8", true);
            xml.startTag(null, "hierarchy");
            Display display = getTargetContext().getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
            if (display == null) throw new IllegalStateException("No default display");
            xml.attribute(null, "rotation", Integer.toString(display.getRotation()));
            try { node(xml, root, 0, 0); } finally { root.recycle(); }
            xml.endTag(null, "hierarchy");
            xml.endDocument();
            byte[] bytes = data.toString().getBytes(StandardCharsets.UTF_8);
            if (bytes.length == 0 || bytes.length > 4 * 1024 * 1024) {
                throw new IllegalStateException("Native hierarchy exceeded bounds");
            }
            result.putString("mouseReadbackXml", Base64.encodeToString(bytes, Base64.NO_WRAP));
            finish(Activity.RESULT_OK, result);
        } catch (Exception error) {
            // Return only fixed categories; exception messages can contain
            // observed UI values. Only these two read-only transition states
            // may be retried by the host, within its independent deadline.
            String category = "observer-failure";
            if (error instanceof java.util.concurrent.TimeoutException
                    && "No idle state with idle timeout: 200 within global timeout: 5000".equals(error.getMessage())) {
                category = "idle-timeout";
            } else if (error instanceof IllegalStateException
                    && "No active native window".equals(error.getMessage())) {
                category = "no-active-window";
            }
            result.putString("mouseReadbackErrorCategory", category);
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void node(XmlSerializer xml, AccessibilityNodeInfo value, int index, int depth) throws Exception {
        if (++count > 10000 || depth > 80) throw new IllegalStateException("Native hierarchy exceeded bounds");
        xml.startTag(null, "node");
        xml.attribute(null, "index", Integer.toString(index));
        xml.attribute(null, "text", string(value.getText()));
        xml.attribute(null, "resource-id", string(value.getViewIdResourceName()));
        xml.attribute(null, "class", string(value.getClassName()));
        xml.attribute(null, "package", string(value.getPackageName()));
        xml.attribute(null, "content-desc", string(value.getContentDescription()));
        xml.attribute(null, "checkable", Boolean.toString(value.isCheckable()));
        xml.attribute(null, "checked", Boolean.toString(value.isChecked()));
        xml.attribute(null, "clickable", Boolean.toString(value.isClickable()));
        xml.attribute(null, "enabled", Boolean.toString(value.isEnabled()));
        xml.attribute(null, "focusable", Boolean.toString(value.isFocusable()));
        xml.attribute(null, "focused", Boolean.toString(value.isFocused()));
        xml.attribute(null, "editable", Boolean.toString(value.isEditable()));
        xml.attribute(null, "showing-hint-text", Boolean.toString(value.isShowingHintText()));
        xml.attribute(null, "text-selection-start", Integer.toString(value.getTextSelectionStart()));
        xml.attribute(null, "text-selection-end", Integer.toString(value.getTextSelectionEnd()));
        xml.attribute(null, "scrollable", Boolean.toString(value.isScrollable()));
        xml.attribute(null, "long-clickable", Boolean.toString(value.isLongClickable()));
        xml.attribute(null, "password", Boolean.toString(value.isPassword()));
        xml.attribute(null, "selected", Boolean.toString(value.isSelected()));
        xml.attribute(null, "visible-to-user", Boolean.toString(value.isVisibleToUser()));
        Rect bounds = new Rect();
        value.getBoundsInScreen(bounds);
        xml.attribute(null, "bounds", bounds.toShortString());
        int children = value.getChildCount();
        for (int i = 0; i < children; i++) {
            AccessibilityNodeInfo child = value.getChild(i);
            if (child == null) continue;
            try {
                if (child.isVisibleToUser()) node(xml, child, i, depth + 1);
            } finally { child.recycle(); }
        }
        xml.endTag(null, "node");
    }

    private static String string(CharSequence value) {
        if (value == null) return "";
        String text = value.toString();
        StringBuilder clean = new StringBuilder(text.length());
        for (int i = 0; i < text.length();) {
            int point = text.codePointAt(i);
            i += Character.charCount(point);
            if (point == 9 || point == 10 || point == 13 || point >= 0x20 && point <= 0xd7ff
                    || point >= 0xe000 && point <= 0xfffd || point >= 0x10000 && point <= 0x10ffff) {
                clean.appendCodePoint(point);
            } else { clean.append('\ufffd'); }
        }
        return clean.toString();
    }
}
