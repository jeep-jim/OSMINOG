package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class PagePullRefreshGestureTest {
    private fun gesture() = PagePullRefreshGesture(8f, 96f, 500L)
    private fun begin(g: PagePullRefreshGesture, allowed: Boolean? = true): Long =
        g.begin(100f, 200f, 1000L).also { token -> allowed?.let { g.resolve(token, it) } }

    @Test fun deliberatePullReachesThresholdAndRefreshesExactlyOnce() {
        val g = gesture()
        begin(g)
        g.move(102f, 240f, 1100L)
        assertEquals(40f / 96f, g.progress, .0001f)
        g.move(104f, 296f, 1200L)
        assertEquals(1f, g.progress, .0001f)
        assertTrue(g.release(104f, 296f, 1210L))
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(104f, 296f, 1220L))
    }

    @Test fun tapAndShortPullNeverRefresh() {
        val g = gesture()
        begin(g)
        assertFalse(g.release(100f, 200f, 1100L))
        begin(g)
        g.move(100f, 295f, 1100L)
        assertTrue(g.progress < 1f)
        assertFalse(g.release(100f, 295f, 1200L))
    }

    @Test fun pendingReplyDoesNotArmAndReplyAfterReleaseCannotRefresh() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 340f, 1100L)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 340f, 1200L))
        g.resolve(token, true)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 340f, 1300L))
    }

    @Test fun replyDuringValidDragUsesOnlyThatGesture() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 320f, 1100L)
        g.resolve(token, true)
        assertEquals(1.25f, g.progress, .0001f)
        assertTrue(g.release(100f, 320f, 1700L))
    }

    @Test fun staleReplyCannotArmReplacementGesture() {
        val g = gesture()
        val old = begin(g, allowed = null)
        val current = g.begin(100f, 200f, 2000L)
        assertNotEquals(old, current)
        g.move(100f, 320f, 2100L)
        g.resolve(old, true)
        assertEquals(0f, g.progress, 0f)
        g.resolve(current, true)
        assertEquals(1.25f, g.progress, .0001f)
        assertTrue(g.release(100f, 320f, 2200L))
    }

    @Test fun deniedReplyCannotBeReversedByAnotherReply() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 320f, 1100L)
        g.resolve(token, false)
        g.resolve(token, true)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 320f, 1200L))
    }

    @Test fun releaseBelowThresholdCancelsPreviouslyArmedPull() {
        val g = gesture()
        begin(g)
        g.move(100f, 330f, 1100L)
        assertTrue(g.progress > 1f)
        // The final UP may contain movement absent from the last MOVE.
        assertFalse(g.release(100f, 280f, 1200L))
        assertEquals(0f, g.progress, 0f)
    }

    @Test fun initialUpwardMovementPermanentlyCancels() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 190f, 1100L)
        g.move(100f, 340f, 1200L)
        g.resolve(token, true)
        assertFalse(g.release(100f, 340f, 1300L))
    }

    @Test fun initialHorizontalAndAmbiguousDiagonalMovementsPermanentlyCancel() {
        for ((x, y) in listOf(112f to 201f, 112f to 212f, 108f to 212f)) {
            val g = gesture()
            begin(g)
            g.move(x, y, 1100L)
            g.move(100f, 340f, 1200L)
            assertFalse(g.release(100f, 340f, 1300L))
        }
    }

    @Test fun smallPointerNoiseDoesNotDetermineInitialDirection() {
        val g = gesture()
        begin(g)
        g.move(106f, 196f, 1050L)
        assertEquals(0f, g.progress, 0f)
        g.move(104f, 300f, 1100L)
        assertTrue(g.release(104f, 300f, 1200L))
    }

    @Test fun secondPointerCancelsEvenBeforeAnyMovement() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 200f, 1010L, pointerCount = 2)
        g.resolve(token, true)
        g.move(100f, 340f, 1100L)
        assertFalse(g.release(100f, 340f, 1200L))
    }

    @Test fun pinchCannotResumeAnAlreadyArmedPull() {
        val g = gesture()
        begin(g)
        g.move(100f, 320f, 1100L)
        g.move(100f, 320f, 1110L, pointerCount = 2)
        g.move(100f, 350f, 1200L, pointerCount = 1)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 350f, 1300L))
    }

    @Test fun stationaryLongPressBeforeDragCancels() {
        val g = gesture()
        begin(g)
        g.move(101f, 201f, 1400L)
        g.move(100f, 320f, 1500L)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 320f, 1600L))
    }

    @Test fun longPressDeadlineDoesNotCancelAnAlreadyStartedDrag() {
        val g = gesture()
        val token = begin(g, allowed = null)
        g.move(100f, 230f, 1100L)
        g.move(100f, 320f, 1700L)
        g.resolve(token, true)
        assertTrue(g.release(100f, 320f, 2000L))
    }

    @Test fun explicitCancellationClearsProgressAndRejectsLateReply() {
        val g = gesture()
        val token = begin(g)
        g.move(100f, 320f, 1100L)
        g.cancel()
        g.resolve(token, true)
        assertEquals(0f, g.progress, 0f)
        assertFalse(g.release(100f, 320f, 1200L))
        begin(g)
        g.move(100f, 320f, 1100L)
        assertTrue(g.release(100f, 320f, 1200L))
    }

    @Test fun progressIsBoundedForVeryLongPull() {
        val g = gesture()
        begin(g)
        g.move(100f, 2000f, 1100L)
        assertEquals(1.5f, g.progress, 0f)
        assertTrue(g.release(100f, 2000f, 1200L))
    }

    @Test fun invalidCoordinatesOrBackwardTimeCancel() {
        for (invalidX in listOf(Float.NaN, Float.POSITIVE_INFINITY)) {
            val g = gesture()
            begin(g)
            g.move(invalidX, 320f, 1100L)
            assertFalse(g.release(100f, 320f, 1200L))
        }
        val g = gesture()
        begin(g)
        g.move(100f, 320f, 1100L)
        assertFalse(g.release(100f, 320f, 1090L))
    }
}
