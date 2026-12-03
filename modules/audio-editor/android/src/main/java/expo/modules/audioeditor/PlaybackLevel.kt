package expo.modules.audioeditor

import android.media.audiofx.DynamicsProcessing
import android.os.Build
import android.util.Log

/**
 * "Even out volume" for songs as they play: Android's DynamicsProcessing effect (Android 9+) on the
 * player's audio session. A gentle compressor brings loud parts down and lifts the whole song back
 * up, and a limiter stops peaks clipping, so quiet and loud songs end up at a similar volume.
 */
object PlaybackLevel {
  private var dp: DynamicsProcessing? = null
  private var session = 0

  val supported: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P

  @Synchronized
  fun apply(sessionId: Int, enabled: Boolean): Map<String, Any?> {
    if (!enabled || sessionId <= 0 || !supported) {
      release()
      return mapOf("active" to false, "supported" to supported)
    }
    return try {
      if (dp == null || session != sessionId) {
        release()
        dp = create(sessionId)
        session = sessionId
      }
      dp!!.enabled = true
      mapOf("active" to true, "supported" to true)
    } catch (t: Throwable) {
      Log.w("AudioEditor", "Volume levelling not available", t)
      release()
      mapOf("active" to false, "supported" to false, "error" to (t.message ?: "Not supported"))
    }
  }

  private fun create(sessionId: Int): DynamicsProcessing {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw IllegalStateException("Needs Android 9")
    val config = DynamicsProcessing.Config.Builder(
      DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
      2,          // channels
      false, 0,   // pre-EQ
      true, 1,    // one compressor band over everything
      false, 0,   // post-EQ
      true,       // limiter
    ).build()
    val effect = DynamicsProcessing(0, sessionId, config)
    // threshold -28 dB, ratio 3:1, then +9 dB back: loud songs come down, quiet ones end up louder.
    val band = DynamicsProcessing.MbcBand(
      true, 20000f, 20f, 400f, 3f, -28f, 8f, -90f, 1f, 0f, 9f,
    )
    effect.setMbcBandAllChannelsTo(0, band)
    effect.setLimiterAllChannelsTo(DynamicsProcessing.Limiter(true, true, 0, 1f, 80f, 10f, -1.5f, 0f))
    return effect
  }

  @Synchronized
  fun release() {
    try { dp?.enabled = false } catch (e: Exception) { }
    try { dp?.release() } catch (e: Exception) { }
    dp = null
    session = 0
  }
}
