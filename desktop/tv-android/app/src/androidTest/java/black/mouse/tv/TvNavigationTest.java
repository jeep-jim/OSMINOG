package black.mouse.tv;

import static org.junit.Assert.*;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.graphics.Point;
import android.graphics.Rect;
import android.hardware.input.InputManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.ActionMode;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.KeyboardShortcutGroup;
import android.view.Menu;
import android.view.MenuItem;
import android.view.MotionEvent;
import android.view.SearchEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Real installed app tests; all product actions go through Android input/UI. */
@RunWith(AndroidJUnit4.class)
public final class TvNavigationTest {
    private Instrumentation instrumentation;
    private Context target;
    private UiDevice device;
    private String packageName;
    private FixtureServer fixture;
    private Instrumentation.ActivityMonitor activityMonitor;
    private Activity observedActivity;

    @Before public void prepare() throws Exception {
        instrumentation = InstrumentationRegistry.getInstrumentation();
        target = instrumentation.getTargetContext();
        packageName = target.getPackageName();
        device = UiDevice.getInstance(instrumentation);
        // Test isolation only: these are this disposable test app's preferences.
        target.getSharedPreferences("mouse-tv", Context.MODE_PRIVATE).edit().clear().putBoolean("keyboard-russian", false).commit();
        target.getSharedPreferences("mouse_tv_filter", Context.MODE_PRIVATE).edit().clear().commit();
        fixture = new FixtureServer(instrumentation.getContext());
        fixture.start();
        activityMonitor = instrumentation.addMonitor("black.mouse.tv.MainActivity", null, false);
        launch(null, true);
        observedActivity = activityMonitor.waitForActivityWithTimeout(15000);
        assertNotNull("Actual launcher Activity started", observedActivity);
        awaitReady();
    }

    @After public void finish() throws Exception {
        if (observedActivity != null && !observedActivity.isFinishing()) instrumentation.runOnMainSync(observedActivity::finish);
        if (activityMonitor != null) instrumentation.removeMonitor(activityMonitor);
        if (fixture != null) fixture.close();
    }

    @Test public void remoteKeyboardEntersEditsAndClosesWithoutTouch() throws Exception {
        assertFocused("home_search");
        screenshot("home-dark");
        device.pressDPadCenter();
        required("keyboard_panel");
        assertTrue(device.findObject(By.desc("key 1")).isFocused());
        device.pressDPadCenter();
        device.pressDPadRight(); device.pressDPadCenter();
        await(() -> "12".equals(required("keyboard_input").getText()), "D-pad entered 12");
        device.pressKeyCode(KeyEvent.KEYCODE_DEL);
        await(() -> "1".equals(required("keyboard_input").getText()), "Delete edits query");
        device.pressDPadDown(); device.pressDPadCenter();
        assertTrue(required("keyboard_input").getText().length() == 2);
        screenshot("keyboard-en-dpad");
        // Move through each row using only the actual remote focus graph.
        for (int i = 0; i < 4; i++) device.pressDPadDown();
        for (int i = 0; i < 8; i++) device.pressDPadLeft();
        assertFocused("keyboard_language");
        device.pressDPadCenter();
        assertTrue(required("keyboard_language").getText().contains("RU"));
        assertNotNull(device.findObject(By.desc("key й")));
        screenshot("keyboard-ru-dpad");
        device.pressBack();
        assertTrue(device.wait(Until.gone(By.res(packageName, "keyboard_panel")), 3000));
        assertFocused("home_search");
        // The UI really closes; Back isn't trapped inside the launcher activity.
        device.pressBack();
        assertTrue(device.wait(Until.gone(By.res(packageName, "tv_root")), 5000));
    }

