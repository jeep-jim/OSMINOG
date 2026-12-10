package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class BrowserControlsScrollTest {
    @Test fun shortReverseRestoresControlsBeforeFingerUp() {
        val controls = BrowserControlsScroll(48)
        controls.scroll(90)
        assertTrue("Pointer scrolling must not resize the viewport", controls.visible)
        assertFalse(controls.settle())
        controls.scroll(92)
        controls.scroll(85)
        assertFalse("Ignore jitter during a fling", controls.visible)
        controls.scroll(84)
        assertTrue("Show on the short reverse drag itself", controls.visible)
        assertTrue(controls.settle())
    }
    @Test fun reversalWithinOneDragCancelsPendingHide() {
        val controls = BrowserControlsScroll(48)
        controls.scroll(180)
        controls.scroll(171)
        assertTrue(controls.settle())
        controls.scroll(220)
        assertFalse(controls.settle())
        controls.anchor(25)
        assertFalse("Viewport clamp is not a gesture", controls.visible)
        controls.scroll(0)
        assertTrue(controls.visible)
    }
    @Test fun jitterAndHorizontalOnlyMovementKeepTheCurrentState() {
        val controls = BrowserControlsScroll(48)
        listOf(3,6,5,8,7,9,9).forEach(controls::scroll)
        assertTrue(controls.settle())
        controls.scroll(100); assertFalse(controls.settle())
        listOf(100,102,99,101,98).forEach(controls::scroll)
        assertFalse(controls.settle())
    }
    @Test fun restoredScrollPositionDoesNotReverseTheFirstUpwardGesture() {
        val controls = BrowserControlsScroll(48)
        controls.reset(800)
        controls.scroll(700)
        assertTrue(controls.settle())
        controls.scroll(800); assertFalse(controls.settle())
        controls.scroll(0); assertTrue(controls.settle())
    }
    @Test fun pageSelectionAndExplicitOpeningAlwaysRevealControls() {
        val controls = BrowserControlsScroll(48)
        controls.scroll(200); assertFalse(controls.settle())
        controls.show(); assertTrue(controls.visible)
        controls.scroll(300); controls.reset()
        assertTrue(controls.settle())
    }
}
