package black.mouse.home.port;

import android.app.Activity;
import android.graphics.Rect;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import black.mouse.home.MainActivity;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;

/**
 * A local, revocable grant for Home's ordinary visible web viewport only.
 * This does not grant Port control: the existing paired-session, capture,
 * accessibility and per-session consent checks still run for every input.
 */
public final class PortBrowserAccess {
    private static volatile Snapshot current;
    private static long nextGeneration;

    private PortBrowserAccess() {}

    /** Call on the UI thread. Passing false or null revokes pending input. */
    public static void update(Activity activity, boolean enabled, Rect screenBounds) {
        if (activity == null) return;
        if (!enabled || screenBounds == null || screenBounds.isEmpty()
                || !"black.mouse.home.MainActivity".equals(activity.getClass().getName())
                || !usable(activity)) {
            clear(activity);
            return;
        }
        View decor = activity.getWindow().getDecorView();
        Rect visible = new Rect();
        if (!decor.getGlobalVisibleRect(visible) || !visible.contains(screenBounds)) {
            clear(activity);
            return;
        }
        // Bind to the actual attached Gecko host, not a class-name/rectangle
        // heuristic. Gecko's virtual root may report clipped/rounded bounds,
        // while its framework source identity is the host View's identity.
        View host = ((MainActivity) activity).visibleSharedBrowser();
        Rect hostBounds = new Rect();
        if (host == null || !host.isAttachedToWindow() || host.getRootView() != decor
                || !host.getGlobalVisibleRect(hostBounds) || !hostBounds.equals(screenBounds)) {
            clear(activity);
            return;
        }
        AccessibilityNodeInfo node = host.createAccessibilityNodeInfo();
        if (node == null) { clear(activity); return; }
        try {
            int windowId = node.getWindowId();
            if (windowId < 0 || !activity.getPackageName().contentEquals(node.getPackageName() == null ? "" : node.getPackageName())) {
                clear(activity);
                return;
            }
            Snapshot previous = current;
            if (previous != null && previous.owner.get() == activity && previous.host.get() == host
                    && previous.windowId == windowId && previous.bounds.equals(screenBounds)
                    && previous.webIdentity.equals(node)) return;
            current = new Snapshot(activity, host, screenBounds, node, ++nextGeneration);
            if (previous != null) previous.release();
            cancelPending();
        } finally { node.recycle(); }
    }

    /** Revocation is owner-specific, so a destroyed old Activity cannot revoke a new one. */
    public static void clear(Activity activity) {
        Snapshot previous = current;
        if (previous != null && previous.owner.get() == activity) {
            current = null;
            ++nextGeneration;
            previous.release();
            cancelPending();
        }
    }

    private static void cancelPending() {
        PortService service = PortService.current;
        if (service != null) service.cancelInput("screen-changed");
    }

    private static boolean usable(Activity activity) {
        if (activity.isFinishing() || activity.isDestroyed() || activity.getWindow() == null) return false;
        View decor = activity.getWindow().getDecorView();
        return decor.isAttachedToWindow() && decor.isShown() && decor.hasWindowFocus();
    }

    static Snapshot snapshot() {
        Snapshot value = current;
        Activity owner = value == null ? null : value.owner.get();
        View host = value == null ? null : value.host.get();
        Rect visible = new Rect();
        return owner != null && usable(owner) && host != null && host.isAttachedToWindow() && host.isShown()
                && host.getRootView() == owner.getWindow().getDecorView()
                && host.getGlobalVisibleRect(visible) && value.bounds.equals(visible) ? value : null;
    }

    static boolean isCurrent(long generation) {
        Snapshot value = snapshot();
        return value != null && value.generation == generation;
    }

    static final class Snapshot {
        final WeakReference<Activity> owner;
        final WeakReference<View> host;
        final AccessibilityNodeInfo webIdentity;
        final String packageName;
        final Rect bounds;
        final int windowId;
        final long generation;
        Snapshot(Activity activity, View host, Rect bounds, AccessibilityNodeInfo identity, long generation) {
            owner = new WeakReference<>(activity);
            this.host = new WeakReference<>(host);
            webIdentity = AccessibilityNodeInfo.obtain(identity);
            packageName = activity.getPackageName();
            this.bounds = new Rect(bounds);
            this.windowId = identity.getWindowId();
            this.generation = generation;
        }
        boolean owns(AccessibilityNodeInfo node) {
            return node != null && node.getWindowId() == windowId
                && packageName.contentEquals(node.getPackageName() == null ? "" : node.getPackageName());
        }
        boolean isWebRoot(AccessibilityNodeInfo node) { return owns(node) && webIdentity.equals(node); }
        void release() { webIdentity.recycle(); }
    }

