package black.mouse.home.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import black.mouse.home.R

// The owner's Figma uses Inter; package the original OFL font for offline use.
@OptIn(ExperimentalTextApi::class)
private val HomeFont = FontFamily(listOf(400, 500, 600, 700).map { weight ->
    Font(R.font.inter_variable, weight = FontWeight(weight),
        variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
})
private val HomeTypography = Typography().let { base ->
    Typography(
        displayLarge = base.displayLarge.copy(fontFamily = HomeFont),
        displayMedium = base.displayMedium.copy(fontFamily = HomeFont),
        displaySmall = base.displaySmall.copy(fontFamily = HomeFont),
        headlineLarge = base.headlineLarge.copy(fontFamily = HomeFont),
        headlineMedium = base.headlineMedium.copy(fontFamily = HomeFont),
        headlineSmall = base.headlineSmall.copy(fontFamily = HomeFont),
        titleLarge = base.titleLarge.copy(fontFamily = HomeFont),
        titleMedium = base.titleMedium.copy(fontFamily = HomeFont),
        titleSmall = base.titleSmall.copy(fontFamily = HomeFont),
        bodyLarge = base.bodyLarge.copy(fontFamily = HomeFont),
        bodyMedium = base.bodyMedium.copy(fontFamily = HomeFont),
        bodySmall = base.bodySmall.copy(fontFamily = HomeFont),
        labelLarge = base.labelLarge.copy(fontFamily = HomeFont),
        labelMedium = base.labelMedium.copy(fontFamily = HomeFont),
        labelSmall = base.labelSmall.copy(fontFamily = HomeFont)
    )
}

// Neutral chrome matches Mouse on desktop; one accent across every control.
private val Light = lightColorScheme(primary = Color(0xFF595475), onPrimary = Color.White,
    primaryContainer = Color(0xFFE9E6F2), onPrimaryContainer = Color(0xFF302C43),
    secondary = Color(0xFF655F75), secondaryContainer = Color(0xFFECE9F2), onSecondaryContainer = Color(0xFF34303E),
    background = Color(0xFFF5F5F7), surface = Color(0xFFFAFAFC), surfaceVariant = Color(0xFFEEEFF3),
    onBackground = Color(0xFF202126), onSurface = Color(0xFF202126), onSurfaceVariant = Color(0xFF626570),
    outline = Color(0xFFD2D4DC), outlineVariant = Color(0xFFE2E3E8))
private val Dark = darkColorScheme(primary = Color(0xFFD0C9EB), onPrimary = Color(0xFF302B43),
    primaryContainer = Color(0xFF353047), onPrimaryContainer = Color(0xFFEEEAFC),
    secondary = Color(0xFFC6C1D6), secondaryContainer = Color(0xFF33313D), onSecondaryContainer = Color(0xFFE8E5F0),
    background = Color(0xFF25272C), surface = Color(0xFF2B2C33), surfaceVariant = Color(0xFF35353F),
    onBackground = Color(0xFFF0F0F4), onSurface = Color(0xFFF0F0F4), onSurfaceVariant = Color(0xFFC3C2CC),
    outline = Color(0xFF4B4D5A), outlineVariant = Color(0xFF353740))

// Equal black/white contrast at relative luminance sqrt(.05 * 1.05) - .05.
internal fun Color.prefersDarkInk(): Boolean = luminance() >= .17913f

@Composable fun MouseHomeTheme(theme: String, content: @Composable () -> Unit) {
    val dark = theme == "dark" || (theme == "system" && isSystemInDarkTheme())
    MaterialTheme(colorScheme = if (dark) Dark else Light, typography = HomeTypography) {
        WithoutPressIndication(content)
    }
}

/** Figma node 833:1153 has an opaque #AFA4AE rim and a shaded interior.
 * Use the red channel as a ramp ending at the exact icon color. A flat tint
 * would also paint the inside of the arch, losing its depth. */
@Composable fun BurrowIcon(modifier: Modifier = Modifier, tint: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    val filter = remember(tint) {
        val scale = 255f / 175f
        ColorFilter.colorMatrix(ColorMatrix(floatArrayOf(
            tint.red * scale, 0f, 0f, 0f, 0f,
            tint.green * scale, 0f, 0f, 0f, 0f,
            tint.blue * scale, 0f, 0f, 0f, 0f,
            0f, 0f, 0f, 1f, 0f
        )))
    }
    androidx.compose.foundation.Image(
        painter = androidx.compose.ui.res.painterResource(black.mouse.home.R.drawable.home_burrow_figma),
        contentDescription = null,
        modifier = modifier.size(36.dp, 26.dp).testTag("home_burrow_asset"),
        colorFilter = filter,
        contentScale = androidx.compose.ui.layout.ContentScale.Fit
    )
}
