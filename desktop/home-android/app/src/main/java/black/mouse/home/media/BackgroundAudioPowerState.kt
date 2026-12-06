package black.mouse.home.media

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager

/** Android's reported state only; OEM-specific background limits may be separate. */
internal data class BackgroundAudioPowerState(
    val optimizationExempt: Boolean,
    val backgroundRestricted: Boolean,
    val powerSave: Boolean,
    val lowPowerStandby: Boolean
) {
    companion object {
        fun read(context: Context): BackgroundAudioPowerState? = runCatching {
            val power = context.getSystemService(PowerManager::class.java)
            val activity = context.getSystemService(ActivityManager::class.java)
            BackgroundAudioPowerState(
                power.isIgnoringBatteryOptimizations(context.packageName),
                Build.VERSION.SDK_INT >= 28 && activity.isBackgroundRestricted,
                power.isPowerSaveMode,
                Build.VERSION.SDK_INT >= 33 && power.isLowPowerStandbyEnabled
            )
        }.getOrNull()
    }
}