    static final class Scope implements AutoCloseable {
        final Snapshot grant;
        final AccessibilityNodeInfo webRoot;
        final List<Rect> nativeAreas;
        Scope(Snapshot grant, AccessibilityNodeInfo webRoot, List<Rect> nativeAreas) {
            this.grant = grant; this.webRoot = webRoot; this.nativeAreas = nativeAreas;
        }
        boolean contains(Rect span) { return isCurrent(grant.generation) && grant.bounds.contains(span); }
        @Override public void close() { webRoot.recycle(); }
    }

    private static boolean web(AccessibilityNodeInfo node) {
        CharSequence name = node.getClassName();
        return "android.webkit.WebView".contentEquals(name == null ? "" : name)
            || "black.mouse.home.engine.HomeGeckoView".contentEquals(name == null ? "" : name)
            || "org.mozilla.geckoview.GeckoView".contentEquals(name == null ? "" : name);
    }

    /** Find one actual native web subtree; unknown or ambiguous native trees are denied. */
    static Scope forRoot(AccessibilityNodeInfo root) {
        Snapshot grant = snapshot();
        if (grant == null) return null;
        List<AccessibilityNodeInfo> queue = new ArrayList<>();
        List<Rect> nativeAreas = new ArrayList<>();
        AccessibilityNodeInfo found = null;
        queue.add(root);
        int at = 0;
        try {
            if (!grant.owns(root)) return null;
            while (at < queue.size()) {
                if (at >= 512 || queue.size() > 512) return null;
                AccessibilityNodeInfo node = queue.get(at++);
                Rect bounds = new Rect(); node.getBoundsInScreen(bounds);
                if (!node.isVisibleToUser()) continue;
                if (grant.isWebRoot(node)) {
                    if (Rect.intersects(grant.bounds, bounds) && !PortAccessibility.secure(node)) {
                        if (found != null) return null;
                        found = AccessibilityNodeInfo.obtain(node);
                    } else if (Rect.intersects(grant.bounds, bounds)) nativeAreas.add(bounds);
                    // DOM nodes are checked separately; do not consume the native-tree budget with the page.
                    continue;
                }
                if (web(node)) {
                    // Another WebView, including one with matching bounds or a
                    // matching class name, cannot impersonate the granted host.
                    if (Rect.intersects(grant.bounds, bounds)) nativeAreas.add(bounds);
                    continue;
                }
                if (PortAccessibility.secure(node) || !grant.owns(node)
                        || node.isClickable() || node.isEditable() || node.isCheckable()) {
                    if (Rect.intersects(grant.bounds, bounds)) nativeAreas.add(bounds);
                }
                int children = node.getChildCount();
                if (queue.size() + children > 512) return null;
                for (int i = 0; i < children; i++) {
                    AccessibilityNodeInfo child = node.getChild(i);
                    if (child == null) return null;
                    queue.add(child);
                }
            }
            if (found == null || !isCurrent(grant.generation)) return null;
            Scope result = new Scope(grant, found, nativeAreas); found = null; return result;
        } catch (RuntimeException staleNode) {
            // A changing/vanished accessibility tree cannot authorize input.
            return null;
        } finally {
            if (found != null) found.recycle();
            for (AccessibilityNodeInfo node : queue) if (node != root) node.recycle();
        }
    }

    /** Native address, account, password and permission controls have no web ancestor. */
    static boolean allowsTextNode(AccessibilityNodeInfo node, long generation) {
        Snapshot grant = snapshot();
        if (grant == null || grant.generation != generation) return false;
        AccessibilityNodeInfo cursor = null;
        try {
            if (!grant.owns(node)) return false;
            Rect bounds = new Rect(); node.getBoundsInScreen(bounds);
            if (bounds.isEmpty() || !grant.bounds.contains(bounds)) return false;
            cursor = AccessibilityNodeInfo.obtain(node);
            for (int depth = 0; depth < 64 && cursor != null; depth++) {
                if (!grant.owns(cursor) || PortAccessibility.secure(cursor) || !cursor.isVisibleToUser()) return false;
                if (grant.isWebRoot(cursor)) {
                    cursor.getBoundsInScreen(bounds);
                    return Rect.intersects(grant.bounds, bounds) && isCurrent(generation);
                }
                AccessibilityNodeInfo parent = cursor.getParent(); cursor.recycle(); cursor = parent;
            }
            return false;
        } catch (RuntimeException staleNode) {
            return false;
        } finally { if (cursor != null) cursor.recycle(); }
    }

    /** Text actions also reject native overlays covering an otherwise ordinary DOM field. */
    static boolean allowsTextNode(AccessibilityNodeInfo node, long generation, AccessibilityNodeInfo windowRoot) {
        if (!allowsTextNode(node, generation)) return false;
        try (Scope scope = forRoot(windowRoot)) {
            if (scope == null || scope.grant.generation != generation) return false;
            Rect bounds = new Rect(); node.getBoundsInScreen(bounds);
            if (!scope.contains(bounds)) return false;
            for (Rect nativeArea : scope.nativeAreas) if (Rect.intersects(nativeArea, bounds)) return false;
            return isCurrent(generation);
        } catch (RuntimeException staleNode) { return false; }
    }
}
