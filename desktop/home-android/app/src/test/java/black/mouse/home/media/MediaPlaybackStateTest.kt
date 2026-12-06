package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaPlaybackStateTest {
    @Test fun metadataAndActivityVisibilityCannotStartPlayback() {
        val state = MediaPlaybackState()
        state.played()
        assertFalse(state.playing)
        state.activated()
        assertFalse(state.playing)
        assertFalse(state.controllable)
    }
    @Test fun transientLossResumesOnlyInterruptedPlayback() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.focusLost(true); state.paused()
        assertFalse(state.playing)
        assertTrue(state.takeFocusResume())
        assertFalse("Focus gain alone never asserts actual playback", state.playing)
        assertFalse(state.takeFocusResume())
        state.played(); assertTrue(state.playing)
        assertFalse(state.resuming)
    }
    @Test fun requestedPlayRetainsFocusWithoutClaimingPlayback() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.userPaused(); state.requestedPlay()
        assertTrue(state.resuming); assertFalse(state.playing)
        state.played(); assertFalse(state.resuming); assertTrue(state.playing)
    }
    @Test fun explicitPauseDuringAnInterruptionCancelsResume() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.focusLost(true); state.userPaused()
        assertFalse(state.takeFocusResume())
        assertTrue("A user can still press play later", state.controllable)
    }
    @Test fun expiredResumeCannotClaimPlaybackOrRetainAnInterruption() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.focusLost(true); state.takeFocusResume()
        state.resumeExpired()
        assertFalse(state.resuming); assertFalse(state.interrupted); assertFalse(state.playing)
        assertTrue("Timeout still permits a later explicit user Play", state.controllable)
    }
    @Test fun permanentLossCannotAutoResume() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.focusLost(true); state.focusLost(false)
        assertFalse(state.takeFocusResume()); assertFalse(state.playing)
    }
    @Test fun PausedBeforeCallDoesNotStartAfterCall() {
        val state = MediaPlaybackState()
        state.activated(); state.played(); state.userPaused(); state.focusLost(true)
        assertFalse(state.takeFocusResume())
    }
    @Test fun closeAndStopInvalidatePendingResume() {
        for (close in listOf(false, true)) {
            val state = MediaPlaybackState()
            state.activated(); state.played(); state.focusLost(true)
            if (close) state.deactivated() else state.stopped()
            assertFalse(state.controllable); assertFalse(state.takeFocusResume())
        }
    }
    @Test fun siteMetadataIsBoundedAndRemovesControlFormatting() {
        assertEquals("abc", mediaText("\n a\u202Ebc\r\t "))
        assertEquals(200, mediaText("x".repeat(1000)).length)
        assertEquals("", mediaText(null))
    }
    @Test fun untrustedDurationsCannotOverflowOrBecomeNegative() {
        assertNull(mediaMillis(Double.NaN)); assertNull(mediaMillis(Double.POSITIVE_INFINITY))
        assertNull(mediaMillis(-1.0)); assertEquals(1250L, mediaMillis(1.25))
        assertTrue(mediaMillis(Double.MAX_VALUE)!! >= 0L)
    }
}