    @Test public void themeAndProtectionSurviveActivityRestart() throws Exception {
        openSettingsFromHome();
        assertFocused("theme_toggle");
        device.pressDPadCenter();
        assertFalse(target.getSharedPreferences("mouse-tv", Context.MODE_PRIVATE).getBoolean("dark", true));
        screenshot("settings-light");
        device.pressDPadDown(); assertFocused("filter_toggle"); device.pressDPadCenter();
        String offLabel = required("filter_toggle").getText();
        assertTrue(offLabel.contains("off") || offLabel.contains("отключена"));
        black.mouse.tv.filter.FilterEngine a=new black.mouse.tv.filter.FilterEngine(target),b=new black.mouse.tv.filter.FilterEngine(target);
        java.lang.reflect.Field compiled=black.mouse.tv.filter.FilterEngine.class.getDeclaredField("matcher");compiled.setAccessible(true);
        assertSame("Activity adapters reuse the verified immutable rule graph",compiled.get(a),compiled.get(b));
        assertFalse("A fresh policy reloads the user's saved filter setting",b.isEnabled());
        device.pressBack();
        assertTrue(device.wait(Until.gone(By.res(packageName, "settings_panel")), 5000));
        device.waitForIdle(); screenshot("home-light"); device.pressBack();
        assertTrue(device.wait(Until.gone(By.res(packageName, "tv_root")), 5000));
        launch(null, false); awaitReady();
        openSettingsFromHome();
        String theme = required("theme_toggle").getText();
        assertTrue(theme.contains("light → dark") || theme.contains("светлая → тёмная"));
        assertEquals(offLabel, required("filter_toggle").getText());
        screenshot("settings-persisted");
    }

    @Test public void realPageRequestsRespectFilterAndItsVisibleToggle() throws Exception {
        launch(fixture.url("/network"), false);
        pageText("NETWORK_READY");
        await(() -> fixture.normalImages.get() > 0, "Allowed page image reached fixture");
        assertEquals("Bundled filter prevented advertising request", 0, fixture.adImages.get());
        screenshot("filter-on-page");
        device.pressBack(); assertFocused("tv_address");
        openSettingsFromAddress();
        device.pressDPadDown(); assertFocused("filter_toggle"); device.pressDPadCenter();
        await(() -> fixture.adImages.get() > 0, "Disabling protection allowed same request after real reload");
        screenshot("filter-off-page");
        device.pressDPadCenter();
        // It is the same visible control, now turning filtering back on.
        String label = required("filter_toggle").getText();
        assertTrue(label.contains("on") || label.contains("включена"));
    }

    @Test public void cursorButtonDpadAndPhysicalMouseReachRealPageTargets() throws Exception {
        launch(fixture.url("/pointer"), false);
        pageText("DPAD_TARGET");
        Rect search = required("tv_address").getVisibleBounds();
        Rect cursor = required("tv_pointer").getVisibleBounds();
        assertTrue("Cursor control is beside the address", cursor.left >= search.right && Math.abs(cursor.centerY() - search.centerY()) < 4);
        assertTrue(required("tv_pointer").getText().contains("↖"));
        device.pressDPadLeft(); device.pressDPadRight(); device.pressDPadCenter();
        pageText("DPAD_CLICKED");
        await(() -> fixture.dpadClicks.get() > 0, "D-pad clicked real page");
        assertEquals(1, fixture.dpadClicks.get());
        UiObject2 hidTarget = device.wait(Until.findObject(By.text("HID_TARGET")), 5000);
        assertNotNull(hidTarget);
        Point point = hidTarget.getVisibleCenter();
        sendMouse(MotionEvent.ACTION_HOVER_MOVE, point.x, point.y, 0);
        // A gyro/HID hover updates the laser. Remote OK must hit this new point,
        // not its earlier D-pad coordinate or a guessed DOM element.
        device.pressDPadCenter(); pageText("HID_CLICKED");
        await(() -> fixture.hidClicks.get() > 0, "Mouse hover followed by OK clicked real page");
        assertEquals(1, fixture.hidClicks.get());
        UiObject2 mouseTarget = device.wait(Until.findObject(By.text("MOUSE_TARGET")), 5000);
        assertNotNull(mouseTarget);
        // Use Android's own virtual-device utility to produce the complete
        // mouse stream, including actionButton. There is no public SDK setter
        // for actionButton and no hidden API/policy change is used here.
        try (KernelMouse mouse = new KernelMouse()) {
            try {
                mouse.moveInto(mouseTarget.getVisibleBounds());
                screenshot("pointer-before-native-click");
                mouse.click();
                pageText("MOUSE_CLICKED");
                await(() -> fixture.mouseClicks.get() > 0, "Physical mouse clicked real page");
                assertEquals("Native mouse click must not be duplicated", 1, fixture.mouseClicks.get());
            } finally {
                // Keep the real device alive while recording failures, including
                // a failure to receive its first motion event.
                try { mouse.writeDiagnostics(); }
                finally { screenshot("pointer-native-click-result"); }
            }
        }
        screenshot("pointer-physical-and-dpad");
        device.pressBack(); assertFocused("tv_address");
        assertFalse(required("tv_pointer").getText().contains("✓"));
        device.pressDPadRight(); assertFocused("tv_pointer"); device.pressDPadCenter();
        assertTrue(required("tv_pointer").getText().contains("✓"));
    }

