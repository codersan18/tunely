import AsyncStorage from '@react-native-async-storage/async-storage';
import { scoped } from './profileScope';

// Long audio files (recordings, audiobooks, long voice notes) remember where they were stopped, so
// they carry on from there next time, like videos do. Songs under LONG_SECONDS always start at 0:00.

const KEY = 'tunely:audioPositions:v1'; // { [song id]: seconds }, oldest first
export const LONG_SECONDS = 600;
const MAX = 200;
let cache = null; // { key, map } for the current profile

async function load() {
  const key = scoped(KEY);
  if (cache?.key === key) return cache.map;
  let map = {};
  try { map = JSON.parse((await AsyncStorage.getItem(key)) || '{}'); } catch (e) { /* start empty */ }
  cache = { key, map };
  return map;
}

const isLong = (duration) => duration >= LONG_SECONDS;

/** Where `track` was stopped (seconds), or 0. */
export async function savedPosition(track) {
  if (!track || !isLong(track.duration || 0)) return 0;
  return (await load())[track.id] || 0;
}

/** Remember `seconds` into `track`; near the start or the end it forgets it instead. */
export async function savePosition(track, seconds, duration) {
  const dur = duration || track?.duration || 0;
  if (!track?.id || !isLong(dur)) return;
  const map = await load();
  delete map[track.id];
  if (seconds > 10 && seconds < dur - 30) map[track.id] = Math.round(seconds);
  const keys = Object.keys(map);
  if (keys.length > MAX) keys.slice(0, keys.length - MAX).forEach((k) => delete map[k]);
  AsyncStorage.setItem(scoped(KEY), JSON.stringify(map)).catch(() => {});
}

export { isLong };

/** Long files stopped part-way, most recently stopped first: [{ id, position }]. */
export async function stoppedPartWay() {
  const map = await load();
  return Object.keys(map).reverse().map((id) => ({ id, position: map[id] }));
}

// ---- speed per book: a long file keeps its own speed (e.g. 1.25× for one audiobook) ----
const SPEED_KEY = 'tunely:bookSpeeds:v1'; // { [song id]: speed }
let speeds = null;
const speedListeners = new Set();

export async function loadBookSpeeds() {
  if (!speeds) {
    try { speeds = JSON.parse((await AsyncStorage.getItem(scoped(SPEED_KEY))) || '{}'); } catch (e) { speeds = {}; }
  }
  return speeds;
}

/** The speed saved for this long file, or null. (Call loadBookSpeeds() once first.) */
export const bookSpeedOf = (id) => (speeds && speeds[id]) || null;

export async function setBookSpeed(id, speed) {
  const map = await loadBookSpeeds();
  if (speed === 1) delete map[id]; else map[id] = speed;
  const keys = Object.keys(map);
  if (keys.length > MAX) keys.slice(0, keys.length - MAX).forEach((k) => delete map[k]);
  AsyncStorage.setItem(scoped(SPEED_KEY), JSON.stringify(map)).catch(() => {});
  speedListeners.forEach((fn) => fn());
}

export function onBookSpeedChange(fn) {
  speedListeners.add(fn);
  return () => speedListeners.delete(fn);
}
