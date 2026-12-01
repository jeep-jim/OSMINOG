package black.mouse.home.port;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import java.util.Locale;

/** The integrated Port follows the same saved language and appearance as Home. */
final class PortContext {
    private PortContext() {}

    static Context wrap(Context base) {
        SharedPreferences preferences = base.getSharedPreferences("mouse-home-preferences", Context.MODE_PRIVATE);
        Configuration configuration = new Configuration(base.getResources().getConfiguration());
        String language = preferences.getString("language", "");
        if (language != null && !language.isEmpty() && !"system".equals(language)) {
            Locale locale = Locale.forLanguageTag(language);
            if (!locale.getLanguage().isEmpty()) {
                configuration.setLocale(locale);
                configuration.setLayoutDirection(locale);
            }
        }
        String theme = preferences.getString("theme", "system");
        if ("light".equals(theme) || "dark".equals(theme)) {
            configuration.uiMode = (configuration.uiMode & ~Configuration.UI_MODE_NIGHT_MASK)
                | ("dark".equals(theme) ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        }
        return base.createConfigurationContext(configuration);
    }
}
