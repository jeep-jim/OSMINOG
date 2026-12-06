package black.mouse.home.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

private class HomeMaterialBackdrop(val brush: Brush) {
    var bounds by mutableStateOf(Rect.Zero)
}

private val LocalHomeMaterialBackdrop = staticCompositionLocalOf<HomeMaterialBackdrop?> { null }

// Native rendering acceptance can observe this without changing spoken labels.
internal val HomeGlassMaterialReady = SemanticsPropertyKey<Boolean>("HomeGlassMaterialReady")

/** The only source of room glass is this authored Home brush. It never samples
 * an app window, website, photograph, text, or another composited control.
 */
@Composable internal fun HomeGlassBackground(
    background: Brush,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit
) {
    val source = remember(background) { HomeMaterialBackdrop(background) }
    CompositionLocalProvider(LocalHomeMaterialBackdrop provides source) {
        Box(modifier.background(background).onGloballyPositioned {
            source.bounds = Rect(it.positionInRoot(), Size(it.size.width.toFloat(), it.size.height.toFloat()))
        }, content = content)
    }
}

private data class HomeMaterialRequest(
    val brush: Brush,
    val backdrop: Rect,
    val bounds: Rect,
    val radius: Float,
    val nested: Boolean
)

private data class HomeMaterialFrame(val request: HomeMaterialRequest, val image: ImageBitmap)

/** Mouse3 material under crisp content. Blur is computed from the real authored
 * gradient; rounded-surface normals refract it and produce directional highlights.
 * There is no decorative border or capture/refresh loop. The Figma parameters
 * guide this portable approximation; it is not Figma's proprietary GLASS shader.
 */
internal fun Modifier.homeMaterialGlass(radius: Dp, nested: Boolean = false): Modifier = composed {
    val source = LocalHomeMaterialBackdrop.current
    var bounds by remember { mutableStateOf(Rect.Zero) }
    var paintedImage by remember { mutableStateOf<ImageBitmap?>(null) }
    val radiusPx = with(LocalDensity.current) { radius.toPx() }
    val backdrop = source?.bounds ?: Rect.Zero
    val request = if (source != null && backdrop.width > 0f && backdrop.height > 0f &&
        bounds.width > 0f && bounds.height > 0f) {
        HomeMaterialRequest(source.brush, backdrop, bounds, radiusPx, nested)
    } else null
    val frame by produceState<HomeMaterialFrame?>(null, request) {
        value = null
        if (request != null) {
            value = withContext(Dispatchers.Default) {
                renderHomeMaterial(request)?.let { HomeMaterialFrame(request, it) }
            }
        }
    }
    // Reject the preceding theme/size immediately, even before its coroutine is
    // cancelled. Old bitmap storage is left to GC because a GPU draw may own it.
    val image = frame?.takeIf { it.request == request }?.image
    onGloballyPositioned {
        // homeBackdrop is a vertical gradient (or a solid vertical gradient).
        // Horizontal pager motion changes neither its samples nor local optics;
        // keep the same bounded material instead of launching12 renders per frame.
        bounds = Rect(Offset(0f, it.positionInRoot().y), Size(it.size.width.toFloat(), it.size.height.toFloat()))
    }.semantics {
        this[HomeGlassMaterialReady] = image != null && request != null && paintedImage === image
    }.drawWithCache {
        val shape = Path().apply {
            addRoundRect(RoundRect(0f, 0f, size.width, size.height, CornerRadius(radiusPx)))
        }
        onDrawBehind {
            clipPath(shape) {
                if (image != null) {
                    drawImage(image, dstSize = IntSize(size.width.roundToInt().coerceAtLeast(1),
                        size.height.roundToInt().coerceAtLeast(1)), filterQuality = FilterQuality.Medium)
                    if (paintedImage !== image) paintedImage = image
                } else {
                    // Layout's first frame still has the authored white10% fill.
                    drawRect(Color.White.copy(alpha = .10f))
                }
            }
        }
    }
}

private fun renderHomeMaterial(request: HomeMaterialRequest): ImageBitmap? {
    val plan = HomeRoomGlassPixels.plan(request.bounds.width, request.bounds.height, request.backdrop.width)
    val source = Bitmap.createBitmap(plan.sourceWidth, plan.sourceHeight, Bitmap.Config.ARGB_8888)
    val pixels = try {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        when (val brush = request.brush) {
            // createShader reads the immutable gradient parameters without
            // touching ShaderBrush.applyTo's mutable UI-thread shader cache.
            is ShaderBrush -> paint.shader = brush.createShader(request.backdrop.size)
            is SolidColor -> paint.color = brush.value.toArgb()
            else -> return null
        }
        val left = request.bounds.left - request.backdrop.left - plan.margin
        val top = request.bounds.top - request.backdrop.top - plan.margin
        Canvas(source).apply {
            scale(plan.scale, plan.scale)
            translate(-left, -top)
            drawRect(left, top, left + plan.sourceWidth / plan.scale,
                top + plan.sourceHeight / plan.scale, paint)
        }
        IntArray(plan.sourceWidth * plan.sourceHeight).also {
            source.getPixels(it, 0, plan.sourceWidth, 0, 0, plan.sourceWidth, plan.sourceHeight)
        }
    } finally { source.recycle() }
    val result = HomeRoomGlassPixels.render(pixels, plan, request.radius, request.nested)
    return Bitmap.createBitmap(result, plan.width, plan.height, Bitmap.Config.ARGB_8888).asImageBitmap()
}

