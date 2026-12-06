package black.mouse.home.engine

import android.app.Activity
import android.graphics.Rect
import android.view.View
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import org.mozilla.geckoview.GeckoSession

/** Playback may retain Gecko activity; only the displayed page may start native prompt UI. */
internal fun canPresentPagePrompt(activity: Activity, controller: HomeController, session: GeckoSession): Boolean {
    if (activity.isFinishing || activity.isDestroyed || !activity.hasWindowFocus() ||
        (activity as? LifecycleOwner)?.lifecycle?.currentState != Lifecycle.State.RESUMED ||
        controller.overviewVisible || controller.activeSession !== session) return false
    val view = controller.visibleBrowserView() ?: return false
    return view.session === session && view.isAttachedToWindow && view.windowVisibility == View.VISIBLE &&
        view.getGlobalVisibleRect(Rect())
}
