package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaHandoffStateTest {
    @Test fun naturalPauseStopAndDeactivationShareOneDeadline() {
        val playback = MediaPlaybackState()
        val handoff = MediaHandoffState()
        playback.activated(); playback.played()
        assertTrue(handoff.begin(playback.playing, 100))
        playback.paused()
        assertFalse(handoff.begin(playback.playing, 200)); playback.stopped()
        assertFalse(handoff.begin(playback.playing, 300)); playback.deactivated()
        assertEquals(5_100L, handoff.deadlineMs)
        assertTrue(handoff.retained(5_099))
        assertFalse(playback.playing); assertFalse(playback.controllable)
        // The next engine media object may activate before it can really play.
        playback.activated()
        assertFalse(handoff.begin(playback.playing, 400))
        assertEquals(5_100L, handoff.deadlineMs)
        assertTrue(handoff.retained(400))
    }

    @Test fun repeatedCallbacksCannotRenewOrResurrectTheWindow() {
        val handoff = MediaHandoffState()
        assertTrue(handoff.begin(true, 100))
        assertFalse(handoff.begin(true, 5_000))
        assertFalse(handoff.retained(5_100))
        assertEquals(0L, handoff.remainingMs(5_101))
        assertFalse(handoff.begin(false, 6_000))
        handoff.clear()
        assertFalse(handoff.begin(false, 7_000))
        assertFalse(handoff.retained(7_000))
    }

    @Test fun idleMetadataActivationAndFocusInterruptionCannotArmHandoff() {
        val playback = MediaPlaybackState()
        val handoff = MediaHandoffState()
        assertFalse(handoff.begin(playback.playing, 0))
        playback.activated()
        assertFalse(handoff.begin(playback.playing, 10))
        playback.played(); playback.focusLost(true)
        assertFalse(handoff.begin(playback.playing, 20))
        assertFalse(handoff.armed)
    }

    @Test fun explicitCancellationWorksAfterThePlayerIsNoLongerControllable() {
        val playback = MediaPlaybackState()
        val handoff = MediaHandoffState()
        playback.activated(); playback.played(); handoff.begin(playback.playing, 100)
        playback.stopped(); playback.deactivated()
        assertFalse(playback.controllable); assertTrue(handoff.armed)
        handoff.clear()
        playback.userPaused()
        assertFalse(handoff.retained(101)); assertFalse(handoff.armed)
        assertFalse(handoff.begin(playback.playing, 102))
    }

    @Test fun expiryAndNewPlaybackKeepVisibilitySeparateFromPlaybackTruth() {
        val playback = MediaPlaybackState()
        val handoff = MediaHandoffState()
        val visibility = MediaVisibilityPolicy()
        playback.activated(); playback.played(); visibility.requestVisibility(false)
        handoff.begin(playback.playing, 100); playback.paused()
        assertTrue(visibility.mediaState(playback.playing, handoff.retained(101)))
        assertFalse(playback.playing)
        assertFalse(visibility.mediaState(playback.playing, handoff.retained(5_100)))
        handoff.clear(); playback.played()
        assertTrue(visibility.mediaState(playback.playing, handoff.retained(5_200)))
        assertTrue(handoff.begin(playback.playing, 5_300)); playback.paused()
        assertEquals(10_300L, handoff.deadlineMs)
    }
}