/** Bounded CPU optics, independent of Android so the pixel behaviour is testable.
 * All authored lengths use the Home frame's physical width /1080, not dp.
 */
internal object HomeRoomGlassPixels {
    data class Plan(val width: Int, val height: Int, val sourceWidth: Int, val sourceHeight: Int,
        val physicalWidth: Float, val physicalHeight: Float, val unit: Float, val margin: Float, val scale: Float)

    fun plan(width: Float, height: Float, homeWidth: Float): Plan {
        require(width.isFinite() && height.isFinite() && homeWidth.isFinite() && width > 0f && height > 0f && homeWidth > 0f)
        val unit = homeWidth / 1080f
        // Refraction25 plus the three radius4 box passes, with sampling slack.
        val margin = 37f * unit + 2f
        val scale = minOf(1f, 384f / (width + 2f * margin), 128f / (height + 2f * margin))
        return Plan(ceil(width * scale).toInt().coerceIn(1, 384), ceil(height * scale).toInt().coerceIn(1, 128),
            ceil((width + 2f * margin) * scale).toInt().coerceIn(1, 384),
            ceil((height + 2f * margin) * scale).toInt().coerceIn(1, 128), width, height, unit, margin, scale)
    }

    fun render(source: IntArray, plan: Plan, radius: Float, nested: Boolean): IntArray {
        require(source.size == plan.sourceWidth * plan.sourceHeight && radius.isFinite() && radius >= 0f)
        val blurred = source.copyOf()
        GlassPixels.blur(blurred, plan.sourceWidth, plan.sourceHeight, (4f * plan.unit * plan.scale).roundToInt().coerceIn(1, 32))
        val output = IntArray(plan.width * plan.height)
        val halfWidth = plan.physicalWidth / 2f
        val halfHeight = plan.physicalHeight / 2f
        val corner = min(radius, min(halfWidth, halfHeight))
        val refractionWidth = 25f * plan.unit
        // Resolve a one-Figma-unit bevel even when it occupies less than one
        // bounded raster pixel, conserving its strength rather than widening it.
        val bevelWidth = max(plan.unit, 1f / plan.scale)
        val bevelCoverage = min(1f, plan.unit * plan.scale)
        for (y in 0 until plan.height) for (x in 0 until plan.width) {
            val px = (x + .5f) * plan.physicalWidth / plan.width
            val py = (y + .5f) * plan.physicalHeight / plan.height
            val dx = px - halfWidth
            val dy = py - halfHeight
            val qx = abs(dx) - halfWidth + corner
            val qy = abs(dy) - halfHeight + corner
            val ox = max(qx, 0f)
            val oy = max(qy, 0f)
            val length = sqrt(ox * ox + oy * oy)
            val distance = length + min(max(qx, qy), 0f) - corner
            if (distance > 0f) continue
            val nx: Float
            val ny: Float
            if (length > 0f) {
                nx = ox / length * if (dx < 0f) -1f else 1f
                ny = oy / length * if (dy < 0f) -1f else 1f
            } else if (qx > qy) {
                nx = if (dx < 0f) -1f else 1f; ny = 0f
            } else {
                nx = 0f; ny = if (dy < 0f) -1f else 1f
            }
            val edge = (1f + distance / refractionWidth).coerceIn(0f, 1f)
            val shift = refractionWidth * .8f * edge * edge
            val chromatic = .5f * shift
            fun channel(offset: Float, bits: Int): Float = sample(blurred, plan,
                (plan.margin + px + nx * offset) * plan.scale - .5f,
                (plan.margin + py + ny * offset) * plan.scale - .5f, bits)
            // -45 degrees in the actual screen coordinate system.
            val light = (nx - ny) * .70710678f
            val bevel = (1f + distance / bevelWidth).coerceIn(0f, 1f) * bevelCoverage
            val shine = .8f * bevel * max(light, 0f) * max(light, 0f)
            val shade = .25f * bevel * max(-light, 0f) * max(-light, 0f)
            fun finish(color: Float): Int {
                var value = color
                if (nested) value += (255f - value) * .10f // the common capsule below the room
                value += (255f - value) * .10f
                value *= 1f - shade
                value += (255f - value) * shine
                return value.roundToInt().coerceIn(0, 255)
            }
            output[y * plan.width + x] = (255 shl 24) or
                (finish(channel(shift + chromatic, 16)) shl 16) or
                (finish(channel(shift, 8)) shl 8) or finish(channel(shift - chromatic, 0))
        }
        return output
    }

    private fun sample(pixels: IntArray, plan: Plan, x: Float, y: Float, shift: Int): Float {
        val sx = x.coerceIn(0f, (plan.sourceWidth - 1).toFloat())
        val sy = y.coerceIn(0f, (plan.sourceHeight - 1).toFloat())
        val x0 = floor(sx).toInt(); val y0 = floor(sy).toInt()
        val x1 = min(x0 + 1, plan.sourceWidth - 1); val y1 = min(y0 + 1, plan.sourceHeight - 1)
        fun at(px: Int, py: Int) = (pixels[py * plan.sourceWidth + px] ushr shift and 255).toFloat()
        val top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (sx - x0)
        val bottom = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (sx - x0)
        return top + (bottom - top) * (sy - y0)
    }
}
