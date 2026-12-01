package black.mouse.home.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import black.mouse.home.MainActivity
import black.mouse.home.R
import black.mouse.home.model.HomeLanguages

/** The first visible Home screen; the browsing session starts after an explicit choice. */
@Composable fun WelcomeScreen(activity: MainActivity, continueHome: () -> Unit, signIn: () -> Unit) {
    val state = activity.home
    val languages = remember { HomeLanguages.catalog(activity).filter { it.available } }
    val colors = MaterialTheme.colorScheme
    Box(Modifier.fillMaxSize().testTag("welcome_screen").background(Brush.verticalGradient(
        listOf(colors.background, colors.primary.copy(alpha = .08f), colors.background)))) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().displayCutoutPadding().padding(horizontal = 28.dp)
            .verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(44.dp))
            Image(painterResource(R.drawable.mouse_head), null, Modifier.size(88.dp), colorFilter = ColorFilter.tint(colors.onBackground))
            Spacer(Modifier.height(24.dp))
            Text("Mouse", fontSize = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-1).sp)
            Spacer(Modifier.height(10.dp))
            Text(state.text("Добро пожаловать домой", "Welcome Home"), style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Medium, textAlign = TextAlign.Center)
            Spacer(Modifier.height(12.dp))
            Text(state.text("Твои сайты, комнаты и устройства.\nВсё в одном браузере.", "Your websites, rooms and devices.\nAll in one browser."),
                style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant, textAlign = TextAlign.Center)
            Spacer(Modifier.height(32.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.Language, null, Modifier.size(18.dp), tint = colors.onSurfaceVariant)
                Spacer(Modifier.width(8.dp))
                Text("Язык / Language", color = colors.onSurfaceVariant, fontSize = 13.sp)
            }
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                languages.forEach { language ->
                    val selected = state.language == language.code
                    FilterChip(selected, { state.chooseLanguage(language.code) },
                        label = { Text(language.label.replaceFirstChar { it.titlecase() }) },
                        leadingIcon = if (selected) ({ Icon(Icons.Outlined.Check, null, Modifier.size(16.dp)) }) else null,
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("welcome_language_${language.code}"),
                        shape = RoundedCornerShape(14.dp))
                }
            }
            Spacer(Modifier.height(32.dp))
            Button(continueHome, Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("welcome_continue"), shape = RoundedCornerShape(16.dp)) {
                Text(state.text("Начать пользоваться", "Start browsing"), fontSize = 16.sp)
            }
            Spacer(Modifier.height(8.dp))
            TextButton(signIn, Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("welcome_sign_in")) {
                Text(state.text("Войти в Mouse ID", "Sign in to Mouse ID"))
            }
            Spacer(Modifier.height(8.dp))
            Text(state.text("Аккаунт можно подключить позже", "You can connect an account later"), fontSize = 12.sp,
                color = colors.onSurfaceVariant, textAlign = TextAlign.Center)
            Spacer(Modifier.height(28.dp))
        }
    }
}