    @Test public void fullscreenVideoAndBackRestoreBrowserControls() throws Exception {
        launch(fixture.url("/video"), false);
        pageText("PLAY_FULLSCREEN");
        device.pressDPadCenter();
        assertNotNull(device.wait(Until.findObject(By.res(packageName, "fullscreen_video")), 10000));
        await(() -> fixture.videoRequests.get() > 0, "Real video bytes were requested");
        await(() -> fixture.videoPlayed.get() > 0, "Actual decoder advanced video currentTime beyond 0.4 seconds");
        screenshot("video-fullscreen");
        device.pressKeyCode(KeyEvent.KEYCODE_MEDIA_PAUSE);
        device.pressKeyCode(KeyEvent.KEYCODE_MEDIA_PLAY);
        device.pressBack();
        assertTrue(device.wait(Until.gone(By.res(packageName, "fullscreen_video")), 5000));
        required("tv_address"); screenshot("video-back-to-browser");
        device.pressBack(); assertFocused("tv_address");
        device.pressBack();
        required("home_search");
    }

    private void launch(String url, boolean clearTask) {
        Intent intent = new Intent(url == null ? Intent.ACTION_MAIN : Intent.ACTION_VIEW);
        intent.setClassName(packageName, "black.mouse.tv.MainActivity");
        if (url == null) intent.addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER);
        else intent.setData(Uri.parse(url));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (clearTask) intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK);
        target.startActivity(intent);
    }

    private void awaitReady() throws Exception {
        required("home_search");
        await(() -> {
            UiObject2 state = device.findObject(By.res(packageName, "home_status"));
            return state != null && state.getText() != null && state.getText().contains("Android TV");
        }, "Bundled filters and WebView ready");
        assertNull("Filter initialization must succeed", device.findObject(By.res(packageName, "filter_retry")));
    }

    private void openSettingsFromHome() {
        device.pressDPadUp(); assertFocused("tv_address"); openSettingsFromAddress();
    }
    private void openSettingsFromAddress() {
        device.pressDPadRight(); assertFocused("tv_pointer");
        device.pressDPadRight(); assertFocused("tv_settings");
        device.pressDPadCenter(); required("settings_panel"); assertFocused("theme_toggle");
    }
    private UiObject2 required(String id) {
        UiObject2 found = device.wait(Until.findObject(By.res(packageName, id)), 15000);
        assertNotNull("Missing native view " + id, found); return found;
    }
    private void assertFocused(String id) {
        assertNotNull("Focus must reach " + id, device.wait(Until.findObject(By.res(packageName, id).focused(true)), 4000));
    }
    private void pageText(String text) {
        assertNotNull("Actual rendered page text " + text, device.wait(Until.findObject(By.text(text)), 15000));
    }
    private void await(BooleanSupplier condition, String label) throws Exception {
        long until = SystemClock.uptimeMillis() + 20000;
        while (SystemClock.uptimeMillis() < until) {
            if (condition.getAsBoolean()) return;
            Thread.sleep(100);
        }
        fail(label);
    }
    private void screenshot(String name) throws Exception {
        File dir = new File(target.getExternalFilesDir(null), "tv-evidence");
        assertTrue(dir.isDirectory() || dir.mkdirs());
        assertTrue(device.takeScreenshot(new File(dir, name + ".png")));
        device.dumpWindowHierarchy(new File(dir, name + ".xml"));
    }

    private void sendMouse(int action, float x, float y, int buttons) {
        long now = SystemClock.uptimeMillis();
        MotionEvent.PointerProperties properties = new MotionEvent.PointerProperties();
        properties.id = 0; properties.toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords coords = new MotionEvent.PointerCoords(); coords.x = x; coords.y = y; coords.pressure = buttons == 0 ? 0 : 1;
        MotionEvent event = MotionEvent.obtain(now, now, action, 1,
                new MotionEvent.PointerProperties[]{properties}, new MotionEvent.PointerCoords[]{coords},
                0, buttons, 1, 1, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        try { assertTrue("Android must accept real mouse input", instrumentation.getUiAutomation().injectInputEvent(event, true)); }
        finally { event.recycle(); }
        device.waitForIdle();
    }

    /** API31 public shell API + AOSP uinput; the production app has no test hooks. */
    private final class KernelMouse implements AutoCloseable {
        private static final String NAME = "Mouse TV native test pointer";
        private final InputManager inputManager = (InputManager) target.getSystemService(Context.INPUT_SERVICE);
        private final CountDownLatch registered = new CountDownLatch(1);
        private final AtomicInteger deviceId = new AtomicInteger(-1), moves = new AtomicInteger();
        private final AtomicReference<Point> lastPoint = new AtomicReference<>();
        private final StringBuilder trace = new StringBuilder();
        private final ByteArrayOutputStream toolOutput = new ByteArrayOutputStream();
        private Window observedWindow;
        private Window.Callback originalCallback, observerCallback;
        private ParcelFileDescriptor[] pipes;
        private OutputStream commands;
        private InputStream responses;
        private final InputManager.InputDeviceListener inputListener = new InputManager.InputDeviceListener() {
            @Override public void onInputDeviceAdded(int id) { checkDevice(id); }
            @Override public void onInputDeviceChanged(int id) { checkDevice(id); }
            @Override public void onInputDeviceRemoved(int id) {}
        };

        KernelMouse() throws Exception {
            if (Build.VERSION.SDK_INT < 31) throw new AssertionError("Native acceptance requires Android API31 uinput shell API");
            inputManager.registerInputDeviceListener(inputListener, new Handler(Looper.getMainLooper()));
            try {
                instrumentation.runOnMainSync(() -> {
                    View view = observedActivity.findViewById(black.mouse.tv.R.id.web_content);
                    assertNotNull("Observe actual WebView input", view);
                    Rect bounds = new Rect(); view.getGlobalVisibleRect(bounds);
                    record("WebView=" + bounds + " windowFocus=" + observedActivity.hasWindowFocus());
                    observedWindow = observedActivity.getWindow();
                    originalCallback = observedWindow.getCallback();
                    observerCallback = new MotionObserver(originalCallback);
                    // Observe the entire window: a newly attached hardware
                    // cursor can start over the toolbar, outside the WebView.
                    // Every callback is forwarded once, unchanged.
                    observedWindow.setCallback(observerCallback);
                });
                pipes = instrumentation.getUiAutomation().executeShellCommandRw("uinput -");
                responses = new ParcelFileDescriptor.AutoCloseInputStream(pipes[0]);
                commands = new ParcelFileDescriptor.AutoCloseOutputStream(pipes[1]);
                Thread drain = new Thread(() -> {
                    try {
                        byte[] bytes = new byte[1024]; int n;
                        while ((n = responses.read(bytes)) >= 0) {
                            synchronized (toolOutput) { toolOutput.write(bytes, 0, Math.min(n, Math.max(0, 8192 - toolOutput.size()))); }
                        }
                    }
                    catch (Exception closed) { /* EOF closes the virtual device. */ }
                }, "mouse-tv-uinput-output"); drain.setDaemon(true); drain.start();
                send("{\"id\":1,\"command\":\"register\",\"name\":\"" + NAME
                        + "\",\"vid\":4660,\"pid\":22136,\"bus\":\"usb\",\"configuration\":["
                        + "{\"type\":100,\"data\":[1,2]},"
                        + "{\"type\":101,\"data\":[272]},"
                        + "{\"type\":102,\"data\":[0,1]}]}");
                assertTrue("Android input stack must register the real virtual mouse", registered.await(15, TimeUnit.SECONDS));
            } catch (Throwable failed) { close(); throw failed; }
        }

        private void checkDevice(int id) {
            InputDevice candidate = InputDevice.getDevice(id);
            if (candidate != null && NAME.equals(candidate.getName()) && candidate.getVendorId() == 4660
                    && candidate.getProductId() == 22136 && candidate.supportsSource(InputDevice.SOURCE_MOUSE)) {
                record("Registered device=" + id + " sources=" + candidate.getSources());
                deviceId.set(id); registered.countDown();
            }
        }

        private void observe(MotionEvent event) {
            record("Motion device=" + event.getDeviceId() + " source=" + event.getSource()
                    + " action=" + event.getActionMasked() + " actionButton=" + event.getActionButton()
                    + " raw=" + event.getRawX() + "," + event.getRawY());
            if (event.getDeviceId() != deviceId.get() || !event.isFromSource(InputDevice.SOURCE_MOUSE)) return;
            // Window-level raw coordinates and UiAutomator bounds share display
            // pixels. Do not add a WebView origin to these coordinates.
            lastPoint.set(new Point(Math.round(event.getRawX()), Math.round(event.getRawY())));
            moves.incrementAndGet();
        }

        void moveInto(Rect button) throws Exception {
            Rect inside = new Rect(button);
            inside.inset(Math.min(20, button.width() / 4), Math.min(20, button.height() / 4));
            record("Target=" + button);
            // Move the actual system cursor, including when it starts at a
            // display edge. Synthetic hover from the earlier assertion does
            // not position Android's hardware PointerController.
            int[][] bootstrap = {{16, 16}, {-32, -32}, {32, 32}};
            for (int[] delta : bootstrap) {
                if (lastPoint.get() != null) break;
                move(delta[0], delta[1]);
                long deadline = SystemClock.uptimeMillis() + 1500;
                while (lastPoint.get() == null && SystemClock.uptimeMillis() < deadline) Thread.sleep(10);
            }
            assertNotNull("Receive actual uinput mouse motion in the Activity window", lastPoint.get());
            for (int i = 0; i < 70; i++) {
                Point current = lastPoint.get();
                if (inside.contains(current.x, current.y)) return;
                int dx = Math.max(-35, Math.min(35, Math.round((button.centerX() - current.x) / 3f)));
                int dy = Math.max(-35, Math.min(35, Math.round((button.centerY() - current.y) / 3f)));
                int before = moves.get();
                move(dx, dy);
                long deadline = SystemClock.uptimeMillis() + 400;
                while (moves.get() == before && SystemClock.uptimeMillis() < deadline) Thread.sleep(10);
                assertTrue("Real relative movement must deliver a new mouse event", moves.get() > before);
            }
            fail("Mouse pointer did not reach actual button bounds");
        }

        private void move(int dx, int dy) throws Exception {
            send("{\"id\":1,\"command\":\"inject\",\"events\":[2,0," + dx + ",2,1," + dy + ",0,0,0]}");
        }

        void click() throws Exception {
            send("{\"id\":1,\"command\":\"inject\",\"events\":[1,272,1,0,0,0]}");
            send("{\"id\":1,\"command\":\"delay\",\"duration\":50}");
            send("{\"id\":1,\"command\":\"inject\",\"events\":[1,272,0,0,0,0]}");
        }

        private void send(String json) throws Exception {
            record("Command=" + json);
            commands.write((json + "\n").getBytes(StandardCharsets.UTF_8)); commands.flush();
        }

        private void record(String line) {
            synchronized (trace) { if (trace.length() < 50000) trace.append(SystemClock.uptimeMillis()).append(' ').append(line).append('\n'); }
        }

        void writeDiagnostics() throws Exception {
            File dir = new File(target.getExternalFilesDir(null), "tv-evidence");
            assertTrue(dir.isDirectory() || dir.mkdirs());
            String events, output;
            synchronized (trace) { events = trace.toString(); }
            synchronized (toolOutput) { output = toolOutput.toString("UTF-8"); }
            String report = "device=" + deviceId.get() + " lastPoint=" + lastPoint.get() + " events=" + moves.get()
                    + "\n" + events + "\nuinput output:\n" + output + "\ndumpsys input:\n"
                    + device.executeShellCommand("dumpsys input");
            try (OutputStream out = new FileOutputStream(new File(dir, "pointer-input-state.txt"))) {
                out.write(report.getBytes(StandardCharsets.UTF_8));
            }
        }

        @Override public void close() throws Exception {
            inputManager.unregisterInputDeviceListener(inputListener);
            instrumentation.runOnMainSync(() -> {
                if (observedWindow != null && observedWindow.getCallback() == observerCallback) observedWindow.setCallback(originalCallback);
            });
            if (commands != null) commands.close();
            if (responses != null) responses.close();
        }

        private final class MotionObserver implements Window.Callback {
            private final Window.Callback delegate;
            MotionObserver(Window.Callback delegate) { this.delegate = delegate; }
            @Override public boolean dispatchGenericMotionEvent(MotionEvent event) { observe(event); return delegate.dispatchGenericMotionEvent(event); }
            @Override public boolean dispatchTouchEvent(MotionEvent event) { observe(event); return delegate.dispatchTouchEvent(event); }
            @Override public boolean dispatchKeyEvent(KeyEvent event) { return delegate.dispatchKeyEvent(event); }
            @Override public boolean dispatchKeyShortcutEvent(KeyEvent event) { return delegate.dispatchKeyShortcutEvent(event); }
            @Override public boolean dispatchTrackballEvent(MotionEvent event) { return delegate.dispatchTrackballEvent(event); }
            @Override public boolean dispatchPopulateAccessibilityEvent(AccessibilityEvent event) { return delegate.dispatchPopulateAccessibilityEvent(event); }
            @Override public View onCreatePanelView(int featureId) { return delegate.onCreatePanelView(featureId); }
            @Override public boolean onCreatePanelMenu(int featureId, Menu menu) { return delegate.onCreatePanelMenu(featureId, menu); }
            @Override public boolean onPreparePanel(int featureId, View view, Menu menu) { return delegate.onPreparePanel(featureId, view, menu); }
            @Override public boolean onMenuOpened(int featureId, Menu menu) { return delegate.onMenuOpened(featureId, menu); }
            @Override public boolean onMenuItemSelected(int featureId, MenuItem item) { return delegate.onMenuItemSelected(featureId, item); }
            @Override public void onWindowAttributesChanged(WindowManager.LayoutParams attrs) { delegate.onWindowAttributesChanged(attrs); }
            @Override public void onContentChanged() { delegate.onContentChanged(); }
            @Override public void onWindowFocusChanged(boolean hasFocus) { delegate.onWindowFocusChanged(hasFocus); }
            @Override public void onAttachedToWindow() { delegate.onAttachedToWindow(); }
            @Override public void onDetachedFromWindow() { delegate.onDetachedFromWindow(); }
            @Override public void onPanelClosed(int featureId, Menu menu) { delegate.onPanelClosed(featureId, menu); }
            @Override public boolean onSearchRequested() { return delegate.onSearchRequested(); }
            @Override public boolean onSearchRequested(SearchEvent event) { return delegate.onSearchRequested(event); }
            @Override public ActionMode onWindowStartingActionMode(ActionMode.Callback callback) { return delegate.onWindowStartingActionMode(callback); }
            @Override public ActionMode onWindowStartingActionMode(ActionMode.Callback callback, int type) { return delegate.onWindowStartingActionMode(callback, type); }
            @Override public void onActionModeStarted(ActionMode mode) { delegate.onActionModeStarted(mode); }
            @Override public void onActionModeFinished(ActionMode mode) { delegate.onActionModeFinished(mode); }
            @Override public void onProvideKeyboardShortcuts(List<KeyboardShortcutGroup> data, Menu menu, int deviceId) { delegate.onProvideKeyboardShortcuts(data, menu, deviceId); }
            @Override public void onPointerCaptureChanged(boolean hasCapture) { delegate.onPointerCaptureChanged(hasCapture); }
        }
    }

    private static final class FixtureServer implements AutoCloseable {
        private final ServerSocket server;
        private final byte[] video;
        private volatile boolean closed;
        final AtomicInteger normalImages = new AtomicInteger(), adImages = new AtomicInteger();
        final AtomicInteger dpadClicks = new AtomicInteger(), hidClicks = new AtomicInteger(), mouseClicks = new AtomicInteger(), videoRequests = new AtomicInteger();
        final AtomicInteger videoPlayed = new AtomicInteger();

        FixtureServer(Context context) throws Exception {
            server = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            try (InputStream input = context.getAssets().open("tv-fixture.mp4")) { video = readAll(input); }
        }
        String url(String path) { return "http://127.0.0.1:" + server.getLocalPort() + path; }
        void start() {
            Thread listener = new Thread(() -> {
                while (!closed) {
                    try {
                        Socket socket = server.accept();
                        Thread worker = new Thread(() -> serve(socket), "mouse-tv-fixture-request"); worker.setDaemon(true); worker.start();
                    } catch (Exception failure) { if (!closed) throw new RuntimeException(failure); }
                }
            }, "mouse-tv-fixture"); listener.setDaemon(true); listener.start();
        }
        private void serve(Socket socket) {
            try (Socket request = socket) {
                request.setSoTimeout(5000);
                InputStream input = request.getInputStream();
                ByteArrayOutputStream header = new ByteArrayOutputStream();
                int c, matched = 0;
                while (header.size() < 16384 && (c = input.read()) >= 0) {
                    header.write(c); matched = (c == "\r\n\r\n".charAt(matched)) ? matched + 1 : (c == '\r' ? 1 : 0);
                    if (matched == 4) break;
                }
                String headers = header.toString("US-ASCII");
                String first = headers.split("\r\n", 2)[0];
                String path = first.split(" ")[1].split("\\?", 2)[0];
                byte[] body; String mime = "text/html; charset=utf-8";
                if (path.equals("/normal.png") || path.startsWith("/ads/!rotator/")) {
                    if (path.startsWith("/ads/")) adImages.incrementAndGet(); else normalImages.incrementAndGet();
                    body = android.util.Base64.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPZkAAAAASUVORK5CYII=", 0); mime = "image/png";
                } else if (path.equals("/fixture.mp4")) { videoRequests.incrementAndGet(); body = video; mime = "video/mp4"; }
                else if (path.equals("/clicked-dpad")) { dpadClicks.incrementAndGet(); body = "ok".getBytes(StandardCharsets.UTF_8); mime = "text/plain"; }
                else if (path.equals("/clicked-hid")) { hidClicks.incrementAndGet(); body = "ok".getBytes(StandardCharsets.UTF_8); mime = "text/plain"; }
                else if (path.equals("/clicked-mouse")) { mouseClicks.incrementAndGet(); body = "ok".getBytes(StandardCharsets.UTF_8); mime = "text/plain"; }
                else if (path.equals("/video-playing")) { videoPlayed.incrementAndGet(); body = "ok".getBytes(StandardCharsets.UTF_8); mime = "text/plain"; }
                else { body = html(path).getBytes(StandardCharsets.UTF_8); }
                int start = 0, end = body.length - 1; boolean partial = false;
                if (mime.equals("video/mp4")) {
                    java.util.regex.Matcher range = java.util.regex.Pattern.compile("(?im)^Range: bytes=(\\d+)-(\\d*)").matcher(headers);
                    if (range.find()) { start = Integer.parseInt(range.group(1)); if (!range.group(2).isEmpty()) end = Math.min(end, Integer.parseInt(range.group(2))); partial = start <= end; }
                }
                OutputStream out = request.getOutputStream();
                String response = "HTTP/1.1 " + (partial ? "206 Partial Content" : "200 OK")
                        + "\r\nContent-Type: " + mime + "\r\nCache-Control: no-store\r\nConnection: close\r\nAccept-Ranges: bytes\r\n"
                        + (partial ? "Content-Range: bytes " + start + "-" + end + "/" + body.length + "\r\n" : "")
                        + "Content-Length: " + (partial ? end - start + 1 : body.length) + "\r\n\r\n";
                out.write(response.getBytes(StandardCharsets.US_ASCII));
                if (!first.startsWith("HEAD ")) out.write(body, partial ? start : 0, partial ? end - start + 1 : body.length);
                out.flush();
            } catch (Exception ignored) { /* WebView can cancel an old request during navigation. */ }
        }
        private String html(String path) {
            String content;
            if (path.equals("/network")) content = "<h1>NETWORK_READY</h1><img alt='normal' src='/normal.png'><img alt='blocked-fixture' src='/ads/!rotator/mouse-tv-test.png'>";
            else if (path.equals("/video")) content = "<video id='movie' src='/fixture.mp4' controls loop playsinline ontimeupdate=\"if(this.currentTime>0.4&&!this.dataset.reported){this.dataset.reported='yes';fetch('/video-playing')}\" style='width:100%;height:100%;background:#6b48ac'></video>"
                    + "<button class='center' onclick=\"this.remove();movie.play();movie.requestFullscreen()\">PLAY_FULLSCREEN</button>";
            else content = "<button class='center' onclick=\"this.textContent='DPAD_CLICKED';fetch('/clicked-dpad')\">DPAD_TARGET</button>"
                    + "<button style='position:absolute;left:5%;bottom:5%' onclick=\"this.textContent='HID_CLICKED';fetch('/clicked-hid')\">HID_TARGET</button>"
                    + "<button style='position:absolute;right:5%;bottom:5%' onclick=\"this.textContent='MOUSE_CLICKED';fetch('/clicked-mouse')\">MOUSE_TARGET</button>";
            return "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                    + "<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#17151d;color:white;font-family:sans-serif}"
                    + "button{font-size:22px;padding:22px;border:3px solid #fff;background:#6b48ac;color:white}"
                    + ".center{position:absolute;left:30%;top:35%;width:40%;height:30%}h1{padding:40px}</style></head><body>" + content + "</body></html>";
        }
        private static byte[] readAll(InputStream input) throws Exception {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int n;
            while ((n = input.read(buffer)) >= 0) bytes.write(buffer, 0, n); return bytes.toByteArray();
        }
        @Override public void close() throws Exception { closed = true; server.close(); }
    }
}
