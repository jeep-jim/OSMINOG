package black.mouse.home.ui

import org.junit.Assert.*
import org.junit.Test

class PageGlassSamplingPlanTest {
    @Test fun phoneAddressRowReducesPixelsWithTheCorrespondingBlurRadius() {
        val plan = pageGlassSamplingPlan(1080, 168)
        assertEquals(PageGlassSamplingPlan(256, 40, 2), plan)
        assertEquals(10240, plan.width * plan.height)
    }

    @Test fun unscaledTargetsRetainTheirSizeAndOriginalRadius() {
        assertEquals(PageGlassSamplingPlan(1, 1, 3), pageGlassSamplingPlan(1, 1))
        assertEquals(PageGlassSamplingPlan(200, 100, 3), pageGlassSamplingPlan(200, 100))
        assertEquals(PageGlassSamplingPlan(256, 128, 3), pageGlassSamplingPlan(256, 128))
    }

    @Test fun slightDownscalingKeepsRadiusThreeUntilVarianceNeedsRadiusTwo() {
        assertEquals(PageGlassSamplingPlan(256, 128, 3), pageGlassSamplingPlan(257, 128))
        assertEquals(PageGlassSamplingPlan(256, 86, 3), pageGlassSamplingPlan(299, 100))
        assertEquals(PageGlassSamplingPlan(256, 86, 2), pageGlassSamplingPlan(300, 100))
    }

    @Test fun eitherAxisCanLimitTheSample() {
        assertEquals(PageGlassSamplingPlan(256, 128, 2), pageGlassSamplingPlan(384, 192))
        assertEquals(PageGlassSamplingPlan(256, 29, 2), pageGlassSamplingPlan(2400, 270))
        assertEquals(PageGlassSamplingPlan(7, 128, 2), pageGlassSamplingPlan(120, 2400))
    }

    @Test fun thinTargetsKeepTheirRealSingleAxis() {
        assertEquals(PageGlassSamplingPlan(256, 1, 2), pageGlassSamplingPlan(1080, 1))
        assertEquals(PageGlassSamplingPlan(1, 128, 2), pageGlassSamplingPlan(1, 1080))
    }

    @Test fun veryLargeValidBoundsRemainSmallWithoutMultiplyingTargetDimensions() {
        assertEquals(PageGlassSamplingPlan(128, 128, 2), pageGlassSamplingPlan(Int.MAX_VALUE, Int.MAX_VALUE))
    }

    @Test fun emptyOrNegativeTargetsAreRejected() {
        for ((width, height) in listOf(0 to 1, -1 to 1, 1 to 0, 1 to -1,
            Int.MIN_VALUE to 1, 1 to Int.MIN_VALUE, 0 to 0)) {
            try {
                pageGlassSamplingPlan(width, height)
                fail("Invalid target accepted: ${width}x$height")
            } catch (_: IllegalArgumentException) {
                // Invalid geometry must be rejected before planning an allocation.
            }
        }
    }
}
