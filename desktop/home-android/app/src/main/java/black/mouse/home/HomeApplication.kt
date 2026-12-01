package black.mouse.home

import android.app.Application
import black.mouse.home.filter.FilterController
import black.mouse.home.engine.HomeUploadStore
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings

/** One engine per process; each Mouse account gets its own session context. */
class HomeApplication : Application() {
    // The extension/native port lives as long as the engine, including Activity recreation.
    val filters: FilterController by lazy { FilterController(this) }
    val uploads: HomeUploadStore by lazy { HomeUploadStore(this) }
    val runtime: GeckoRuntime by lazy {
        GeckoRuntime.create(this, GeckoRuntimeSettings.Builder()
            .javaScriptEnabled(true)
            .remoteDebuggingEnabled(false)
            .consoleOutput(false)
            .loginAutofillEnabled(false)
            .build())
    }
}
