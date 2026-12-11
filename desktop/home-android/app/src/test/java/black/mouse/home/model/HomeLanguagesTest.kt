package black.mouse.home.model

import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test

class HomeLanguagesTest {
    @Test fun welcomeUsesDeviceLanguageUnlessAnExplicitChoiceWasSaved() {
        val ru = Locale.forLanguageTag("ru-RU")
        assertEquals("ru", HomeLanguages.initial(null, ru))
        assertEquals("en", HomeLanguages.initial(null, Locale.UK))
        assertEquals("en", HomeLanguages.initial(null, Locale.JAPAN))
        assertEquals("ru", HomeLanguages.initial("unavailable", ru))
        assertEquals("en", HomeLanguages.initial("en", ru))
        assertEquals("ru", HomeLanguages.initial("ru", Locale.US))
    }

    @Test fun allSelectableLanguagesHaveNativeNames() {
        assertEquals(mapOf("ru" to "Русский", "en" to "English"), HomeLanguages.welcomeOptions)
        assertEquals(HomeLanguages.translated, HomeLanguages.welcomeOptions.keys)
    }
}
