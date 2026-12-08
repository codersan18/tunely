// "1.2K listeners": how many people played each song of Tunely's online library.
// Loaded once (and again after 10 minutes) and shared by every song row and the player.
// Only library songs (with a songId) have a count; songs saved on the phone don't.

import { useEffect, useState } from 'react';
import { fetchListeners } from '../api/catalog';

const FRESH_MS = 10 * 60 * 1000;
let counts = new Map(); // server song id -> listeners
let loadedAt = 0;
let loading = null;
const subscribers = new Set();

function refresh() {
  if (loading || Date.now() - loadedAt < FRESH_MS) return;
  loading = fetchListeners()
    .then((rows) => {
      counts = new Map(rows.map((r) => [r.id, r.listeners]));
      loadedAt = Date.now();
      subscribers.forEach((fn) => fn());
    })
    .catch(() => { loadedAt = Date.now() - FRESH_MS + 60 * 1000; }) // offline: try again in a minute
    .finally(() => { loading = null; });
}

/** 950 -> "950", 1234 -> "1.2K", 2500000 -> "2.5M". */
export function shortCount(n) {
  if (n < 1000) return String(n);
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
}

/** "1 listener" / "1.2K listeners", or '' when the song has none (or isn't a library song). */
export function listenersLabel(n) {
  if (!n) return '';
  return `${shortCount(n)} ${n === 1 ? 'listener' : 'listeners'}`;
}

/** The listener count of a track (0 while loading, offline, or for phone songs). */
export function useListeners(track) {
  const songId = track?.songId;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!songId) return undefined;
    const fn = () => setTick((t) => t + 1);
    subscribers.add(fn);
    refresh();
    return () => { subscribers.delete(fn); };
  }, [songId]);
  return songId ? counts.get(songId) || 0 : 0;
}
