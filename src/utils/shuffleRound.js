import { findDuplicates } from './duplicates';

const RECENT_LIMIT = 3;

export function duplicateSongKeys(tracks) {
  const byArtist = new Map();
  for (const track of tracks) {
    if (!track.duration) continue;
    const artist = (track.artist || '').trim().toLowerCase();
    if (!byArtist.has(artist)) byArtist.set(artist, []);
    byArtist.get(artist).push(track);
  }
  const keys = new Map();
  for (const tracks of byArtist.values()) {
    for (const group of findDuplicates(tracks)) {
      for (const track of group) keys.set(track.id, group[0].id);
    }
  }
  return keys;
}

export function newShuffleRound() {
  return { heard: new Set(), recent: [], manual: new Set(), currentQid: null };
}

export function recordShuffleTrack(round, track, keyOf) {
  if (round.currentQid === track.qid) return;
  const key = keyOf(track);
  round.currentQid = track.qid;
  round.heard.add(key);
  round.recent = [key, ...round.recent.filter((played) => played !== key)].slice(0, RECENT_LIMIT);
  if (track.manual) round.manual.add(track.qid);
}

// Skip choices change preference within a round. They never make a heard song eligible early.
export function shuffleCandidates(round, current, tracks, keyOf, skipped) {
  const currentKey = keyOf(current);
  const pool = new Map();
  for (const track of tracks) {
    const key = keyOf(track);
    if (key === currentKey || pool.has(key) || (track.manual && round.manual.has(track.qid))) continue;
    pool.set(key, track);
  }
  const fresh = [...pool].filter(([key]) => !round.heard.has(key));
  if (!fresh.length && pool.size) round.heard.clear();
  const eligible = fresh.length ? fresh : [...pool];
  const outsideRecent = eligible.filter(([key]) => !round.recent.includes(key));
  if (!outsideRecent.length) {
    // A short list may have to repeat. Use the song farthest back in the history.
    const oldest = round.recent.findLast((key) => eligible.some(([candidate]) => candidate === key));
    return oldest === undefined ? [] : [pool.get(oldest)];
  }
  const preferred = skipped && outsideRecent.filter(([, track]) => !skipped.has(track.id));
  return (preferred?.length ? preferred : outsideRecent).map(([, track]) => track);
}
