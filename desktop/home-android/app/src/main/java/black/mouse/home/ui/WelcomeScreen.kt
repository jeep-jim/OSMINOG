package black.mouse.home.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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

/** The account is optional. The language follows the device until a choice is saved. */
@Composable fun WelcomeScreen(activity: MainActivity, continueHome: () -> Unit, signIn: () -> Unit) {
    val state = activity.home
    val colors = MaterialTheme.colorScheme
    BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()
        .displayCutoutPadding().testTag("welcome_screen"), contentAlignment = Alignment.TopCenter) {
        val compact = maxHeight < 560.dp
        val availableHeight = maxHeight
        Column(Modifier.widthIn(max = 440.dp).fillMaxWidth().verticalScroll(rememberScrollState())
            .heightIn(min = availableHeight).padding(horizontal = 24.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Image(painterResource(R.drawable.mouse_head), null,
                Modifier.width(if (compact) 76.dp else 95.dp).aspectRatio(19f / 17f).testTag("welcome_logo"),
                colorFilter = ColorFilter.tint(colors.onBackground))
            Spacer(Modifier.height(if (compact) 16.dp else 24.dp))
            Text(state.text("Добро пожаловать в Mouse", "Welcome to Mouse"),
                style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center)
            Spacer(Modifier.height(if (compact) 24.dp else 40.dp))
            Text(state.text("Язык", "Language"), color = colors.onSurfaceVariant,
                style = MaterialTheme.typography.labelLarge)
            Spacer(Modifier.height(8.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                HomeLanguages.welcomeOptions.forEach { (code, label) ->
                    val selected = state.language == code
                    FilterChip(selected = selected, onClick = { if (!selected) state.chooseLanguage(code) },
                        label = {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically) {
                                if (selected) {
                                    Icon(Icons.Outlined.Check, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                }
                                Text(label, fontSize = 15.sp, textAlign = TextAlign.Center)
                            }
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("welcome_language_$code"),
                        shape = RoundedCornerShape(16.dp))
                }
            }
            Spacer(Modifier.height(if (compact) 24.dp else 44.dp))
            val action = Modifier.fillMaxWidth().heightIn(min = 56.dp)
            val shape = RoundedCornerShape(20.dp)
            val padding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)
            Button(onClick = signIn, modifier = action.testTag("welcome_sign_in"),
                shape = shape, contentPadding = padding) {
                Text(state.text("Войти в свой Mouse ID", "Sign in to Mouse ID"),
                    fontSize = 16.sp, textAlign = TextAlign.Center)
            }
            Spacer(Modifier.height(12.dp))
            FilledTonalButton(onClick = continueHome, modifier = action.testTag("welcome_continue"),
                shape = shape, contentPadding = padding) {
                Text(state.text("Продолжить без аккаунта", "Continue without an account"),
                    fontSize = 16.sp, textAlign = TextAlign.Center)
            }
        }
    }
}
