package black.mouse.home.tv

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.Surface
import kotlin.math.atan2
import kotlin.math.sqrt

/** Runs only while the user has enabled the visible air-mouse control. */
internal class AirMouseSensor(context: Context, private val rotation: () -> Int,
                              private val move: (Int, Int) -> Unit) : SensorEventListener {
    private val manager = context.getSystemService(SensorManager::class.java)
    private val sensor = if (manager?.getDefaultSensor(Sensor.TYPE_GYROSCOPE) != null)
        manager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR) ?: manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) else null
    val available get() = sensor != null
    private val motion = AirMouseMotion()
    private val quaternion = FloatArray(4)
    private var previous: FloatArray? = null
    private var cumulativeYaw = 0.0
    private var cumulativePitch = 0.0
    private var displayRotation = Surface.ROTATION_0
    private var running = false

    fun start(): Boolean {
        stop()
        val selected = sensor ?: return false
        running = manager?.registerListener(this, selected, SensorManager.SENSOR_DELAY_GAME) == true
        return running
    }

    fun recenter() { motion.reset(); previous = null; cumulativeYaw = 0.0; cumulativePitch = 0.0 }
    fun stop() { running = false; manager?.unregisterListener(this); recenter() }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    override fun onSensorChanged(event: SensorEvent) {
        if (!running) return
        val orientation = rotation()
        if (displayRotation != orientation) { recenter(); displayRotation = orientation }
        SensorManager.getQuaternionFromVector(quaternion, event.values)
        val old = previous
        previous = quaternion.clone()
        if (old == null) { motion.update(0.0,0.0,event.timestamp); return }
        // Relative quaternion uses the handset axes, avoiding Euler singularities
        // when the phone is held upright like a remote control.
        val aw = old[0].toDouble(); val ax = old[1].toDouble(); val ay = old[2].toDouble(); val az = old[3].toDouble()
        val bw = quaternion[0].toDouble(); val bx = quaternion[1].toDouble(); val by = quaternion[2].toDouble(); val bz = quaternion[3].toDouble()
        val dw = aw*bw + ax*bx + ay*by + az*bz
        val sign = if (dw < 0) -1.0 else 1.0
        val dx = (aw*bx - ax*bw - ay*bz + az*by)*sign
        val dy = (aw*by + ax*bz - ay*bw - az*bx)*sign
        val dz = (aw*bz - ax*by + ay*bx - az*bw)*sign
        val length = sqrt(dx*dx + dy*dy + dz*dz)
        if (!length.isFinite()) { recenter(); return }
        val scale = if (length < 1e-9) 0.0 else 2*atan2(length,dw*sign)/length
        val x = dx*scale; val y = dy*scale
        val delta = when (orientation) {
            Surface.ROTATION_90 -> x to y
            Surface.ROTATION_180 -> y to -x
            Surface.ROTATION_270 -> -x to -y
            else -> -y to x
        }
        cumulativeYaw += delta.first; cumulativePitch += delta.second
        motion.update(cumulativeYaw,cumulativePitch,event.timestamp)?.let { move(it.first, it.second) }
    }
}
