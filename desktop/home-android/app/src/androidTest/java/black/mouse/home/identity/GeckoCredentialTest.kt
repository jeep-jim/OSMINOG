package black.mouse.home.identity

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.lifecycle.lifecycleScope
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import black.mouse.home.HomeApplication
import black.mouse.home.HomeNativeNavigation
import black.mouse.home.MainActivity
import black.mouse.home.vault.LocalPasswordVault
import black.mouse.home.vault.SiteLogin
import black.mouse.home.vault.VaultLoginDelegate
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.geckoview.Autocomplete
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.WebRequestError
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/**
 * Real Gecko forms, real HTTPS validation, real native save/select dialogs, real
 * Android Keystore + vault KDF. Password authentication uses an explicitly owned
 * synthetic account fixture; this is not a Mouse ID server or biometric test.
 * The CA is ephemeral and trusted only in the CI emulator during this class.
 */
@RunWith(AndroidJUnit4::class)
class GeckoCredentialTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val dpm get() = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    private val admin get() = ComponentName(context.packageName, "black.mouse.home.identity.CredentialFixtureAdmin")
    private val username = "mouse-fixture-" + UUID.randomUUID().toString().take(8)
    private val sitePassword = "Synthetic site password " + UUID.randomUUID().toString()
    private val accountPassword = "Synthetic Mouse ID password for this test only".toCharArray()
    private val profile = "account-" + (100000000000L + java.security.SecureRandom().nextLong().ushr(1) % 800000000000L)
    private lateinit var fixture: CredentialHttpsFixture
    private lateinit var activity: MainActivity
    private lateinit var runtime: GeckoRuntime
    private lateinit var view: GeckoView
    private lateinit var vault: LocalPasswordVault
    private lateinit var delegate: VaultLoginDelegate
    private var priorStorage: Autocomplete.StorageDelegate? = null
    private var priorEnterpriseRoots = false
    private var caInstalled = false
    @Volatile private var selected: GeckoSession? = null
    @Volatile private var currentUrl = ""
    @Volatile private var epoch = 0L
    private val secure = AtomicBoolean(false)
    private val fetches = AtomicInteger()
    private val nonemptyMetadata = AtomicInteger()
    private val metadataContainsSecret = AtomicBoolean(false)
    private val selections = AtomicInteger()
    private val saves = AtomicInteger()
    private val unlocks = AtomicInteger()
    private val errors = AtomicInteger()
    private val status = AtomicReference("")
    private val saveOriginMatches = AtomicBoolean(false)
    private val evidence get() = File(context.getExternalFilesDir(null), "home54-evidence").apply { mkdirs() }
    private fun main(action: () -> Unit) = instrumentation.runOnMainSync { action() }
    private fun eventually(message: String, condition: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 30000
        while (!condition() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(100)
        val passed = condition()
        if (!passed) failureEvidence()
        assertTrue(message, passed)
    }
    @Before fun setup() = runBlocking {
        assertEquals("CI emulator API must be explicit", 35, Build.VERSION.SDK_INT)
        assertTrue("Only an ephemeral Android emulator may receive the test CA", Build.HARDWARE in setOf("ranchu", "goldfish"))
        assertTrue("Native harness must provision the debug-only fixture admin", dpm.isDeviceOwnerApp(context.packageName))
        fixture = CredentialHttpsFixture(username, sitePassword)
        assertTrue("Install an actual OS trust root, never a TLS exception", dpm.installCaCert(admin, fixture.ca.encoded)); caInstalled = true
        assertTrue(dpm.hasCaCertInstalled(admin, fixture.ca.encoded))
        activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        HomeNativeNavigation.completeWelcomeIfShown(device)
        eventually("Normal app must finish native startup") { activity.accountReady }
        vault = LocalPasswordVault(context, profile); vault.initializeFromVerifiedAccountPassword(accountPassword); vault.lock()
        main {
            runtime = (activity.application as HomeApplication).runtime
            priorStorage = runtime.autocompleteStorageDelegate; priorEnterpriseRoots = runtime.settings.enterpriseRootsEnabled
            runtime.settings.setEnterpriseRootsEnabled(true)
            runtime.settings.setLoginAutofillEnabled(false)
            delegate = VaultLoginDelegate(activity, activity.lifecycleScope, { vault }, { selected }, { currentUrl },
                { selected?.settings?.usePrivateMode == true }, {
                    // Explicit fixture authentication exercises the real local KDF.
                    // Production account/biometric authentication code is unchanged.
                    unlocks.incrementAndGet(); vault.unlock(accountPassword); true
                }, { status.set(it) }, { epoch })
            runtime.autocompleteStorageDelegate = object : Autocomplete.StorageDelegate {
                override fun onLoginFetch(domain: String) = requireNotNull(delegate.storageDelegate.onLoginFetch(domain)).also { result ->
                    fetches.incrementAndGet()
                    result.accept({ entries ->
                        if (!entries.isNullOrEmpty()) nonemptyMetadata.incrementAndGet()
                        if (entries?.any { it.password.isNotEmpty() } == true) metadataContainsSecret.set(true)
                    }, { errors.incrementAndGet() })
                }
                override fun onLoginFetch() = requireNotNull(delegate.storageDelegate.onLoginFetch())
                override fun onLoginSave(login: Autocomplete.LoginEntry) = delegate.storageDelegate.onLoginSave(login)
            }
            view = GeckoView(activity).apply { setAutofillEnabled(false) }
            activity.setContentView(view)
        }
        // Give Gecko's enterprise-roots observer time to import the OS trust root.
        SystemClock.sleep(1200)
        openSession(false)
    }
    private fun openSession(privateMode: Boolean) = main {
        view.releaseSession(); selected?.close(); currentUrl = ""; epoch++; secure.set(false)
        val session = GeckoSession(GeckoSessionSettings.Builder().contextId("credential-test-" + UUID.randomUUID()).usePrivateMode(privateMode).build())
        selected = session
        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onLocationChange(s: GeckoSession, url: String?, perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>, hasUserGesture: Boolean) { if (s === selected && url != null) currentUrl = url }
            override fun onLoadError(s: GeckoSession, uri: String?, error: WebRequestError): GeckoResult<String>? { errors.incrementAndGet(); return null }
        }
        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(s: GeckoSession, url: String) { epoch++; secure.set(false) }
            override fun onSecurityChange(s: GeckoSession, info: GeckoSession.ProgressDelegate.SecurityInformation) { secure.set(info.isSecure && !info.isException) }
        }
        session.promptDelegate = object : GeckoSession.PromptDelegate {
            override fun onLoginSave(s: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSaveOption>): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> {
                saves.incrementAndGet()
                saveOriginMatches.set(request.options.firstOrNull()?.value?.origin == runCatching { LocalPasswordVault.canonicalOrigin(currentUrl) }.getOrNull())
                return delegate.onLoginSave(s, request)
            }
            override fun onLoginSelect(s: GeckoSession, request: GeckoSession.PromptDelegate.AutocompleteRequest<Autocomplete.LoginSelectOption>): GeckoResult<GeckoSession.PromptDelegate.PromptResponse> { selections.incrementAndGet(); return delegate.onLoginSelect(s, request) }
        }
        session.open(runtime); view.setSession(session); session.setActive(true)
    }
    private fun load(path: String) {
        main { selected!!.loadUri(fixture.origin + path) }
        eventually("Fixture must pass real TLS validation with no exception") { secure.get() }
        eventually("Fixture page must execute") { fixture.probes.containsKey(path.substringAfter("tag=", "default")) || path == "/frame" && fixture.probes.containsKey("frame") }
    }
    private fun fields() = device.findObjects(By.clazz("android.widget.EditText"))
    private fun enterLogin() {
        eventually("Gecko must expose both real HTML inputs") { fields().size == 2 }
        fields()[0].click(); fields()[0].text = username
        fields()[1].click(); fields()[1].text = sitePassword
        device.pressBack() // dismiss the actual IME opened by the input tap
    }
    private fun clickText(text: String) {
        val node = device.wait(Until.findObject(By.text(text)), 20000) ?: run { failureEvidence(); error("Required native/form action missing") }
        node.click()
    }
    private fun clickNativeSave() {
        eventually("Actual Gecko Save callback must reach the production delegate") { saves.get() > 0 }
        val title = device.wait(Until.findObject(By.res("android:id/alertTitle").pkg(context.packageName)), 20000)
        val positive = device.wait(Until.findObject(By.res("android:id/button1").pkg(context.packageName)), 20000)
        if (title?.text != "Сохранить вход?" || positive?.text?.equals("Сохранить", ignoreCase = true) != true) {
            failureEvidence(); error("Actual native Save dialog and its positive action are required")
        }
        // Android's Material dialog style capitalizes button captions; its
        // native resource identity remains stable in both theme variants.
        capture("credentials-save-prompt")
        checkNotNull(positive).click()
    }
    private fun failureEvidence() {
        runCatching { capture("credentials-failure-state") }
        runCatching {
            File(evidence, "credentials-failure-state.json").writeText(JSONObject().put("schema", "mouse-gecko-credential-diagnostic/v1")
                .put("saves", saves.get()).put("selections", selections.get()).put("fetches", fetches.get())
                .put("nonemptyMetadata", nonemptyMetadata.get()).put("metadataContainsSecret", metadataContainsSecret.get())
                .put("saveOriginMatches", saveOriginMatches.get()).put("unlocks", unlocks.get()).put("errors", errors.get())
                .put("secure", secure.get()).put("status", status.get()).toString(2))
        }
    }
    private fun seed() = runBlocking {
        vault.unlock(accountPassword); vault.save(SiteLogin(origin = fixture.origin, formActionOrigin = fixture.origin, username = username, password = sitePassword)); vault.lock()
    }
    private fun capture(name: String) {
        assertTrue(device.takeScreenshot(File(evidence, name + ".png"))); device.dumpWindowHierarchy(File(evidence, name + ".xml"))
    }
    private fun receipt(name: String, checks: JSONObject) {
        File(evidence, name + ".json").writeText(JSONObject().put("schema", "mouse-gecko-credentials/v1").put("passed", true)
            .put("actualGecko", true).put("actualHttps", true).put("certificateExceptionUsed", false)
            .put("actualNativePromptDelegate", true).put("actualNativeDialogs", name != "credentials-cross-origin-frame")
            .put("syntheticAccountPasswordFixture", true).put("biometricAuthenticationVerified", false)
            .put("physicalPhoneVerified", false).put("checks", checks).toString(2))
    }
    @Test fun saveAndSelectThroughActualGeckoWithPasswordlessMetadata() {
        load("/login?tag=save"); enterLogin(); clickText("Submit fixture login")
        eventually("Actual HTTPS form submit must reach the owned fixture") { fixture.submissions.get() >= 1 }
        assertTrue("First submission must contain exactly the typed fixture login", fixture.lastSubmissionCorrect)
        clickNativeSave()
        eventually("Native Save must durably commit the local vault") { runBlocking { vault.initialize().unlocked && vault.list(fixture.origin).size == 1 } }
        assertTrue(saves.get() > 0); vault.lock()
        load("/login?tag=fill"); eventually("Runtime must receive saved metadata") { nonemptyMetadata.get() > 0 }
        assertFalse("Runtime fetch must not receive a secret", metadataContainsSecret.get())
        eventually("Form is initially empty") { fixture.probes["fill"] == (0 to 0) }
        fields()[0].click(); clickText(username)
        eventually("Gecko must fill the selected actual input") { fixture.probes["fill"] == (username.length to sitePassword.length) }
        assertTrue(selections.get() > 0 && unlocks.get() >= 2)
        device.pressBack(); clickText("Submit fixture login")
        eventually("Selected credentials must submit over actual TLS") { fixture.submissions.get() >= 2 }
        assertTrue("Filled secret must exactly match the stored credential", fixture.lastSubmissionCorrect)
        assertEquals(0, errors.get()); capture("credentials-save-fill")
        receipt("credentials-save-fill", JSONObject().put("saveCallback", true).put("metadataHasNoSecret", true).put("explicitSelectCallback", true).put("actualFilledFormSubmitted", true))
    }
    @Test fun crossOriginIframeCannotFillTheTopOriginLogin() {
        seed(); load("/frame")
        eventually("Different-port iframe must render its inputs") { fields().size == 2 }
        fields()[0].click(); SystemClock.sleep(1200)
        assertEquals("No secret may enter the different-origin frame", 0 to 0, fixture.probes["frame"])
        assertEquals("No authentication should be requested for the attacker frame", 0, unlocks.get())
        assertFalse(metadataContainsSecret.get()); assertEquals(0, errors.get()); capture("credentials-cross-origin-frame")
        receipt("credentials-cross-origin-frame", JSONObject().put("differentHttpsOriginFrame", true).put("noSecretFill", true).put("noVaultUnlock", true))
    }
    @Test fun privateAndNavigatedDocumentsCannotReceiveAnAwaitedSecret() {
        seed(); openSession(true); load("/login?tag=private")
        fields()[0].click(); SystemClock.sleep(800)
        assertEquals(0 to 0, fixture.probes["private"]); assertEquals(0, nonemptyMetadata.get()); assertEquals(0, unlocks.get())
        openSession(false); load("/login?tag=old"); fields()[0].click()
        assertNotNull("A real native selection must be pending before navigation", device.wait(Until.findObject(By.text(username)), 20000))
        main { selected!!.loadUri(fixture.origin + "/login?tag=replaced") }
        eventually("New document must load while native prompt is outstanding") { fixture.probes.containsKey("replaced") }
        device.findObject(By.text(username))?.click()
        SystemClock.sleep(800)
        assertEquals("Old selection cannot fill the replacement document", 0 to 0, fixture.probes["replaced"])
        assertEquals("Navigation must cancel before fixture password authentication", 0, unlocks.get())
        assertFalse(metadataContainsSecret.get()); assertEquals(0, errors.get()); capture("credentials-private-navigation")
        receipt("credentials-private-navigation", JSONObject().put("privateMetadataBlocked", true).put("actualSameOriginNavigation", true).put("staleSelectionRejected", true))
    }
    @After fun cleanup() {
        if (::vault.isInitialized) vault.lock()
        if (::activity.isInitialized) main {
            if (::view.isInitialized) view.releaseSession()
            selected?.close(); selected = null
            if (::runtime.isInitialized) { runtime.autocompleteStorageDelegate = priorStorage; runtime.settings.setEnterpriseRootsEnabled(priorEnterpriseRoots) }
            activity.finish()
        }
        try {
            if (caInstalled) { dpm.uninstallCaCert(admin, fixture.ca.encoded); assertFalse("Ephemeral test CA must be removed", dpm.hasCaCertInstalled(admin, fixture.ca.encoded)) }
        } finally {
            if (::fixture.isInitialized) fixture.close()
            accountPassword.fill('\u0000')
        }
    }
}
