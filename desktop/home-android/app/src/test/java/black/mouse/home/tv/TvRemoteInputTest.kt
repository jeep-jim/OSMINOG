package black.mouse.home.tv

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.PI

class TvRemoteInputTest {
    @Test fun airMouseRebasesAcrossSuspendAndSensorJumps() {
        val motion = AirMouseMotion()
        assertNull(motion.update(.1,.2,1_000_000_000))
        val movement = requireNotNull(motion.update(.12,.18,1_020_000_000))
        assertTrue(movement.first > 0 && movement.second > 0)
        assertNull(motion.update(1.0,.5,2_000_000_000))
        assertNotNull(motion.update(1.01,.51,2_020_000_000))
        assertNull(motion.update(2.0,.5,2_040_000_000))
        motion.reset()
        assertNull(motion.update(-1.0,0.0,2_060_000_000))
    }

    @Test fun airMouseCrossesHeadingBoundaryWithoutJumpAndPreservesSlowMovement() {
        val motion = AirMouseMotion()
        motion.update(PI-.01,0.0,1_000_000_000)
        val wrapped = requireNotNull(motion.update(-PI+.01,0.0,1_020_000_000))
        assertTrue(wrapped.first in 15..30)
        motion.reset()
        motion.update(0.0,0.0,2_000_000_000)
        var total = 0
        repeat(100) { step -> total += motion.update((step+1)*.0001,0.0,2_000_000_000+(step+1)*20_000_000L)?.first ?: 0 }
        assertTrue("Slow deliberate motion must not be swallowed", total in 9..12)
    }

    @Test fun bluetoothReportsPreserveSignedMotionAndHaveReleasePackets() {
        assertArrayEquals(byteArrayOf(0,-127,127,-3),HidReports.mouse(0,-400,400,-3))
        assertArrayEquals(byteArrayOf(1,0,0,0),HidReports.mouse(1,0,0,0))
        assertArrayEquals(ByteArray(4),HidReports.mouse(0,0,0,0))
        assertEquals(0x52,HidReports.key("up"))
        assertEquals(0x223,HidReports.usage("home"))
        assertArrayEquals(byteArrayOf(0x23,0x02),HidReports.consumer(HidReports.usage("home")))
        assertArrayEquals(ByteArray(8),HidReports.keyboard(0))
        assertArrayEquals(ByteArray(2),HidReports.consumer(0))
    }
}
