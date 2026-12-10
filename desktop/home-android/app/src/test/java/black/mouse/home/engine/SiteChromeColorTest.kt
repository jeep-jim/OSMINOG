package black.mouse.home.engine

import org.junit.Assert.*
import org.junit.Test

class SiteChromeColorTest {
    @Test fun onlyOpaqueSrgbBridgeColorsAreAccepted() {
        assertEquals(0xff123abc.toInt(), SiteChromeColor.parse("#123abc"))
        assertEquals(0xffaabbcc.toInt(), SiteChromeColor.parse("#AABBCC"))
        assertEquals(0xff000000.toInt(), SiteChromeColor.parse("#000000"))
        for (input in listOf(null, "", "#fff", "#12345678", "transparent", "rgb(0,0,0)", "#12345g", " #123456", "#123456\n"))
            assertNull("Invalid bridge color: $input", SiteChromeColor.parse(input))
    }
}
