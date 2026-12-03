// Lyrics for songs on the phone: an .lrc file next to the song (same name), or the lyrics stored
// inside the song file. LRC lines ([mm:ss.xx] words) follow the song; plain text just scrolls.
// loadLyrics(track) → { synced, lines: [{ time, text }] } or null.
import { readLyricsTag } from './readTags';
import { readSiblingText } from './textFile';

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

export function parseLyrics(text) {
  const raw = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return null;
  const timed = [];
  const plain = [];
  let offset = 0;
  for (const line of raw.split('\n')) {
    const off = line.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (off) { offset = Number(off[1]) / 1000; continue; }
    const stamps = [...line.matchAll(STAMP)];
    const words = line.replace(STAMP, '').trim();
    if (stamps.length) {
      for (const m of stamps) {
        const time = Number(m[1]) * 60 + Number(m[2]) + Number((m[3] || '0').padEnd(3, '0')) / 1000;
        timed.push({ time, text: words });
      }
    } else if (!/^\[[a-z]+:.*\]$/i.test(line.trim())) { // [ar:…], [ti:…] and other info lines
      plain.push(line.trim());
    }
  }
  if (timed.length >= 3) {
    return { synced: true, lines: timed.map((l) => ({ ...l, time: Math.max(0, l.time - offset) })).sort((a, b) => a.time - b.time) };
  }
  const lines = plain.length ? plain : raw.split('\n');
  return { synced: false, lines: lines.map((t) => ({ time: null, text: t })) };
}

/** Which synced line is showing at `t` seconds (-1 before the first). */
export function lineAt(lines, t) {
  let lo = 0; let hi = lines.length - 1; let i = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) { i = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return i;
}

const cache = new Map(); // song id → lyrics or null
export async function loadLyrics(track) {
  if (!track?.local || !track.url) return null;
  if (cache.has(track.id)) return cache.get(track.id);
  let found = null;
  try {
    found = parseLyrics(await readSiblingText(track.url, 'lrc'));
    if (!found) found = parseLyrics(await readLyricsTag(track.url));
  } catch (e) { /* unreadable: no lyrics */ }
  cache.set(track.id, found);
  return found;
}
