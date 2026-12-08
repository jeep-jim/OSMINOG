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
        // Decode short HID items independently: input report lengths must match
        // the keyboard, relative mouse and consumer packets sent to the host.
        val descriptor = HidReports.descriptor()
        val bits = mutableMapOf<Int, Int>()
        var offset = 0; var size = 0; var count = 0; var id = 0
        while (offset < descriptor.size) {
            val prefix = descriptor[offset++].toInt() and 255
            val length = if ((prefix and 3) == 3) 4 else prefix and 3
            assertTrue("Complete HID item", offset + length <= descriptor.size)
            var value = 0
            repeat(length) { byte -> value = value or ((descriptor[offset++].toInt() and 255) shl (8 * byte)) }
            val type = (prefix ushr 2) and 3; val tag = prefix ushr 4
            if (type == 1) when (tag) { 7 -> size = value; 8 -> id = value; 9 -> count = value }
            if (type == 0 && tag == 8) bits[id] = (bits[id] ?: 0) + size * count
        }
        assertEquals(mapOf(1 to 64, 2 to 32, 3 to 16), bits)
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
