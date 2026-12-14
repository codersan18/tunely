// "1.2K listeners": how many different people (devices) played a song.
// - Library songs (with a songId): every count comes in one request, refreshed after 10 minutes.
// - Songs saved on the phone: counted by a scrambled title + artist code (utils/songKey.js), so
//   the same song on different phones adds up. Only the codes of the songs on screen are asked
//   for, gathered for a moment and sent together.

import { useEffect, useState } from 'react';
import { fetchListeners, fetchKeyListeners } from '../api/catalog';
import { songKey } from './songKey';
import { tr } from '../i18n';

const FRESH_MS = 10 * 60 * 1000;
const BATCH = 500;
const subscribers = new Set();
const notify = () => subscribers.forEach((fn) => fn());

// ---- library songs ----
let counts = new Map(); // server song id -> listeners
let loadedAt = 0;
let loading = null;

function refreshLibrary() {
  if (loading || Date.now() - loadedAt < FRESH_MS) return;
  loading = fetchListeners()
    .then((rows) => {
      counts = new Map(rows.map((r) => [r.id, r.listeners]));
      loadedAt = Date.now();
      notify();
    })
    .catch(() => { loadedAt = Date.now() - FRESH_MS + 60 * 1000; }) // offline: try again in a minute
    .finally(() => { loading = null; });
}

// ---- phone songs ----
const keyCounts = new Map(); // songKey -> { n, at }
const wanted = new Set(); // codes waiting to be asked for
let timer = null;

function flushKeys() {
  timer = null;
  const keys = [...wanted];
  wanted.clear();
  for (let i = 0; i < keys.length; i += BATCH) {
    const part = keys.slice(i, i + BATCH);
    fetchKeyListeners(part)
      .then((got) => {
        const at = Date.now();
        part.forEach((k) => keyCounts.set(k, { n: got[k] || 0, at }));
        notify();
      })
      .catch(() => {
        // Offline: ask again in a minute.
        const at = Date.now() - FRESH_MS + 60 * 1000;
        part.forEach((k) => { if (!keyCounts.has(k)) keyCounts.set(k, { n: 0, at }); });
      });
  }
}

function askKey(key) {
  const have = keyCounts.get(key);
  if (have && Date.now() - have.at < FRESH_MS) return;
  wanted.add(key);
  if (!timer) timer = setTimeout(flushKeys, 300);
}

/** 950 -> "950", 1234 -> "1.2K", 2500000 -> "2.5M". */
export function shortCount(n) {
  if (n < 1000) return String(n);
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
}

/** "1 listener" / "1.2K listeners", or '' when nobody has played it yet (or while loading). */
export function listenersLabel(n) {
  if (!n) return '';
  return tr(n === 1 ? '{n} listener' : '{n} listeners', { n: shortCount(n) });
}

/** The listener count of a track (0 while loading or offline). */
export function useListeners(track) {
  const songId = track?.songId;
  const key = songId ? null : songKey(track);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!songId && !key) return undefined;
    const fn = () => setTick((t) => t + 1);
    subscribers.add(fn);
    if (songId) refreshLibrary(); else askKey(key);
    return () => { subscribers.delete(fn); };
  }, [songId, key]);
  if (songId) return counts.get(songId) || 0;
  return key ? keyCounts.get(key)?.n || 0 : 0;
}

// ---- Popular on VibeRoom: the phone's songs ranked by how many people played them this week ----
let weekly = { at: 0, sig: '', map: null };

/** Map(track id → listeners in the last 7 days) for these songs (cached for 10 minutes). */
export async function weeklyListeners(tracks) {
  const byKey = new Map();
  for (const t of tracks || []) { const k = songKey(t); if (k && !byKey.has(k)) byKey.set(k, []); if (k) byKey.get(k).push(t.id); }
  const keys = [...byKey.keys()];
  const sig = `${keys.length}:${keys[0] || ''}:${keys[keys.length - 1] || ''}`;
  if (weekly.map && weekly.sig === sig && Date.now() - weekly.at < 10 * 60 * 1000) return weekly.map;
  const map = new Map();
  for (let i = 0; i < keys.length; i += 500) {
    const counts = await fetchKeyListeners(keys.slice(i, i + 500), undefined, 7);
    for (const [k, n] of Object.entries(counts)) (byKey.get(k) || []).forEach((id) => map.set(id, n));
  }
  weekly = { at: Date.now(), sig, map };
  return map;
}
