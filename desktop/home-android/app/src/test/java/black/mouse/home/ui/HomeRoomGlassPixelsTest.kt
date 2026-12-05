package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class HomeRoomGlassPixelsTest {
    @Test fun nestedMaterialsKeepTheTwoAuthoredTenPercentFillsAndDirectionalLight() {
        val plan = HomeRoomGlassPixels.plan(976f, 120f, 1080f)
        val source = IntArray(plan.sourceWidth * plan.sourceHeight) { 0xFF808080.toInt() }
        val outer = HomeRoomGlassPixels.render(source, plan, 40f, nested = false)
        val nested = HomeRoomGlassPixels.render(source, plan, 60f, nested = true)
        val middle = plan.height / 2 * plan.width + plan.width / 2
        assertEquals(0xFF8D8D8D.toInt(), outer[middle])
        assertEquals(0xFF989898.toInt(), nested[middle])
        assertEquals(0, outer[0])
        val top = outer[plan.width / 2] and 255
        val bottom = outer[(plan.height - 1) * plan.width + plan.width / 2] and 255
        assertTrue("Directional specular must not become a uniform outline", top > 141 && bottom < 141)
        assertTrue(source.all { it == 0xFF808080.toInt() })
    }

    @Test fun underlyingTextureIsBlurredWithoutReplacingItsBroadColours() {
        val plan = HomeRoomGlassPixels.plan(976f, 120f, 1080f)
        val source = IntArray(plan.sourceWidth * plan.sourceHeight) {
            val red = if (it % plan.sourceWidth < plan.sourceWidth / 2) 220 else 60
            val stripe = if (it % plan.sourceWidth / 2 % 2 == 0) 220 else 40
            (255 shl 24) or (red shl 16) or (stripe shl 8) or 60
        }
        val output = HomeRoomGlassPixels.render(source, plan, 40f, nested = false)
        val row = plan.height / 2
        val a = output[row * plan.width + plan.width / 4]
        val b = output[row * plan.width + plan.width * 3 / 4]
        assertTrue((a ushr 16 and 255) - (b ushr 16 and 255) > 100)
        val greenChanges = (plan.width / 4 until plan.width / 2 - 4).map {
            kotlin.math.abs((output[row * plan.width + it] ushr 8 and 255) -
                (output[row * plan.width + it + 1] ushr 8 and 255))
        }
        assertTrue("Actual texture should be blurred", greenChanges.max() < 40)
        assertTrue("The material should retain underlying colour", (a ushr 8 and 255) > (a and 255))
    }

    @Test fun samplingStaysBoundedAtPhoneTabletAndExtremeLayoutSizes() {
        for ((width, height, home) in listOf(Triple(1f, 1f, 360f), Triple(976f, 120f, 1080f),
            Triple(2400f, 900f, 2800f), Triple(20000f, 20000f, 20000f))) {
            val plan = HomeRoomGlassPixels.plan(width, height, home)
            assertTrue(plan.width in 1..384 && plan.sourceWidth in 1..384)
            assertTrue(plan.height in 1..128 && plan.sourceHeight in 1..128)
            assertTrue(plan.margin > 25f * plan.unit)
        }
    }
}
