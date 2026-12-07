package black.mouse.home.media;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.UiThread;
import org.mozilla.geckoview.GeckoDisplay;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSessionSettings;

/** Observes the display normally owned by GeckoView or a preview surface. */
public abstract class DisplayTrackingGeckoSession extends GeckoSession {
    private GeckoDisplay acquiredDisplay;

    protected DisplayTrackingGeckoSession(GeckoSessionSettings settings) {
        super(settings);
    }

    @Override
    @UiThread
    @NonNull
    public synchronized GeckoDisplay acquireDisplay() {
        final GeckoDisplay display = super.acquireDisplay();
        acquiredDisplay = display;
        return display;
    }

    @Override
    @UiThread
    public synchronized void releaseDisplay(GeckoDisplay display) {
        // GeckoView may release its display on detach, then pass null here from
        // releaseSession. Keep Java's actual runtime semantics: the SDK accepts
        // null only when its own display is already null. A Kotlin non-null
        // override would throw before this superclass validation can run.
        super.releaseDisplay(display);
        if (acquiredDisplay == display) acquiredDisplay = null;
    }

    @Nullable
    protected final synchronized GeckoDisplay currentDisplayForCapture() {
        return acquiredDisplay;
    }

    protected final synchronized void clearDisplayForCapture() {
        acquiredDisplay = null;
    }
}
