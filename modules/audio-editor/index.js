import { requireOptionalNativeModule } from 'expo';

// The audio editor's native code (android/src/main/java/expo/modules/audioeditor). It's missing on
// the web, on iPhone, and in APKs built before the editor was added, so check EDITOR_SUPPORTED first.
const AudioEditor = requireOptionalNativeModule('AudioEditor');

export const EDITOR_SUPPORTED = !!AudioEditor;
// Video editing, thumbnails and the phone's volume (VideoEdit.kt): APKs from before videos don't have them.
export const VIDEO_TOOLS_SUPPORTED = typeof AudioEditor?.editVideo === 'function';
// The home screen widget (PlayerWidget.kt): APKs from before it don't have it.
export const WIDGET_SUPPORTED = typeof AudioEditor?.updateWidget === 'function';
// Headphones / Bluetooth / car connecting (DeviceWatch.kt): APKs from before it don't have it.
export const DEVICES_SUPPORTED = typeof AudioEditor?.watchAudioDevices === 'function';
// Reverb and "slowed" / "sped up" (PlaybackReverb.kt + the patched expo-audio): APKs from before them don't have it.
export const EFFECTS_SUPPORTED = typeof AudioEditor?.setReverb === 'function';
// Wake up to music, the visualizer and sleep detection (WakeAlarm.kt, Spectrum.kt, Stillness.kt).
export const ALARM_SUPPORTED = typeof AudioEditor?.setWakeAlarm === 'function';
export const VISUALIZER_SUPPORTED = typeof AudioEditor?.watchSpectrum === 'function';
export const STILLNESS_SUPPORTED = typeof AudioEditor?.watchStillness === 'function';
// Material You colours from the wallpaper (Android 12+): { primary, secondary, light } or null.
export function wallpaperColors() {
  try { return typeof AudioEditor?.wallpaperColors === 'function' ? AudioEditor.wallpaperColors() : null; } catch (e) { return null; }
}
export const EQ_BANDS = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '14 kHz'];
export default AudioEditor;
