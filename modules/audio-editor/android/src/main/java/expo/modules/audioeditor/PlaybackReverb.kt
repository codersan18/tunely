package expo.modules.audioeditor

import android.media.audiofx.PresetReverb
import android.util.Log

/**
 * Reverb for songs as they play. Android's reverb is an "auxiliary" effect: it's made on the output
 * mix (audio session 0) and the player sends its sound into it (patched expo-audio: setAuxEffect).
 * apply() returns the effect's id to hand to the player, or 0 when it's off or not available.
 */
object PlaybackReverb {
  private var reverb: PresetReverb? = null

  // preset: 0 off, else PresetReverb.PRESET_* (1 small room ... 5 large hall, 6 plate)
  @Synchronized
  fun apply(preset: Int): Int {
    if (preset <= 0 || preset > 6) {
      release()
      return 0
    }
    return try {
      val r = reverb ?: PresetReverb(1, 0).also { reverb = it }
      r.preset = preset.toShort()
      r.enabled = true
      r.id
    } catch (t: Throwable) {
      Log.w("AudioEditor", "Reverb not available", t)
      release()
      0
    }
  }

  @Synchronized
  fun release() {
    try { reverb?.enabled = false } catch (e: Exception) { }
    try { reverb?.release() } catch (e: Exception) { }
    reverb = null
  }
}
