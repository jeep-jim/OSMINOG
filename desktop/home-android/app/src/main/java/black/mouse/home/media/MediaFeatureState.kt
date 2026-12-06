package black.mouse.home.media

/** One owned GeckoSession's feature cache; a missing report is distinct from explicit NONE. */
internal class MediaFeatureState(private val initialFeatures: Long) {
    private var reportedFeatures: Long? = null
    val value: Long get() = reportedFeatures ?: initialFeatures

    // Keep reports across playback activation changes. Gecko only sends changes,
    // so an unchanged playlist must not lose its reported next/previous actions.
    fun report(features: Long) { reportedFeatures = features }
}
