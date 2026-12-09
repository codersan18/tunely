package expo.modules.audioeditor

import android.media.audiofx.Visualizer
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * The music visualizer: reads the playing song's frequencies (Android's Visualizer on the player's
 * audio session) and hands `BARS` levels from 0 to 1, low notes first, about 20 times a second.
 * Android needs the microphone permission for this, though nothing is recorded: it only reads
 * the sound VibeRoom itself is playing.
 */
class Spectrum(sessionId: Int, private val onBars: (List<Double>) -> Unit) {
  private val viz = Visualizer(sessionId)
  private val levels = DoubleArray(BARS)

  init {
    viz.enabled = false
    viz.captureSize = Visualizer.getCaptureSizeRange()[1].coerceAtMost(1024)
    val rate = min(Visualizer.getMaxCaptureRate(), 20000) // milli-hertz: 20 a second
    viz.setDataCaptureListener(object : Visualizer.OnDataCaptureListener {
      override fun onWaveFormDataCapture(v: Visualizer?, waveform: ByteArray?, samplingRate: Int) {}
      override fun onFftDataCapture(v: Visualizer?, fft: ByteArray?, samplingRate: Int) {
        if (fft != null) onBars(bars(fft))
      }
    }, rate, false, true)
    viz.enabled = true
  }

  // FFT pairs → log-spaced bars, smoothed so they fall gently.
  private fun bars(fft: ByteArray): List<Double> {
    val n = fft.size / 2
    for (b in 0 until BARS) {
      val from = max(1, (n.toDouble().pow(b.toDouble() / BARS)).toInt())
      val to = max(from + 1, (n.toDouble().pow((b + 1).toDouble() / BARS)).toInt()).coerceAtMost(n)
      var peak = 0.0
      for (i in from until to) {
        val re = fft[2 * i].toDouble()
        val im = fft[2 * i + 1].toDouble()
        peak = max(peak, hypot(re, im))
      }
      val db = if (peak > 0) 20 * ln(peak) / ln(10.0) else 0.0 // 0..~42
      val level = (db / 42.0).coerceIn(0.0, 1.0)
      levels[b] = if (level > levels[b]) level else levels[b] * 0.8 + level * 0.2
    }
    return levels.toList()
  }

  fun release() {
    try { viz.enabled = false } catch (e: Exception) { }
    viz.release()
  }

  companion object { const val BARS = 24 }
}
