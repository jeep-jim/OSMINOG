package black.mouse.home.media

import android.content.Context
import android.content.Intent
import android.net.Uri
import black.mouse.home.MainActivity

/** An in-process ownership token, not a saved URL or a request to restart playback. */
internal object MediaSourceRoute {
    const val ACTION_OPEN = "black.mouse.home.media.OPEN_SOURCE"
    private const val EXTRA_OWNER = "mediaOwner"
    private const val EXTRA_SOURCE = "mediaSource"

    fun intent(context: Context, ownerId: String, sourceId: String): Intent =
        Intent(context, MainActivity::class.java).setAction(ACTION_OPEN)
            .setData(Uri.Builder().scheme("mouse-media").authority("source")
                .appendPath(ownerId).appendPath(sourceId).build())
            .putExtra(EXTRA_OWNER, ownerId).putExtra(EXTRA_SOURCE, sourceId)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)

    fun sourceId(intent: Intent, ownerId: String): String? =
        intent.takeIf { it.action == ACTION_OPEN && it.getStringExtra(EXTRA_OWNER) == ownerId }
            ?.getStringExtra(EXTRA_SOURCE)?.takeIf { it.isNotBlank() && it.length <= 128 }
}
