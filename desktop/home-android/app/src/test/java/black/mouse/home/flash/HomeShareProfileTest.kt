package black.mouse.home.flash

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class HomeShareProfileTest {
    @Test fun optionalProfileIsExactAndLegacyBudgetCannotBeRaised() {
        assertEquals(HomeShareProfile.LEGACY, HomeShareProfile.parse(null))
        assertEquals(131072, HomeShareProfile.LEGACY.budget(null))
        assertThrows(IllegalArgumentException::class.java) { HomeShareProfile.LEGACY.budget(32768) }
        assertEquals(HomeShareProfile.LATEST, HomeShareProfile.parse(HomeShareProfile.LATEST.json()))
        assertEquals(32768, HomeShareProfile.LATEST.budget(32768))
        assertEquals(786432, HomeShareProfile.LATEST.budget(null))
        for (budget in intArrayOf(-1, 0, 32767, 786433, Int.MAX_VALUE)) {
            assertThrows(IllegalArgumentException::class.java) { HomeShareProfile.LATEST.budget(budget) }
        }
        for (value in listOf(HomeShareProfile.LATEST.json().put("fps", 11), HomeShareProfile.LATEST.json().put("fps", 10.0),
            HomeShareProfile.LATEST.json().put("maxBytes", "786432"), HomeShareProfile.LATEST.json().put("extra", true), JSONObject())) {
            assertThrows(IllegalArgumentException::class.java) { HomeShareProfile.parse(value) }
        }
        assertEquals(7372800L, HomeShareProfile.LATEST.pixelLimit(1920, 1920))
        assertEquals(104L, HomeShareProfile.LATEST.pixelLimit(2, 2))
    }
}
