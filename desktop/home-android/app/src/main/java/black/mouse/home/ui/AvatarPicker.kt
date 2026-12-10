package black.mouse.home.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import black.mouse.home.MainActivity
import black.mouse.home.R
import black.mouse.home.identity.HomeAccountRepository
import black.mouse.home.identity.HomeAvatar
import black.mouse.home.identity.HomeAvatarAccess
import black.mouse.home.identity.HomeAvatarCatalog
import black.mouse.home.identity.HomeAvatarChoiceStore
import black.mouse.home.identity.HomeCrypto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal fun canEditAvatar(activity: MainActivity, profile: String = activity.home.profileKey): Boolean {
    val account = activity.account.state.value
    return activity.accountReady && !activity.startupLocked && !activity.home.privateMode && activity.home.profileKey == profile &&
        (account.phase == "guest" && profile.startsWith("guest-") || account.phase == "authenticated" && profile == "account-${account.accountId}")
}

/** Runs only after the existing native account gate and never replaces an existing photo. */
@Composable internal fun AvatarOnboardingOffer(activity: MainActivity, panel: HomePanel, offer: (String) -> Unit) {
    val s = activity.home; val account by activity.account.state.collectAsStateWithLifecycle()
    val profile = s.profileKey
    var handled by remember(profile) { mutableStateOf(false) }
    val show by rememberUpdatedState(offer)
    LaunchedEffect(profile, s.welcomeComplete, activity.accountReady, activity.startupLocked, s.privateMode,
        account.phase, account.accountId, account.avatar, panel) {
        if (handled || !s.welcomeComplete || panel != HomePanel.NONE || !canEditAvatar(activity, profile)) return@LaunchedEffect
        try {
            val (catalog, choice) = withContext(Dispatchers.IO) {
                val catalog = HomeAvatarCatalog.load(activity)
                catalog to HomeAvatarChoiceStore(activity, profile).read(catalog)
            }
            if (!canEditAvatar(activity, profile)) return@LaunchedEffect
            if (choice.completed || choice.presetId != null || activity.account.state.value.avatar != null) {
                if (!choice.completed) HomeAvatarChoiceStore(activity, profile).complete(catalog)
                handled = true
            } else {
                // Opening a sheet is not a completed choice. A privacy/owner
                // transition may close it before the owner selects or skips.
                show(profile)
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* A catalog/storage failure must not block ordinary browsing. The profile picker can retry. */ }
    }
}

internal fun finishAvatarIntroduction(activity: MainActivity) {
    val profile = activity.home.profileKey
    check(canEditAvatar(activity, profile))
    HomeAvatarChoiceStore(activity, profile).complete(HomeAvatarCatalog.load(activity))
}

/** The collection is bundled. Entitlements come from the account service; guest images stay local. */
@Composable internal fun AvatarPickerPanel(activity: MainActivity, firstChoice: Boolean, done: () -> Unit, dismiss: () -> Unit,
    saving: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val s = activity.home; val profile = s.profileKey
    val account by activity.account.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var catalog by remember(profile) { mutableStateOf<HomeAvatarCatalog?>(null) }
    var access by remember(profile) { mutableStateOf(HomeAvatarAccess(emptySet())) }
    var selected by remember(profile) { mutableStateOf<String?>(null) }
    var busy by remember(profile) { mutableStateOf(false) }
    var loading by remember(profile) { mutableStateOf(true) }
    var error by remember(profile) { mutableStateOf("") }
    var retry by remember(profile) { mutableStateOf(0) }
    val reportSaving by rememberUpdatedState(saving)
    DisposableEffect(profile) { onDispose { reportSaving(false) } }
    LaunchedEffect(profile, account.accountId, retry) {
        if (!canEditAvatar(activity, profile)) return@LaunchedEffect
        loading = true; error = ""
        try {
            val loaded = withContext(Dispatchers.IO) { HomeAvatarCatalog.load(activity) }
            val choice = withContext(Dispatchers.IO) { HomeAvatarChoiceStore(activity, profile).read(loaded) }
            if (!canEditAvatar(activity, profile)) return@LaunchedEffect
            catalog = loaded; access = loaded.commonAccess()
            selected = loaded.identify(account.avatar)?.presetId ?: choice.presetId
            if (account.phase == "authenticated") {
                val fresh = activity.account.refreshProfile()
                if (canEditAvatar(activity, profile)) selected = loaded.identify(fresh.avatar)?.presetId
                val remote = activity.account.request("GET", "/avatars")
                if (canEditAvatar(activity, profile)) access = loaded.access(remote)
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) { if (canEditAvatar(activity, profile)) error = HomeAccountRepository.userMessage(failure) }
        finally { loading = false }
    }
    if (!canEditAvatar(activity, profile)) return
    val chosen = catalog?.find(selected.orEmpty())
    val unlocked = chosen != null && chosen.presetId in access.unlockedPresetIds
    // The enclosing sheet gives us a stable, inset-aware viewport before the
    // catalog loads. Only its middle scrolls; owner actions always retain space.
    BoxWithConstraints(modifier.fillMaxWidth().testTag("avatar_picker")) {
      val previewMaxHeight = maxHeight * .28f
      Column(Modifier.fillMaxSize()) {
        if (chosen != null) Row(Modifier.fillMaxWidth().heightIn(max = previewMaxHeight)
            .padding(top = 8.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            AvatarAsset(catalog!!, chosen, Modifier.size(56.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(chosen.label(s.ru), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(if (chosen.rare && !unlocked) s.text("Войди в один Mouse ID на двух устройствах", "Sign in to one Mouse ID on two devices")
                    else if (chosen.rare) s.text("Достижение «Два Дома» получено", "Two Homes achievement earned")
                    else s.text("Твой новый сосед по Дому", "Your new friend at Home"),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else Text(s.text("Можно сменить в профиле в любой момент.", "You can change your choice in your profile anytime."),
            Modifier.padding(vertical = 10.dp), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        LazyVerticalGrid(GridCells.Adaptive(88.dp), Modifier.fillMaxWidth().weight(1f).testTag("avatar_grid"), contentPadding = PaddingValues(vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (catalog != null) items(catalog!!.items, key = { it.presetId }) { avatar ->
                val locked = avatar.presetId !in access.unlockedPresetIds
                val isSelected = selected == avatar.presetId
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                    .background(if (isSelected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .48f))
                    .border(if (isSelected) 2.dp else 1.dp, if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
                    .selectable(isSelected, enabled = !busy, role = Role.RadioButton) { selected = avatar.presetId }
                    .testTag("avatar_${avatar.presetId}").padding(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    AvatarAsset(catalog!!, avatar, Modifier.size(68.dp))
                    Text(avatar.label(s.ru), style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(Modifier.height(20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        if (locked) Icon(Icons.Outlined.Lock, null, Modifier.size(12.dp))
                        else if (isSelected) Icon(Icons.Outlined.CheckCircle, null, Modifier.size(12.dp))
                        if (avatar.rare) Text(s.text("Редкий", "Rare"), style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            else if (loading) item(key = "avatar-loading", span = { GridItemSpan(maxLineSpan) }) {
                Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            }
        }
        if (error.isNotBlank()) Column(Modifier.fillMaxWidth().heightIn(max = previewMaxHeight)
            .verticalScroll(rememberScrollState())) {
            Text(error, Modifier.testTag("avatar_error").padding(vertical = 6.dp), color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall)
            TextButton({ retry++ }, enabled = !busy && !loading, modifier = Modifier.testTag("avatar_retry")) {
                Text(s.text("Повторить", "Try again"))
            }
        }
        HorizontalDivider()
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextButton(dismiss, enabled = !busy, modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("avatar_skip")) {
            Text(if (firstChoice) s.text("Пока пропустить", "Skip for now") else s.text("Отмена", "Cancel"), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Button(onClick = {
            val target = chosen ?: return@Button; val source = catalog ?: return@Button
            busy = true; reportSaving(true); error = ""
            scope.launch {
                try {
                    withContext(Dispatchers.IO) { source.readImage(activity, target) }
                    check(canEditAvatar(activity, profile))
                    if (account.phase == "authenticated") activity.account.selectAvatarPreset(target)
                    else check(!target.rare)
                    check(canEditAvatar(activity, profile))
                    HomeAvatarChoiceStore(activity, profile).complete(source, if (profile.startsWith("guest-")) target.presetId else null)
                    done()
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (failure: Exception) { if (canEditAvatar(activity, profile)) error = HomeAccountRepository.userMessage(failure) }
                finally { busy = false; reportSaving(false) }
            }
        }, enabled = chosen != null && unlocked && !busy, modifier = Modifier.weight(1.35f).heightIn(min = 48.dp).testTag("avatar_choose")) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
            else Text(s.text("Сохранить", "Save"), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        }
      }
    }
}

@Composable private fun AvatarAsset(catalog: HomeAvatarCatalog, avatar: HomeAvatar, modifier: Modifier) {
    val context = LocalContext.current
    val loaded by produceState<Pair<String, Bitmap>?>(null, avatar.presetId) {
        value = withContext(Dispatchers.IO) { runCatching {
            catalog.readImage(context, avatar).let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.let { avatar.presetId to it }
        }.getOrNull() }
    }
    val bitmap = loaded?.takeIf { it.first == avatar.presetId }?.second
    Box(modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surface), contentAlignment = Alignment.Center) {
        bitmap?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit) }
    }
}

/** Existing signed custom photos and collection avatars use the same circular presentation. */
@Composable internal fun ProfileAvatar(activity: MainActivity, modifier: Modifier = Modifier.size(64.dp),
    defaultTint: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    val s = activity.home; val account by activity.account.state.collectAsStateWithLifecycle()
    val profile = s.profileKey
    val store = remember(profile) { HomeAvatarChoiceStore(activity, profile) }
    var revision by remember(profile) { mutableStateOf(0) }
    DisposableEffect(store) { val stop = store.observe { revision++ }; onDispose(stop) }
    val loaded by produceState<Pair<String, Bitmap>?>(null, profile, account.avatar, account.phase, revision, s.privateMode, activity.startupLocked, activity.accountReady) {
        value = null
        if (canEditAvatar(activity, profile)) value = withContext(Dispatchers.IO) {
            runCatching {
                val data = account.avatar?.let { HomeCrypto.un64(it.substringAfter(','), max = 512 * 1024) } ?: run {
                    val catalog = HomeAvatarCatalog.load(activity)
                    val avatar = store.read(catalog).presetId?.let(catalog::find)
                    avatar?.let { catalog.readImage(activity, it) }
                }
                data?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.let { profile to it }
            }.getOrNull()
        }
    }
    val bitmap = loaded?.takeIf { it.first == profile && canEditAvatar(activity, profile) }?.second
    if (s.privateMode) Image(
        painterResource(if (MaterialTheme.colorScheme.background.luminance() < .5f) R.drawable.home_private_mouse else R.drawable.home_private_mouse_light),
        s.text("Инкогнито", "Incognito"), modifier.testTag("profile_avatar_private"), contentScale = ContentScale.Fit)
    else ProfileAvatarArtwork(bitmap, s.text("Твой Маус", "Your Mouse"), modifier, defaultTint)
}

/** The empty profile uses the bare pixel mark; selected photos/avatars keep their circle. */
@Composable internal fun ProfileAvatarArtwork(bitmap: Bitmap?, description: String?, modifier: Modifier,
    defaultTint: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    if (bitmap == null) {
        Image(painterResource(R.drawable.mouse_head), null, modifier.testTag("profile_avatar_default"),
            contentScale = ContentScale.Fit, colorFilter = ColorFilter.tint(defaultTint))
    } else {
        Box(modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant)
            .testTag("profile_avatar_selected"), contentAlignment = Alignment.Center) {
            Image(bitmap.asImageBitmap(), description, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
        }
    }
}

@Composable internal fun AvatarProfileSection(activity: MainActivity, choose: () -> Unit) {
    val account by activity.account.state.collectAsStateWithLifecycle()
    LaunchedEffect(activity.home.profileKey, account.accountId, account.phase) {
        if (canEditAvatar(activity) && account.phase == "authenticated") {
            try { activity.account.refreshProfile() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { /* Keep the last verified picture when the service is offline. */ }
        }
    }
    if (!canEditAvatar(activity)) return
    Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        ProfileAvatar(activity)
        Spacer(Modifier.width(12.dp))
        OutlinedButton(choose, Modifier.heightIn(min = 48.dp).testTag("profile_choose_mouse")) {
            Text(activity.home.text("Выбрать Мауса", "Choose your Mouse"))
        }
    }
}
