package black.mouse.tv.filter;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;

/**
 * Android adapter for the immutable native matcher. Construct on a background
 * executor, publish only after it returns, and display a visible error if it
 * throws. Construction performs local I/O/verification only, never networking.
 */
public final class FilterEngine {
    private static final int MAX_ASSET_BYTES = 8 * 1024 * 1024;
    // The packaged lists and compiled matcher are immutable for this process.
    // Recreating TV Activities must not retain/compile another large rule graph.
    // Only the matcher is shared; each adapter reloads its persisted policy.
    private static RuleMatcher processMatcher;
    private final SharedPreferences preferences;
    private final FilterPolicy policy;
    private final RuleMatcher matcher;

    public FilterEngine(Context context) throws IOException {
        Context app = context.getApplicationContext();
        if (app == null) app = context;
        matcher = bundledMatcher(app.getAssets());
        preferences = app.getSharedPreferences("mouse_tv_filter", Context.MODE_PRIVATE);
        policy = new FilterPolicy(matcher, preferences.getBoolean("enabled", true),
                preferences.getStringSet("exempt_hosts", Collections.emptySet()));
    }

    private static synchronized RuleMatcher bundledMatcher(AssetManager assets) throws IOException {
        if (processMatcher != null) return processMatcher;
        try {
            JSONObject provenance = new JSONObject(decode(readAsset(assets, "provenance.json", 64 * 1024)));
            if (provenance.getInt("schema") != 1) throw new IOException("Unknown filter asset schema");
            JSONObject files = provenance.getJSONObject("files");
            String easylist = verifiedAsset(assets, files, "easylist.txt");
            String ruadlist = verifiedAsset(assets, files, "ruadlist.txt");
            validateList(easylist);
            validateList(ruadlist);
            PublicSuffixes suffixes = PublicSuffixes.read(new StringReader(verifiedAsset(assets, files, "public-suffixes.txt")));
            RuleMatcher loaded = RuleMatcher.compile(suffixes, Arrays.asList(easylist, ruadlist));
            if (loaded.blockingRuleCount < 10) throw new IOException("No usable bundled blocking rules");
            processMatcher = loaded;
            return loaded;
        } catch (JSONException | IllegalArgumentException e) {
            throw new IOException("Invalid bundled filter assets", e);
        }
    }

    public boolean shouldBlock(String requestUrl, String pageUrl, String resourceType) {
        return shouldBlock(requestUrl, pageUrl, resourceType, false);
    }

    public boolean shouldBlock(String requestUrl, String pageUrl, String resourceType, boolean mainFrame) {
        return policy.shouldBlock(requestUrl, pageUrl, resourceType, mainFrame);
    }

    public String cosmeticCss(String pageUrl) { return policy.cosmeticCss(pageUrl); }
    public boolean isEnabled() { return policy.isEnabled(); }
    public boolean isSiteExempt(String pageUrl) { return policy.isSiteExempt(pageUrl); }
    public int getRuleCount() { return matcher.networkRuleCount; }
    public int getBlockingRuleCount() { return matcher.blockingRuleCount; }

    public synchronized void setEnabled(boolean enabled) {
        policy.setEnabled(enabled);
        persist();
    }

    public synchronized void setSiteExempt(String pageUrl, boolean exempt) {
        policy.setSiteExempt(pageUrl, exempt);
        persist();
    }

    private void persist() {
        FilterPolicy.Settings current = policy.snapshot();
        preferences.edit().putBoolean("enabled", current.enabled).putStringSet("exempt_hosts", current.exemptHosts).apply();
    }

    /** The URL is accepted for adapter compatibility, but is not used to guess a resource type. */
    public static String inferResourceType(String requestUrl, Map<String, String> requestHeaders) {
        return RequestTypes.infer(requestHeaders);
    }

    private static String verifiedAsset(AssetManager assets, JSONObject files, String name) throws IOException, JSONException {
        JSONObject record = files.getJSONObject(name);
        int expectedBytes = record.getInt("bytes");
        String expectedSha = record.getString("sha256");
        if (expectedBytes < 1 || expectedBytes > MAX_ASSET_BYTES || !expectedSha.matches("[a-f0-9]{64}")) {
            throw new IOException("Invalid filter asset metadata: " + name);
        }
        byte[] bytes = readAsset(assets, name, MAX_ASSET_BYTES);
        if (bytes.length != expectedBytes || !sha256(bytes).equals(expectedSha)) throw new IOException("Filter checksum mismatch: " + name);
        return decode(bytes);
    }

    private static byte[] readAsset(AssetManager assets, String name, int maxBytes) throws IOException {
        try (InputStream input = assets.open("filter/" + name); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[16 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (output.size() + read > maxBytes) throw new IOException("Oversized filter asset: " + name);
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        }
    }

    private static String decode(byte[] bytes) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
    }

    private static String sha256(byte[] bytes) throws IOException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder hex = new StringBuilder(64);
            for (byte value : digest) hex.append(Character.forDigit((value & 255) >>> 4, 16)).append(Character.forDigit(value & 15, 16));
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException("SHA-256 unavailable", e);
        }
    }

    private static void validateList(String text) throws IOException {
        if (!(text.startsWith("[Adblock") || text.startsWith("\uFEFF[Adblock"))) throw new IOException("Invalid subscription header");
        int lines = 1;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\n') lines++;
            if ((c < 32 && c != '\n' && c != '\r' && c != '\t') || c == 127) throw new IOException("Invalid subscription text");
        }
        if (lines < 50 || lines > 250000) throw new IOException("Incomplete subscription");
    }
}
