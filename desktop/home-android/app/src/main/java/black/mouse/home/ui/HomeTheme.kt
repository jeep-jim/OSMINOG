package black.mouse.home.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp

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
    background = Color(0xFF111217), surface = Color(0xFF1D1E25), surfaceVariant = Color(0xFF282A33),
    onBackground = Color(0xFFF0F0F4), onSurface = Color(0xFFF0F0F4), onSurfaceVariant = Color(0xFFB5B6C1),
    outline = Color(0xFF4B4D5A), outlineVariant = Color(0xFF353740))

@Composable fun MouseHomeTheme(theme: String, content: @Composable () -> Unit) {
    val dark = theme == "dark" || (theme == "system" && isSystemInDarkTheme())
    MaterialTheme(colorScheme = if (dark) Dark else Light, content = content)
}

/** Exact desktop mouse/burrow.svg geometry, including its flared feet. */
@Composable fun BurrowIcon(modifier: Modifier = Modifier) {
    val rim = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f)
    Canvas(modifier.size(36.dp, 25.dp)) {
        val sx = size.width / 36f; val sy = size.height / 32f
        val p = Path().apply {
            moveTo(0f, 32f * sy)
            cubicTo(5f * sx, 32f * sy, 7f * sx, 29f * sy, 7f * sx, 24f * sy)
            lineTo(7f * sx, 15f * sy)
            cubicTo(7f * sx, 7f * sy, 11f * sx, sy, 18f * sx, sy)
            cubicTo(25f * sx, sy, 29f * sx, 7f * sy, 29f * sx, 15f * sy)
            lineTo(29f * sx, 24f * sy)
            cubicTo(29f * sx, 29f * sy, 31f * sx, 32f * sy, 36f * sx, 32f * sy)
            close()
        }
        drawPath(p, Brush.verticalGradient(0f to Color(0xFF030406), .6f to Color(0xFF14171C), 1f to Color(0xFF4D535D)))
        drawPath(p, rim, style = Stroke(.8.dp.toPx()))
    }
}
