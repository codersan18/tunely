// Equalizer and data saver for the player: the phone version (the browser version is
// playerExtras.web.js). Used by PlayerContext.
import { requireOptionalNativeModule } from 'expo';
import AudioEditor, { EFFECTS_SUPPORTED } from '../../modules/audio-editor';
import { effectOf } from './soundEffects';

// The equalizer needs an APK with the editor module and the patched expo-audio (audioSessionId).
export const EQ_AVAILABLE = !!AudioEditor?.setPlaybackEq;
export const DATA_SAVER_AVAILABLE = true;
export const PLAYLIST_OPTIONS = { updateInterval: 500 };

/** Android's equalizer on the player's audio session (modules/audio-editor, PlaybackEq.kt). */
export function applyEq(playlist, on, bands) {
  if (!EQ_AVAILABLE) return { supported: false, active: false };
  let session = 0;
  try { session = playlist.audioSessionId || 0; } catch (e) { /* older app build */ }
  if (!session) return { supported: false, active: false };
  try { return AudioEditor.setPlaybackEq(session, !!on, bands || []); } catch (e) { return { supported: false, active: false }; }
}

// "Even out volume": needs an APK with PlaybackLevel.kt (and Android 9 or newer).
export const LEVEL_AVAILABLE = typeof AudioEditor?.setPlaybackLevel === 'function';

/** Android's dynamics processing on the player's audio session (modules/audio-editor, PlaybackLevel.kt). */
export function applyLevel(playlist, on) {
  if (!LEVEL_AVAILABLE) return;
  let session = 0;
  try { session = playlist.audioSessionId || 0; } catch (e) { /* older app build */ }
  if (!session) return;
  try { AudioEditor.setPlaybackLevel(session, !!on); } catch (e) { /* not available */ }
}

/** On mobile data, load only ~50 s ahead (patches/expo-audio+*.patch adds this switch). */
export function applyDataSaver(playlist, on, onMobileData) {
  try { playlist.dataSaver = !!(on && onMobileData); } catch (e) { /* older app build */ }
}

/** Called on every player status update (the browser version needs it; nothing to do here). */
export function onPlayerStatus() {}

// Sound effects (utils/soundEffects.js): reverb, "slowed", "sped up". Needs an APK with
// PlaybackReverb.kt and the patched expo-audio (shouldCorrectPitch, setAuxEffect).
export const EFFECTS_AVAILABLE = EFFECTS_SUPPORTED;

/** The speed to play at: the listener's speed times the effect's. */
export const effectRate = (speed, key) => (speed || 1) * (EFFECTS_AVAILABLE ? effectOf(key).rate || 1 : 1);

/** Put an effect on the playlist (and on `extra`, the crossfade player, for the pitch). */
export function applyEffect(playlist, key, speed, extra) {
  if (!EFFECTS_AVAILABLE) return;
  const e = effectOf(key);
  const rate = effectRate(speed, key);
  try {
    playlist.shouldCorrectPitch = !e.pitch;
    playlist.playbackRate = rate;
  } catch (err) { /* older app build */ }
  if (extra) { try { extra.shouldCorrectPitch = !e.pitch; } catch (err) { /* ignore */ } }
  let id = 0;
  try { id = AudioEditor.setReverb(e.reverb || 0) || 0; } catch (err) { /* not available */ }
  try { playlist.setAuxEffect(id, id ? (e.reverbLevel ?? 1) : 0); } catch (err) { /* older app build */ }
}

// Android Auto (patched expo-audio, CarLibrary.kt): the car lists the queue; picking a song there
// comes back here. APKs from before it don't have setCarQueue.
const ExpoAudio = requireOptionalNativeModule('ExpoAudio');
export const CAR_AVAILABLE = typeof ExpoAudio?.setCarQueue === 'function';

/** Songs to show in the car: [{ id, title, artist, artwork }]. */
export function setCarQueue(items) {
  if (!CAR_AVAILABLE) return;
  try { ExpoAudio.setCarQueue(items); } catch (e) { /* ignore */ }
}

/** fn(id) when a song is picked in the car. Returns a function that stops listening. */
export function onCarPick(fn) {
  if (!CAR_AVAILABLE) return () => {};
  const sub = ExpoAudio.addListener('carItemPicked', (e) => { if (e?.id) fn(e.id); });
  return () => sub.remove();
}

/** fn(words) when someone asks for songs by voice in the car ("play Believer on VibeRoom"). */
export function onCarSearch(fn) {
  if (!CAR_AVAILABLE) return () => {};
  let sub = null;
  try { sub = ExpoAudio.addListener('carSearch', (e) => fn(String(e?.query || ''))); } catch (e) { return () => {}; }
  return () => sub.remove();
}
