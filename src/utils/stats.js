// "Your VibeRoom": what this listener played. This device's own counts are kept here and sent to
// the account (components/LibrarySync.js); the other devices' counts come back as `remote` and are
// added in when the stats are shown.
// Grouped by month so it stays small however long the app is used:
//   months: { 'YYYY-MM': { s: seconds, n: plays, songs: { [id]: [plays, seconds] } } }
//   meta:   { [id]: { t: title, a: artist, w: artwork, l: local } }   (latest details of each song)
//   days:   { 'YYYY-MM-DD': { s: seconds, songs: { [id]: plays } } }  (the last ~400 days, this
//           device only: for streaks and "On this day")

import AsyncStorage from '@react-native-async-storage/async-storage';
import { scoped, getProfileScope, removeAllScopes } from './profileScope';
import { tr } from '../i18n';

// Per profile (utils/profileScope.js).
const KEY = 'tunely:stats:v1';
const REMOTE_KEY = 'tunely:stats:remote:v1';
let data = null;
let loadedFor = null; // the profile whose stats are loaded
let remote = { months: {}, meta: {} };
let loading = null;
let saveTimer = null;
const listeners = new Set();

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const dayKey = (d = new Date()) => `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
const MAX_DAYS = 400;

function load() {
  if (loadedFor !== getProfileScope()) { // another profile: start over
    clearTimeout(saveTimer);
    data = null;
    remote = { months: {}, meta: {} };
    loading = null;
    loadedFor = getProfileScope();
  }
  if (data) return Promise.resolve(data);
  if (!loading) {
    loading = AsyncStorage.multiGet([scoped(KEY), scoped(REMOTE_KEY)])
      .then(([[, raw], [, rawRemote]]) => {
        data = raw ? JSON.parse(raw) : { months: {}, meta: {} };
        if (rawRemote) remote = JSON.parse(rawRemote);
      })
      .catch(() => { data = data || { months: {}, meta: {} }; })
      .then(() => data);
  }
  return loading;
}

function save() {
  clearTimeout(saveTimer);
  const key = scoped(KEY);
  const snapshot = data;
  saveTimer = setTimeout(() => { AsyncStorage.setItem(key, JSON.stringify(snapshot)).catch(() => {}); }, 3000);
  listeners.forEach((fn) => fn());
}

// Add listening time for a song; `play` counts it as one play (after 30 s or half the song).
export async function addListen(track, seconds, play = false) {
  if (!track?.id || (seconds <= 0 && !play)) return;
  await load();
  const m = (data.months[monthKey()] ||= { s: 0, n: 0, songs: {} });
  const row = (m.songs[track.id] ||= [0, 0]);
  row[1] += Math.round(seconds);
  m.s += Math.round(seconds);
  if (play) { row[0] += 1; m.n += 1; }
  // The day log (streaks, "On this day"); the oldest days drop off.
  const days = (data.days ||= {});
  const today = dayKey();
  if (!days[today]) {
    const keys = Object.keys(days).sort();
    keys.slice(0, Math.max(0, keys.length - MAX_DAYS + 1)).forEach((k) => delete days[k]);
  }
  const day = (days[today] ||= { s: 0, songs: {} });
  day.s += Math.round(seconds);
  if (play) day.songs[track.id] = (day.songs[track.id] || 0) + 1;
  data.meta[track.id] = { t: track.title, a: track.artist, w: track.artwork || null, l: !!track.local };
  save();
}

/** This device's own counts, for syncing. */
export async function exportStats() {
  await load();
  return { months: data.months, meta: data.meta };
}

/** The account's other devices' counts, added together (from the sync). */
export async function setRemoteStats(others) {
  await load();
  remote = { months: others?.months || {}, meta: others?.meta || {} };
  AsyncStorage.setItem(scoped(REMOTE_KEY), JSON.stringify(remote)).catch(() => {});
  listeners.forEach((fn) => fn());
}

/** Forget everything, for every profile (signing out); or one profile's (it was deleted). */
export async function clearStats(onlyProfile = null) {
  clearTimeout(saveTimer);
  if (!onlyProfile || onlyProfile === loadedFor) {
    data = { months: {}, meta: {} };
    remote = { months: {}, meta: {} };
    loading = Promise.resolve(data);
  }
  await removeAllScopes([KEY, REMOTE_KEY], onlyProfile);
  listeners.forEach((fn) => fn());
}

export function onStatsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** All-time plays per song id (this device and the account's others): Map id → plays. */
export async function playCounts() {
  await load();
  const out = new Map();
  for (const source of [data, remote]) {
    for (const m of Object.values(source.months || {})) {
      for (const [id, [p]] of Object.entries(m.songs || {})) out.set(id, (out.get(id) || 0) + (p || 0));
    }
  }
  return out;
}

/** Map(song id → { plays, last: 'YYYY-MM' of the latest month it was played }), for smart playlists. */
export async function playInfo() {
  await load();
  const out = new Map();
  for (const source of [data, remote]) {
    for (const [month, m] of Object.entries(source.months || {})) {
      for (const [id, [p]] of Object.entries(m.songs || {})) {
        if (!p) continue;
        const row = out.get(id) || { plays: 0, last: '' };
        row.plays += p;
        if (month > row.last) row.last = month;
        out.set(id, row);
      }
    }
  }
  return out;
}

// period: 'month' | 'year' | 'all'
export async function getStats(period) {
  await load();
  const now = new Date();
  const wanted = (k) => (
    period === 'all' ? true
      : period === 'year' ? k.startsWith(`${now.getFullYear()}-`)
        : k === monthKey(now)
  );
  const songs = new Map();
  let seconds = 0;
  let plays = 0;
  for (const source of [data, remote]) { // this device + the account's other devices
    for (const [k, m] of Object.entries(source.months || {})) {
      if (!wanted(k)) continue;
      seconds += m.s || 0;
      plays += m.n || 0;
      for (const [id, [p, s]] of Object.entries(m.songs || {})) {
        const row = songs.get(id) || { plays: 0, seconds: 0 };
        row.plays += p;
        row.seconds += s;
        songs.set(id, row);
      }
    }
  }
  const meta = { ...remote.meta, ...data.meta };
  const toTrack = (id) => {
    const m = meta[id] || {};
    return { id, title: m.t || 'Unknown song', artist: m.a || 'Unknown artist', artwork: m.w || null, local: !!m.l };
  };
  const topSongs = [...songs.entries()]
    .filter(([, r]) => r.plays > 0)
    .sort((a, b) => b[1].plays - a[1].plays || b[1].seconds - a[1].seconds)
    .slice(0, 10)
    .map(([id, r]) => ({ track: toTrack(id), ...r }));
  const artists = new Map();
  for (const [id, r] of songs) {
    for (const name of (meta[id]?.a || 'Unknown artist').split(/\s*,\s*/)) {
      const a = artists.get(name) || { name, plays: 0, seconds: 0 };
      a.plays += r.plays;
      a.seconds += r.seconds;
      artists.set(name, a);
    }
  }
  const topArtists = [...artists.values()].filter((a) => a.plays > 0)
    .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, 5);
  return { seconds, plays, songCount: [...songs.values()].filter((r) => r.plays > 0).length, topSongs, topArtists };
}

// ---- Wrapped: the year in review (screens/WrappedScreen.js) ----

/** Is it Wrapped season? All of December. */
export const isWrappedSeason = (d = new Date()) => d.getMonth() === 11;

/** Years with any listening, newest first (for "Wrapped 2026" after December). */
export async function wrappedYears() {
  await load();
  const years = new Set();
  for (const source of [data, remote]) {
    for (const [k, m] of Object.entries(source.months || {})) if (m.n > 0 || m.s > 0) years.add(Number(k.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

/** One year of listening: minutes, top songs and artists, the busiest month, and more. */
export async function getWrapped(year) {
  await load();
  const prefix = `${year}-`;
  const songs = new Map();
  const months = Array.from({ length: 12 }, () => ({ s: 0, n: 0 }));
  for (const source of [data, remote]) {
    for (const [k, m] of Object.entries(source.months || {})) {
      if (!k.startsWith(prefix)) continue;
      const mi = Number(k.slice(5, 7)) - 1;
      if (mi < 0 || mi > 11) continue;
      months[mi].s += m.s || 0;
      months[mi].n += m.n || 0;
      for (const [id, [p, s]] of Object.entries(m.songs || {})) {
        const row = songs.get(id) || { plays: 0, seconds: 0 };
        row.plays += p || 0;
        row.seconds += s || 0;
        songs.set(id, row);
      }
    }
  }
  const meta = { ...remote.meta, ...data.meta };
  const toTrack = (id) => {
    const m = meta[id] || {};
    return { id, title: m.t || 'Unknown song', artist: m.a || 'Unknown artist', artwork: m.w || null, local: !!m.l };
  };
  const played = [...songs.entries()].filter(([, r]) => r.plays > 0);
  const topSongs = played
    .sort((a, b) => b[1].plays - a[1].plays || b[1].seconds - a[1].seconds)
    .slice(0, 5)
    .map(([id, r]) => ({ track: toTrack(id), ...r }));
  const artists = new Map();
  for (const [id, r] of songs) {
    for (const name of (meta[id]?.a || 'Unknown artist').split(/\s*,\s*/)) {
      if (!name || name === 'Unknown artist') continue;
      const a = artists.get(name) || { name, plays: 0, seconds: 0, artwork: null };
      a.plays += r.plays;
      a.seconds += r.seconds;
      if (!a.artwork && meta[id]?.w) a.artwork = meta[id].w;
      artists.set(name, a);
    }
  }
  const allArtists = [...artists.values()].filter((a) => a.plays > 0);
  const topArtists = allArtists.sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, 5);
  const seconds = months.reduce((t, m) => t + m.s, 0);
  const plays = months.reduce((t, m) => t + m.n, 0);
  const busiest = months.reduce((best, m, i) => (m.s > months[best].s ? i : best), 0);
  // The most played song of each month (null for months with nothing played).
  const monthTops = Array(12).fill(null);
  for (let mi = 0; mi < 12; mi += 1) {
    const k = `${year}-${String(mi + 1).padStart(2, '0')}`;
    const counts = {};
    for (const source of [data, remote]) {
      for (const [id, [p]] of Object.entries(source.months?.[k]?.songs || {})) counts[id] = (counts[id] || 0) + (p || 0);
    }
    const best = Object.entries(counts).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1])[0];
    if (best) monthTops[mi] = { track: toTrack(best[0]), plays: best[1] };
  }
  return {
    year, seconds, plays, months, monthTops,
    minutes: Math.round(seconds / 60),
    songCount: played.length,
    artistCount: allArtists.length,
    busiestMonth: months[busiest].s > 0 ? busiest : -1,
    topSongs, topArtists,
  };
}

// ---- Streaks, badges, "On this day", artists ----

const DAY_MS = 24 * 60 * 60 * 1000;
const metaOf = () => ({ ...remote.meta, ...data.meta });
const trackOf = (meta, id) => {
  const m = meta[id] || {};
  return { id, title: m.t || 'Unknown song', artist: m.a || 'Unknown artist', artwork: m.w || null, local: !!m.l };
};

/** Days in a row with some listening: { current, best, today } (counted since the day log began). */
export async function getStreak() {
  await load();
  const days = data.days || {};
  const on = (d) => (days[dayKey(d)]?.s || 0) > 0 || Object.keys(days[dayKey(d)]?.songs || {}).length > 0;
  const now = new Date();
  // Today doesn't break the streak yet: count back from yesterday if nothing's played today.
  let d = new Date(now);
  const today = on(d);
  if (!today) d = new Date(now.getTime() - DAY_MS);
  let current = 0;
  while (on(d)) { current += 1; d = new Date(d.getTime() - DAY_MS); }
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of Object.keys(days).sort()) {
    if (!((days[k].s || 0) > 0 || Object.keys(days[k].songs || {}).length)) continue;
    const t = new Date(`${k}T12:00:00`).getTime();
    run = prev != null && Math.round((t - prev) / DAY_MS) === 1 ? run + 1 : 1;
    prev = t;
    best = Math.max(best, run);
  }
  return { current, best: Math.max(best, current), today };
}

// Badges: earned from all-time totals and the best streak.
const BADGES = [
  { key: 'h1', icon: 'headset', title: tr('First hour'), need: tr('Listen for 1 hour'), test: (t) => t.hours >= 1 },
  { key: 'h10', icon: 'musical-notes', title: tr('10 hours'), need: tr('Listen for 10 hours'), test: (t) => t.hours >= 10 },
  { key: 'h100', icon: 'flame', title: tr('100 hours'), need: tr('Listen for 100 hours'), test: (t) => t.hours >= 100 },
  { key: 'h500', icon: 'planet', title: tr('500 hours'), need: tr('Listen for 500 hours'), test: (t) => t.hours >= 500 },
  { key: 'p100', icon: 'play-circle', title: tr('100 plays'), need: tr('Play 100 songs'), test: (t) => t.plays >= 100 },
  { key: 'p1000', icon: 'albums', title: tr('1,000 plays'), need: tr('Play 1,000 songs'), test: (t) => t.plays >= 1000 },
  { key: 's50', icon: 'compass', title: tr('Explorer'), need: tr('Play 50 different songs'), test: (t) => t.songs >= 50 },
  { key: 's250', icon: 'earth', title: tr('Collector'), need: tr('Play 250 different songs'), test: (t) => t.songs >= 250 },
  { key: 'a20', icon: 'people', title: tr('Wide taste'), need: tr('Play 20 different artists'), test: (t) => t.artists >= 20 },
  { key: 'st3', icon: 'calendar', title: tr('3 days in a row'), need: tr('Listen 3 days in a row'), test: (t) => t.streak >= 3 },
  { key: 'st7', icon: 'calendar-number', title: tr('A week in a row'), need: tr('Listen 7 days in a row'), test: (t) => t.streak >= 7 },
  { key: 'st30', icon: 'trophy', title: tr('A month in a row'), need: tr('Listen 30 days in a row'), test: (t) => t.streak >= 30 },
];

/** Every badge with `earned` true or false, earned ones first. */
export async function getBadges() {
  const [all, streak] = await Promise.all([getStats('all'), getStreak()]);
  const meta = metaOf();
  const artists = new Set();
  for (const source of [data, remote]) {
    for (const m of Object.values(source.months || {})) {
      for (const [id, [p]] of Object.entries(m.songs || {})) {
        if (p > 0) (meta[id]?.a || '').split(/\s*,\s*/).filter(Boolean).forEach((a) => artists.add(a));
      }
    }
  }
  const totals = { hours: all.seconds / 3600, plays: all.plays, songs: all.songCount, artists: artists.size, streak: streak.best };
  const list = BADGES.map(({ test, ...b }) => ({ ...b, earned: test(totals) }));
  return [...list.filter((b) => b.earned), ...list.filter((b) => !b.earned)];
}

/**
 * "On this day": what was played on this date a year ago, else a month ago (from the day log),
 * else this month last year (from the monthly counts). → { label, songs: [track] } or null.
 */
export async function onThisDay(d = new Date()) {
  await load();
  const meta = metaOf();
  const top = (counts) => Object.entries(counts || {}).filter(([, p]) => p > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => trackOf(meta, id));
  const yearAgo = new Date(d); yearAgo.setFullYear(d.getFullYear() - 1);
  const monthAgo = new Date(d); monthAgo.setMonth(d.getMonth() - 1);
  for (const [when, label] of [[yearAgo, tr('On this day last year')], [monthAgo, tr('On this day last month')]]) {
    if (when.getDate() !== d.getDate()) continue; // e.g. 31 March → there's no 31 February
    const songs = top(data.days?.[dayKey(when)]?.songs);
    if (songs.length) return { label, songs };
  }
  const counts = {};
  for (const source of [data, remote]) {
    for (const [id, [p]] of Object.entries(source.months?.[monthKey(yearAgo)]?.songs || {})) counts[id] = (counts[id] || 0) + (p || 0);
  }
  const songs = top(counts);
  return songs.length ? { label: tr('This month last year'), songs } : null;
}

/** One artist's all-time listening: { plays, seconds }. */
export async function artistTotals(name) {
  await load();
  const meta = metaOf();
  const key = String(name || '').toLowerCase();
  let plays = 0;
  let seconds = 0;
  for (const source of [data, remote]) {
    for (const m of Object.values(source.months || {})) {
      for (const [id, [p, s]] of Object.entries(m.songs || {})) {
        if ((meta[id]?.a || '').split(/\s*,\s*/).some((a) => a.toLowerCase() === key)) { plays += p || 0; seconds += s || 0; }
      }
    }
  }
  return { plays, seconds };
}

/** Plays per song id for this month only (for "On repeat"). */
export async function monthPlays() {
  await load();
  const out = new Map();
  for (const source of [data, remote]) {
    for (const [id, [p]] of Object.entries(source.months?.[monthKey()]?.songs || {})) out.set(id, (out.get(id) || 0) + (p || 0));
  }
  return out;
}

/**
 * Last week (Monday to Sunday) from the day log: { minutes, plays, days, top: track | null } or null
 * when nothing was played. Shown on Home early in the week.
 */
export async function lastWeek(d = new Date()) {
  await load();
  const days = data.days || {};
  const monday = new Date(d);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 7); // last week's Monday
  let seconds = 0;
  let plays = 0;
  let active = 0;
  const counts = {};
  for (let i = 0; i < 7; i += 1) {
    const day = days[dayKey(new Date(monday.getTime() + i * DAY_MS))];
    if (!day) continue;
    seconds += day.s || 0;
    if ((day.s || 0) > 0) active += 1;
    for (const [id, p] of Object.entries(day.songs || {})) { counts[id] = (counts[id] || 0) + p; plays += p; }
  }
  if (!seconds && !plays) return null;
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return { minutes: Math.round(seconds / 60), plays, days: active, top: best ? { ...trackOf(metaOf(), best[0]), plays: best[1] } : null };
}
