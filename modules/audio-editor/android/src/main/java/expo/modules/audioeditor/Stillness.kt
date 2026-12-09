package expo.modules.audioeditor

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Sleep detection: watches the phone's motion sensor while music plays at night. When the phone
 * hasn't moved for `minutes`, calls `onStill` once (the app then fades the music out and pauses).
 * Uses very little battery: the sensor is read a few times a second and nothing is stored.
 */
class Stillness(context: Context, private val minutes: Int, private val onStill: () -> Unit) : SensorEventListener {
  private val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
  private val main = Handler(Looper.getMainLooper())
  private var lastMove = SystemClock.elapsedRealtime()
  private var last = -1.0
  private var done = false
  private val check = object : Runnable {
    override fun run() {
      if (done) return
      if (SystemClock.elapsedRealtime() - lastMove >= minutes * 60_000L) { done = true; onStill(); return }
      main.postDelayed(this, 20_000)
    }
  }

  init {
    sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL, main) }
    main.postDelayed(check, 20_000)
  }

  override fun onSensorChanged(e: SensorEvent) {
    val g = sqrt(e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2]).toDouble()
    if (last >= 0 && abs(g - last) > MOVE) lastMove = SystemClock.elapsedRealtime()
    last = g
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

  fun stop() {
    done = true
    main.removeCallbacks(check)
    sensors.unregisterListener(this)
  }

  companion object { private const val MOVE = 0.35 } // m/s²: picking up or turning the phone
}
