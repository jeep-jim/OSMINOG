package black.mouse.home

import android.app.Instrumentation
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.Settings
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import black.mouse.home.model.HomeUrls
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Failure-only observations of the owned guest address fixture. Never shows an
 * IME, changes focus/settings, retries an assertion, or records private/account UI.
 */
internal object HomeKeyboardDiagnostics {
    fun capture(instrumentation: Instrumentation, evidence: File, label: String) {
        require(label in setOf("narrow-keyboard", "home-address"))
        fun <T> onMain(action: () -> T): T {
            var result: Result<T>? = null
            instrumentation.runOnMainSync { result = runCatching(action) }
            return requireNotNull(result).getOrThrow()
        }
        fun resumed() = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
            .filterIsInstance<MainActivity>().singleOrNull()
        val activity = onMain { resumed() } ?: return
        val profile = onMain { activity.home.profileKey }
        val windowId = onMain { activity.home.activeWindowId }
        fun allowed() = onMain {
            resumed() === activity && !activity.isFinishing && !activity.isDestroyed &&
                profile.startsWith("guest-") && activity.home.profileKey == profile &&
                activity.home.activeWindowId == windowId && activity.home.current?.url == HomeUrls.START &&
                activity.controller.overviewVisible && !activity.home.privateMode &&
                activity.accountReady && !activity.startupLocked && activity.account.state.value.phase == "guest" &&
                activity.window.decorView.hasWindowFocus() &&
                activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE == 0
        }
        if (!allowed()) return
        fun state() = onMain {
            val insets = ViewCompat.getRootWindowInsets(activity.window.decorView)
            val config = activity.resources.configuration
            val manager = activity.getSystemService(InputMethodManager::class.java)
            JSONObject().put("elapsedRealtime", SystemClock.elapsedRealtime())
                .put("imeVisible", insets?.isVisible(WindowInsetsCompat.Type.ime()) == true)
                .put("imeBottom", insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0)
                .put("configurationKeyboard", config.keyboard).put("keyboardHidden", config.keyboardHidden)
                .put("hardKeyboardHidden", config.hardKeyboardHidden)
                .put("windowFlags", activity.window.attributes.flags)
                .put("windowFocused", activity.window.decorView.hasWindowFocus())
                .put("inputMethodActive", manager?.isActive == true)
                .put("acceptingText", manager?.isAcceptingText == true)
                .put("showImeWithHardKeyboard", Settings.Secure.getString(activity.contentResolver,
                    "show_ime_with_hard_keyboard") ?: JSONObject.NULL)
                .put("defaultInputMethod", Settings.Secure.getString(activity.contentResolver,
                    Settings.Secure.DEFAULT_INPUT_METHOD) ?: JSONObject.NULL)
        }
        val observations = JSONArray()
        val result = JSONObject().put("schema", "mouse-home60-keyboard-failure/v1")
            .put("fixture", true).put("physicalPhoneVerified", false).put("passed", false)
            .put("label", label).put("before", state()).put("observations", observations)
        val deadline = SystemClock.elapsedRealtime() + 6000
        val timer = Executors.newSingleThreadScheduledExecutor { task ->
            Thread(task, "home-ime-diagnostic-timeout").apply { isDaemon = true }
        }
        try {
            for ((suffix, command) in listOf("input-method" to "dumpsys -t 2 input_method",
                    "windows" to "dumpsys -t 2 window windows")) {
                val remaining = deadline - SystemClock.elapsedRealtime()
                if (!allowed() || remaining <= 0) break
                val limit = 128 * 1024
                val started = SystemClock.elapsedRealtime()
                try {
                    val descriptor = instrumentation.uiAutomation.executeShellCommand(command)
                    val timeout = timer.schedule({ runCatching { descriptor.close() } },
                        minOf(3000, remaining), TimeUnit.MILLISECONDS)
                    val bytes = try {
                        ParcelFileDescriptor.AutoCloseInputStream(descriptor).use { input ->
                            val buffer = ByteArray(4096); val output = ByteArrayOutputStream()
                            while (output.size() <= limit) {
                                val count = input.read(buffer, 0, minOf(buffer.size, limit + 1 - output.size()))
                                if (count < 0) break
                                output.write(buffer, 0, count)
                            }
                            output.toByteArray()
                        }
                    } finally { timeout.cancel(false); runCatching { descriptor.close() } }
                    if (!allowed()) break
                    val name = "home60-ime-$label-$suffix.txt"
                    val kept = if (bytes.size > limit) bytes.copyOf(limit) else bytes
                    File(evidence, name).writeBytes(kept)
                    observations.put(JSONObject().put("file", name).put("bytes", kept.size).put("limit", limit)
                        .put("truncated", bytes.size > limit).put("startedElapsedRealtime", started)
                        .put("finishedElapsedRealtime", SystemClock.elapsedRealtime()))
                } catch (error: Exception) {
                    observations.put(JSONObject().put("kind", suffix).put("errorType", error.javaClass.simpleName))
                }
            }
            if (allowed()) {
                result.put("after", state())
                File(evidence, "home60-ime-$label.json").writeText(result.toString())
            }
        } finally { timer.shutdownNow() }
    }
}
