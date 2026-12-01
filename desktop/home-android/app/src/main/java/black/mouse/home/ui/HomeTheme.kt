package black.mouse.home.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

// The desktop browser.css palette, not a separate mobile brand.
private val Light = lightColorScheme(primary = Color(0xFF2854CA), onPrimary = Color.White,
    primaryContainer = Color(0xFFE4EBFA), onPrimaryContainer = Color(0xFF172033),
    secondary = Color(0xFF709D89), secondaryContainer = Color(0xFFE2ECE7), onSecondaryContainer = Color(0xFF243C31), background = Color(0xFFF3F5F9), surface = Color.White,
    surfaceVariant = Color(0xFFE9EDF5), onBackground = Color(0xFF172033), onSurface = Color(0xFF172033),
    onSurfaceVariant = Color(0xFF4D5D75), outline = Color(0xFFC7CFDF))
private val Dark = darkColorScheme(primary = Color(0xFFADC6FF), onPrimary = Color(0xFF12223F),
    primaryContainer = Color(0xFF233552), onPrimaryContainer = Color(0xFFD4D4D4),
    secondary = Color(0xFF9BCAB5), secondaryContainer = Color(0xFF253C38), onSecondaryContainer = Color(0xFFC0DFD0), background = Color(0xFF10151E), surface = Color(0xFF19212E),
    surfaceVariant = Color(0xFF263348), onBackground = Color(0xFFD4D4D4), onSurface = Color(0xFFD4D4D4),
    onSurfaceVariant = Color(0xFFB2BFD3), outline = Color(0xFF43536B))

@Composable fun MouseHomeTheme(theme: String, content: @Composable () -> Unit) {
    val dark = theme == "dark" || (theme == "system" && isSystemInDarkTheme())
    MaterialTheme(colorScheme = if (dark) Dark else Light, content = content)
}

/** Exact desktop mouse/burrow.svg geometry, including its flared feet. */
@Composable fun BurrowIcon(modifier: Modifier = Modifier) {
    val rim = MaterialTheme.colorScheme.outline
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

/** Exact expanded desktop tray path M0 400…1000 400, scaled to a native sheet. */
object BurrowSheetShape : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val x = size.width / 1000f; val y = size.height / 400f
        val p = Path().apply {
            moveTo(0f, 400f * y)
            cubicTo(25f * x, 400f * y, 36f * x, 385f * y, 36f * x, 362f * y)
            lineTo(36f * x, 72f * y)
            cubicTo(36f * x, 28f * y, 68f * x, 0f, 112f * x, 0f)
            lineTo(888f * x, 0f)
            cubicTo(932f * x, 0f, 964f * x, 28f * y, 964f * x, 72f * y)
            lineTo(964f * x, 362f * y)
            cubicTo(964f * x, 385f * y, 975f * x, 400f * y, 1000f * x, 400f * y)
            close()
        }
        return Outline.Generic(p)
    }
}
