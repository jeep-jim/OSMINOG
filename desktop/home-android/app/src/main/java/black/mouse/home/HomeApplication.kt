package black.mouse.home

import android.app.Application
import android.os.Build
import black.mouse.home.filter.FilterController
import black.mouse.home.engine.HomeUploadStore
import black.mouse.home.engine.HomeRendererStartupConfig
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings

/** One engine per process; each Mouse account gets its own session context. */
class HomeApplication : Application() {
    // The extension/native port lives as long as the engine, including Activity recreation.
    val filters: FilterController by lazy { FilterController(this) }
    val uploads: HomeUploadStore by lazy { HomeUploadStore(this) }
    @Volatile private var configuredRenderer: HomeRendererStartupConfig.Metadata? = null
    // Reading evidence must not itself initialize Gecko or perform file I/O.
    internal val rendererStartupMetadata: HomeRendererStartupConfig.Metadata?
        get() = configuredRenderer
    val runtime: GeckoRuntime by lazy {
        val renderer = HomeRendererStartupConfig.prepare(Build.HARDWARE) { noBackupFilesDir }
        val settings = GeckoRuntimeSettings.Builder()
            .javaScriptEnabled(true)
            .remoteDebuggingEnabled(false)
            .consoleOutput(false)
            .loginAutofillEnabled(false)
        renderer.configFilePath?.let { settings.configFilePath(it) }
        configuredRenderer = renderer.metadata
        GeckoRuntime.create(this, settings.build())
    }
}
