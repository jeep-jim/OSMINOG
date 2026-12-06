package black.mouse.home.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class HomeMediaPositionTest {
    @Test fun playingPositionAdvancesAtTheReportedRate() {
        assertEquals(8_000L, mediaDisplayPosition(5_000, 60_000, 1_000, 4_000, 1f, true))
        assertEquals(6_500L, mediaDisplayPosition(5_000, 60_000, 1_000, 4_000, .5f, true))
        assertEquals(11_000L, mediaDisplayPosition(5_000, 60_000, 1_000, 4_000, 2f, true))
    }

    @Test fun pausedPlaybackNeverAdvancesFromWallTime() {
        assertEquals(5_000L, mediaDisplayPosition(5_000, 60_000, 1_000, Long.MAX_VALUE, 2f, false))
    }

    @Test fun displayedPositionStaysInsideTheActualDuration() {
        assertEquals(60_000L, mediaDisplayPosition(59_000, 60_000, 1_000, 9_000, 1f, true))
        assertEquals(60_000L, mediaDisplayPosition(5_000, 60_000, 1, Long.MAX_VALUE, 16f, true))
        assertEquals(60_000L, mediaDisplayPosition(90_000, 60_000, 1_000, 1_000, 1f, false))
        assertEquals(0L, mediaDisplayPosition(-1_000, 60_000, 1_000, 1_000, 1f, false))
        assertEquals(0L, mediaDisplayPosition(5_000, 0, 1_000, 9_000, 1f, true))
    }

    @Test fun invalidRatesAndUnusableTimestampsKeepTheReportedPosition() {
        for (rate in listOf(0f, -1f, Float.NaN, Float.POSITIVE_INFINITY)) {
            assertEquals(5_000L, mediaDisplayPosition(5_000, 60_000, 1_000, 9_000, rate, true))
        }
        assertEquals(5_000L, mediaDisplayPosition(5_000, 60_000, 0, 9_000, 1f, true))
        assertEquals(5_000L, mediaDisplayPosition(5_000, 60_000, 9_000, 1_000, 1f, true))
    }
}
