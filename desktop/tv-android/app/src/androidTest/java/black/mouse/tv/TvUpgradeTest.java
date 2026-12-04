package black.mouse.tv;

import static org.junit.Assert.*;

import android.app.Instrumentation;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.webkit.CookieManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Disposable publisher fixture. Both methods deliberately use only Android APIs
 * that exist in the published 1.0.0 app, before and after the signed APK update. */
@RunWith(AndroidJUnit4.class)
public final class TvUpgradeTest {
    private static final String FIXTURE = "mouse-tv-published-one-upgrade-fixture";
    private static final String FILE = "mouse-tv-upgrade-fixture.bin";
    private static final String COOKIE_URL = "https://mouse-tv-upgrade.invalid/";
    private static final String COOKIE = "mouse_tv_upgrade=published_one_fixture";

    @Test public void seedPublishedOneState() throws Exception {
        Context target = target("1.0.0", 1);
        assertTrue(target.getSharedPreferences("mouse-tv", Context.MODE_PRIVATE).edit()
                .putBoolean("dark", false).putBoolean("keyboard-russian", true)
                .putString("upgrade-fixture-id", FIXTURE).commit());
        assertTrue(target.getSharedPreferences("mouse_tv_filter", Context.MODE_PRIVATE).edit()
                .putBoolean("enabled", false)
                .putStringSet("exempt_hosts", new HashSet<>(Arrays.asList("mouse-tv-upgrade.invalid"))).commit());
        try (FileOutputStream output = new FileOutputStream(new File(target.getFilesDir(), FILE))) {
            output.write(payload());
            output.getFD().sync();
        }
        CountDownLatch saved = new CountDownLatch(1);
        AtomicReference<Boolean> accepted = new AtomicReference<>(false);
        instrumentation().runOnMainSync(() -> {
            CookieManager manager = CookieManager.getInstance();
            manager.setAcceptCookie(true);
            manager.setCookie(COOKIE_URL, COOKIE + "; Path=/; Secure; Max-Age=86400; SameSite=Lax", value -> {
                accepted.set(value);
                manager.flush();
                saved.countDown();
            });
        });
        assertTrue("Owned fixture cookie completed", saved.await(20, TimeUnit.SECONDS));
        assertEquals(Boolean.TRUE, accepted.get());
        verifyData(target);
        receipt(target, "before", "1.0.0", 1);
    }

    @Test public void verifyPublishedOneStateAfterUpgrade() throws Exception {
        Context target = target("1.0.1", 2);
        verifyData(target);
        receipt(target, "after", "1.0.1", 2);
    }

    private static Instrumentation instrumentation() {
        return InstrumentationRegistry.getInstrumentation();
    }

    private static Context target(String version, long code) throws Exception {
        Context target = instrumentation().getTargetContext();
        assertEquals("Actual production TV package", "black.mouse.tv", target.getPackageName());
        PackageInfo installed = target.getPackageManager().getPackageInfo(target.getPackageName(), 0);
        assertEquals(version, installed.versionName);
        assertEquals(code, Build.VERSION.SDK_INT >= 28 ? installed.getLongVersionCode() : installed.versionCode);
        return target;
    }

    private static byte[] payload() {
        byte[] value = new byte[4099];
        for (int i = 0; i < value.length; i++) value[i] = (byte) ((i * 29 + 17) % 251);
        return value;
    }

    private static String digest(byte[] value) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(value);
        StringBuilder hex = new StringBuilder();
        for (byte part : hash) hex.append(String.format(java.util.Locale.ROOT, "%02x", part & 255));
        return hex.toString();
    }

    private static void verifyData(Context target) throws Exception {
        android.content.SharedPreferences preferences = target.getSharedPreferences("mouse-tv", Context.MODE_PRIVATE);
        assertEquals(FIXTURE, preferences.getString("upgrade-fixture-id", null));
        assertFalse("Existing light theme survived", preferences.getBoolean("dark", true));
        assertTrue("Existing Russian keyboard survived", preferences.getBoolean("keyboard-russian", false));
        android.content.SharedPreferences filters = target.getSharedPreferences("mouse_tv_filter", Context.MODE_PRIVATE);
        assertFalse("Existing filter setting survived", filters.getBoolean("enabled", true));
        assertEquals(new HashSet<>(Arrays.asList("mouse-tv-upgrade.invalid")), filters.getStringSet("exempt_hosts", null));
        File file = new File(target.getFilesDir(), FILE);
        assertEquals(4099, file.length());
        byte[] contents = new byte[4099];
        try (FileInputStream input = new FileInputStream(file)) {
            int offset = 0;
            while (offset < contents.length) {
                int count = input.read(contents, offset, contents.length - offset);
                assertTrue("Whole fixture file remains readable", count > 0);
                offset += count;
            }
            assertEquals(-1, input.read());
        }
        assertArrayEquals(payload(), contents);
        AtomicReference<String> cookies = new AtomicReference<>();
        instrumentation().runOnMainSync(() -> cookies.set(CookieManager.getInstance().getCookie(COOKIE_URL)));
        assertNotNull("Persisted owned WebView cookie", cookies.get());
        assertTrue(Arrays.asList(cookies.get().split(";\\s*")).contains(COOKIE));
    }

    private static void receipt(Context target, String phase, String version, long code) throws Exception {
        PackageInfo installed = target.getPackageManager().getPackageInfo(target.getPackageName(), 0);
        JSONObject value = new JSONObject();
        value.put("schema", "mouse-tv-one-to-two-state/v1");
        value.put("fixture", FIXTURE);
        value.put("phase", phase);
        value.put("applicationId", target.getPackageName());
        value.put("version", version);
        value.put("versionCode", code);
        value.put("uid", installed.applicationInfo.uid);
        value.put("firstInstallTime", installed.firstInstallTime);
        value.put("lightTheme", true);
        value.put("russianKeyboard", true);
        value.put("filterDisabled", true);
        value.put("siteExceptionPreserved", true);
        value.put("nativeFileBytes", payload().length);
        value.put("nativeFileSha256", digest(payload()));
        value.put("webViewCookiePreserved", true);
        value.put("physicalTvVerified", false);
        value.put("passed", true);
        File folder = new File(target.getExternalFilesDir(null), "tv-upgrade-evidence");
        assertTrue(folder.isDirectory() || folder.mkdirs());
        try (FileOutputStream output = new FileOutputStream(new File(folder, phase + ".json"))) {
            output.write((value.toString(2) + "\n").getBytes(StandardCharsets.UTF_8));
            output.getFD().sync();
        }
    }
}
