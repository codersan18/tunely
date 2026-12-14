import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AudioEditor, { EDITOR_SUPPORTED } from '../../modules/audio-editor';

// How loud each song is, and where its music really starts and ends.
// Each song on the phone (or picked on this computer) is measured once, the first time it is about
// to play, by reading the whole file in the background (the editor's own reader, so no new APK).
// The player then:
//   - turns loud songs down to the same level as the rest ("Same volume for every song"),
//   - skips silence at the start and end of songs, and starts the crossfade where the music ends.
// Songs streamed from VibeRoom's server aren't measured: that would download every song twice.

const KEY = 'tunely:loudness:v1';
const TARGET_DB = -8;   // songs louder than this are turned down to it (the player can't go above 100%)
const MAX_CUT_DB = -10; // never turn a song down more than this
const SILENT = 0.015;   // a slice quieter than this (about -36 dB) counts as silence
const KEEP = 4000;      // remember this many songs

let cache = null; // song id -> { g: gain dB, s: music starts (s), e: music ends (s), d: length (s), t: when measured }
let loading = null;
const pending = new Map();
const failed = new Set(); // couldn't be read this session: don't keep trying
let chain = Promise.resolve();
let held = false;

function load() {
  if (!loading) {
    loading = AsyncStorage.getItem(KEY)
      .then((raw) => { cache = raw ? JSON.parse(raw) : {}; })
      .catch(() => { cache = {}; });
  }
  return loading;
}
load();

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const ids = Object.keys(cache);
    if (ids.length > KEEP) {
      ids.sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0)).slice(0, ids.length - KEEP).forEach((id) => { delete cache[id]; });
    }
    AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
  }, 2000);
}

/** The volume outline (loudest point of each short slice, 0–1) → level, gain and where the music is. */
export function fromPeaks(peaks, step) {
  let first = -1;
  let last = -1;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < peaks.length; i += 1) {
    const p = peaks[i];
    if (p > SILENT) {
      if (first < 0) first = i;
      last = i;
      sum += p * p;
      n += 1;
    }
  }
  if (first < 0 || !n) return null;
  // The average over the parts with music follows how loud a song feels better than its single loudest moment.
  const level = 10 * Math.log10(sum / n);
  const g = Math.max(MAX_CUT_DB, Math.min(0, TARGET_DB - level));
  const r = (x) => Math.round(x * 10) / 10;
  return { g: r(g), s: r(first * step), e: r((last + 1) * step), d: r(peaks.length * step) };
}

// The browser: decode the file ourselves (the editor's reader keeps the decoded song for itself).
async function analyzeWeb(uri) {
  const Offline = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!Offline) return null;
  const bytes = await (await fetch(uri)).arrayBuffer();
  const buffer = await new Offline(1, 1, 44100).decodeAudioData(bytes);
  const per = Math.max(1, Math.floor(buffer.sampleRate / 10));
  const chans = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
  const peaks = [];
  for (let start = 0; start < buffer.length; start += per) {
    const end = Math.min(buffer.length, start + per);
    let peak = 0;
    for (const data of chans) for (let i = start; i < end; i += 1) { const v = Math.abs(data[i]); if (v > peak) peak = v; }
    peaks.push(peak);
  }
  return { peaks, durationMs: (buffer.length * 1000) / buffer.sampleRate };
}

function analyze(uri) {
  if (Platform.OS === 'web') return analyzeWeb(uri);
  if (!EDITOR_SUPPORTED || typeof AudioEditor?.analyze !== 'function') return Promise.resolve(null);
  return AudioEditor.analyze(uri);
}

// Only files on this device: a song from the server would have to be downloaded to be measured.
const measurable = (uri) => typeof uri === 'string' && /^(file|content|blob):/.test(uri);

/** What we know about a song, or null if it hasn't been measured (yet). */
export function songLevel(id) {
  return (cache && id && cache[id]) || null;
}

/** Measure a song in the background (once). Cheap to call again and again. */
export function measureSong(id, uri) {
  if (!id || !measurable(uri) || failed.has(id) || (cache && cache[id])) return;
  if (pending.has(id)) return;
  const job = chain.then(async () => {
    await load();
    if (cache[id] || held) return;
    try {
      const r = await analyze(uri);
      const info = r?.peaks?.length ? fromPeaks(r.peaks, r.durationMs / r.peaks.length / 1000) : null;
      if (!info) { failed.add(id); return; }
      cache[id] = { ...info, t: Date.now() };
      save();
    } catch (e) {
      if (e?.code !== 'ERR_CANCELLED') failed.add(id); // cancelled: the editor was closed, try again later
    }
  }).finally(() => pending.delete(id));
  pending.set(id, job);
  chain = job.catch(() => {});
}

/** While the song editor is open it has the file reader to itself. */
export function holdMeasuring(on) {
  held = on;
}

/** 0–1: how much to turn this song down (1 = not at all). */
export function gainOf(id) {
  const l = songLevel(id);
  return l ? 10 ** (l.g / 20) : 1;
}
