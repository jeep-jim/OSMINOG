package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaHandoffCancellationTest {
    @Test fun userPauseStopFocusLossAndDetachCancelWithoutLateRearming() {
        val cancellations = listOf<(MediaPlaybackState) -> Unit>(
            { it.userPaused() }, { it.stopped() }, { it.focusLost(false) }, { it.deactivated() }
        )
        for (cancelState in cancellations) {
            val state = MediaPlaybackState()
            val handoff = MediaHandoffState()
            state.activated(); state.played()
            handoff.begin(state.playing, 100); state.paused()
            handoff.clear(); cancelState(state)
            assertFalse(handoff.retained(101))
            assertFalse("A late old pause/stop cannot reinstate the canceled intent",
                handoff.begin(state.playing, 102))
            state.paused(); state.stopped(); state.deactivated()
            assertFalse(handoff.begin(state.playing, 103))
            assertFalse(state.playing); assertFalse(state.takeFocusResume())
        }
    }

    @Test fun focusLossDuringHandoffCannotCreateAutomaticResumePermission() {
        val state = MediaPlaybackState()
        val handoff = MediaHandoffState()
        state.activated(); state.played()
        handoff.begin(state.playing, 100); state.paused(); state.stopped()
        handoff.clear(); state.focusLost(true)
        assertFalse(state.takeFocusResume())
        assertFalse(state.playing)
        assertFalse(handoff.retained(200))
    }
}
