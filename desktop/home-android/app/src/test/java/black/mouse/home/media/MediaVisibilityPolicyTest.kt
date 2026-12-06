package black.mouse.home.media

import org.junit.Assert.*
import org.junit.Test

class MediaVisibilityPolicyTest {
    @Test fun anIdlePageFollowsActualViewVisibility() {
        val policy = MediaVisibilityPolicy()
        assertTrue(policy.requestVisibility(true))
        assertFalse(policy.requestVisibility(false))
        assertFalse(policy.mediaState(false))
    }
    @Test fun activePlaybackSurvivesDetachAndRepeatedInactiveRequests() {
        val policy = MediaVisibilityPolicy()
        policy.requestVisibility(true); policy.mediaState(true)
        assertTrue(policy.requestVisibility(false))
        assertTrue(policy.requestVisibility(false))
        assertFalse("Pause restores the latest hidden request", policy.mediaState(false))
    }
    @Test fun pauseInAVisiblePageDoesNotHideThePage() {
        val policy = MediaVisibilityPolicy()
        policy.requestVisibility(true); policy.mediaState(true)
        assertTrue(policy.mediaState(false))
        assertFalse(policy.requestVisibility(false))
    }
    @Test fun clearingRetentionDoesNotReplayOrReactivateAHiddenPage() {
        val policy = MediaVisibilityPolicy()
        policy.requestVisibility(false)
        assertTrue(policy.mediaState(true))
        assertFalse(policy.mediaState(false))
        assertFalse(policy.requestVisibility(false))
    }
    @Test fun aClosedSessionCannotBeRevivedByLateMediaOrViewCallbacks() {
        val policy = MediaVisibilityPolicy()
        policy.requestVisibility(true); policy.mediaState(true); policy.close()
        assertFalse(policy.mediaState(true, true))
        assertFalse(policy.requestVisibility(true))
        assertTrue(policy.closed)
    }
    @Test fun platformInterruptionPreservesVisibilityUntilItsIntentEnds() {
        val policy = MediaVisibilityPolicy()
        policy.mediaState(true); policy.requestVisibility(false)
        assertTrue(policy.mediaState(false, true))
        assertTrue("A detached display must not create a site pause during interruption", policy.requestVisibility(false))
        assertFalse("Permanent loss/user pause/timeout clears retained intent", policy.mediaState(false, false))
    }
    @Test fun aPendingNativePlayDoesNotNeedToClaimActualPlayback() {
        val policy = MediaVisibilityPolicy()
        policy.requestVisibility(false)
        assertTrue(policy.mediaState(false, true))
        assertFalse("An unsuccessful bounded request returns to the real lifecycle", policy.mediaState(false, false))
    }
}
