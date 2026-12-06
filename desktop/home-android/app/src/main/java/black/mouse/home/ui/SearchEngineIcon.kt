package black.mouse.home.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import black.mouse.home.R

/** Bundled provider artwork. Its original colors never follow the app's tint.
 * Only the original mark is drawn here. Labels, selection, optional picker
 * containers and touch targets belong to the containing control.
 * Original files and transformations: SEARCH_PROVIDER_ICON_SOURCES.md.
 */
@Composable
internal fun SearchEngineIcon(
    providerId: String,
    contentDescription: String?,
    modifier: Modifier = Modifier
) {
    val drawable = when (providerId) {
        "google" -> R.drawable.home_google
        "yandex" -> R.drawable.search_provider_yandex
        "duckduckgo" -> R.drawable.search_provider_duckduckgo
        "bing" -> R.drawable.search_provider_bing
        "baidu" -> R.drawable.search_provider_baidu
        "naver" -> R.drawable.search_provider_naver
        "seznam" -> R.drawable.search_provider_seznam
        "coccoc" -> R.drawable.search_provider_coccoc
        "ecosia" -> R.drawable.search_provider_ecosia
        "brave" -> R.drawable.search_provider_brave
        "yahoo" -> R.drawable.search_provider_yahoo
        "yahoo-jp" -> R.drawable.search_provider_yahoo_jp
        else -> null
    }
    if (drawable == null) {
        Icon(Icons.Outlined.Search, contentDescription,
            modifier.size(24.dp).testTag("search_icon_$providerId"))
    } else {
        Image(painterResource(drawable), contentDescription,
            modifier.size(24.dp)
                .testTag("search_icon_$providerId"),
            contentScale = ContentScale.Fit)
    }
}
