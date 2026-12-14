import { playCounts } from './stats';
import { similarity } from './smartShuffle';
import { tr } from '../i18n';

// Mixes of the day (Home → Made for you): a few mixes that change every day. Each is built around an
// artist you play a lot (before there are plays: a language or mood), and filled up with songs like
// theirs. They stay the same all day, so a mix you liked this morning is still there tonight.

const MIXES = 4;
const SIZE = 30;
const OWN_SHARE = 0.4; // songs by the mix's own artist; the rest are songs like theirs
export const MIX_COLORS = [['#5B2BD6', '#E0306E'], ['#0F6B5C', '#2BD69B'], ['#7A2E10', '#FFB86B'], ['#1A3A8B', '#6BC6FF']];

// Random numbers that come out the same all day (a new set tomorrow).
function dayRandom(salt) {
  let h = 2166136261;
  const s = `${new Date().toDateString()}|${salt}`;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  if (!h) h = 1;
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 1000000) / 1000000;
  };
}
function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const artistsOf = (t) => (t.artist || '').split(/\s*,\s*|\s+&\s+|\s+feat\.?\s+/i).map((s) => s.trim()).filter((a) => a && !/^unknown/i.test(a));

let cache = { key: '', mixes: [] };

/** → [{ key, title, description, colors, artwork, tracks }] (empty for small libraries). */
export async function dailyMixes(songs, liked = []) {
  if (songs.length < 12) return [];
  const key = `${new Date().toDateString()}|${songs.length}|${liked.length}`;
  if (cache.key === key) return cache.mixes;
  const counts = await playCounts().catch(() => new Map());
  const likedIds = new Set(liked.map((t) => t.id));
  const score = (t) => (counts.get(t.id) || 0) + (likedIds.has(t.id) ? 3 : 0);

  // The artists you play most (with at least 2 songs here). Which of the top ones lead changes daily.
  const byArtist = new Map();
  for (const t of songs) {
    for (const a of artistsOf(t)) {
      const k = a.toLowerCase();
      const e = byArtist.get(k) || { name: a, songs: [], score: 0 };
      e.songs.push(t);
      e.score += score(t);
      byArtist.set(k, e);
    }
  }
  const pickRnd = dayRandom('seeds');
  const groups = [...byArtist.values()].filter((e) => e.songs.length >= 2 && e.score > 0)
    .sort((a, b) => b.score - a.score).slice(0, 8)
    .map((e) => ({ e, k: e.score * (0.6 + pickRnd()) })).sort((a, b) => b.k - a.k).slice(0, MIXES)
    .map(({ e }) => ({ title: tr('{x} mix', { x: e.name }), songs: e.songs }));

  // Not enough listening yet: a mix per language, then per mood.
  for (const field of ['language', 'mood']) {
    if (groups.length >= 2) break;
    const m = new Map();
    for (const t of songs) if (t[field]) m.set(t[field], [...(m.get(t[field]) || []), t]);
    for (const [name, list] of [...m.entries()].sort((a, b) => b[1].length - a[1].length)) {
      if (groups.length >= MIXES) break;
      if (list.length >= 8) groups.push({ title: tr('{x} mix', { x: tr(name) }), songs: list });
    }
  }

  // Still nothing (a new library with no tags): the artists with the most songs here.
  if (groups.length < 2) {
    const have = new Set(groups.map((g) => g.title));
    [...byArtist.values()].filter((e) => e.songs.length >= 3).sort((a, b) => b.songs.length - a.songs.length)
      .map((e) => ({ title: tr('{x} mix', { x: e.name }), songs: e.songs }))
      .filter((g) => !have.has(g.title)).slice(0, MIXES - groups.length).forEach((g) => groups.push(g));
  }

  const used = new Map(); // song id → how many mixes it's in already, to keep the mixes different
  const mixes = groups.map((g, i) => {
    const rnd = dayRandom(`mix${i}`);
    const ownIds = new Set(g.songs.map((t) => t.id));
    // Their songs, the ones you play first (in today's order).
    const own = shuffle(g.songs, rnd).sort((a, b) => (score(b) > 0) - (score(a) > 0)).slice(0, Math.round(SIZE * OWN_SHARE));
    const ref = own.slice(0, 6);
    const like = songs.filter((t) => !ownIds.has(t.id))
      .map((t) => ({ t, s: Math.max(...ref.map((x) => similarity(x, t))) + Math.min(3, score(t)) * 0.5 + rnd() * 2 - (used.get(t.id) || 0) * 2 }))
      .sort((a, b) => b.s - a.s).slice(0, SIZE - own.length).map((x) => x.t);
    // One of theirs, then two like it.
    const tracks = [];
    while (own.length || like.length) tracks.push(own.length && (tracks.length % 3 === 0 || !like.length) ? own.shift() : like.shift());
    tracks.forEach((t) => used.set(t.id, (used.get(t.id) || 0) + 1));
    const names = [...new Set(tracks.flatMap(artistsOf))].slice(0, 3);
    return {
      key: `mix${i}`, title: g.title, colors: MIX_COLORS[i % MIX_COLORS.length], tracks,
      description: names.length ? tr('{names} and more', { names: names.join(', ') }) : tr('Made for you today'),
      artwork: tracks.filter((t) => t.artwork).slice(0, 4).map((t) => t.artwork),
    };
  }).filter((m) => m.tracks.length >= 8);
  cache = { key, mixes };
  return mixes;
}
