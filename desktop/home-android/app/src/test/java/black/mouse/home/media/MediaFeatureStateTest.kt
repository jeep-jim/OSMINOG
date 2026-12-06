package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaFeatureStateTest {
    // Feature values from the pinned Gecko public API: transport, seek and focus.
    private val defaults = 0x23fL
    private val next = 1L shl 7
    private val previous = 1L shl 8
    private val skipAd = 1L shl 6

    @Test fun missingReportUsesOnlyInitialEngineCommands() {
        val features = MediaFeatureState(defaults)
        assertEquals(defaults, features.value)
        assertEquals(0L, features.value and (next or previous or skipAd))
    }

    @Test fun explicitNoneDoesNotRestoreInitialCommands() {
        val features = MediaFeatureState(defaults)
        features.report(defaults or next)
        features.report(0L)
        assertEquals(0L, features.value)
        assertEquals("Repeated reads must keep an explicit NONE", 0L, features.value)
    }

    @Test fun actualReportReplacesInsteadOfUnioningInitialCommands() {
        val features = MediaFeatureState(defaults)
        features.report(next)
        assertEquals(next, features.value)
        assertEquals(0L, features.value and defaults)
        features.report(defaults or previous)
        assertEquals(defaults or previous, features.value)
        assertEquals(0L, features.value and next)
    }

    @Test fun earlyReportSurvivesTheSamePlayersReactivationWithoutStartingIt() {
        val features = MediaFeatureState(defaults)
        val playback = MediaPlaybackState()
        features.report(defaults or next or previous)
        assertFalse(playback.active); assertFalse(playback.playing)
        playback.activated(); playback.played(); playback.paused(); playback.stopped()
        playback.deactivated(); playback.activated()
        assertEquals(defaults or next or previous, features.value)
        assertFalse(playback.playing)
        assertFalse(playback.takeFocusResume())
    }

    @Test fun anInactiveSourcesNewReportRemovesTheOldPlaylistsActions() {
        val features = MediaFeatureState(defaults)
        val playback = MediaPlaybackState()
        playback.activated(); playback.played()
        features.report(defaults or next or previous)
        playback.deactivated()
        features.report(defaults)
        playback.activated()
        assertEquals(defaults, features.value)
        assertFalse(playback.playing)
    }

    @Test fun replacementSourceCannotInheritTheDetachedSourcesReports() {
        val oldSource = MediaFeatureState(defaults)
        oldSource.report(defaults or next or previous)
        val replacementSource = MediaFeatureState(defaults)
        oldSource.report(0L)
        assertEquals(defaults, replacementSource.value)
        replacementSource.report(previous)
        assertEquals(previous, replacementSource.value)
        assertEquals(0L, oldSource.value)
    }
}
