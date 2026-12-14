// Playlists as .m3u files, the format most music players read and write: one song file per line,
// with an optional "#EXTINF:seconds,Artist - Title" line before it.
import * as DocumentPicker from 'expo-document-picker';
import { readTextFile, saveTextFile } from './textFile';
import { tr } from '../i18n';

// "file:///storage/emulated/0/Music/a%20b.mp3" → "/storage/emulated/0/Music/a b.mp3"
function filePath(url) {
  if (typeof url !== 'string') return '';
  const raw = url.startsWith('file://') ? url.slice(7) : url;
  try { return decodeURIComponent(raw); } catch (e) { return raw; }
}
const baseName = (p) => String(p || '').split(/[/\\]/).pop().toLowerCase();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9À-￿]+/g, '');

const safeName = (s) => String(s || 'Playlist').replace(/[\\/:*?"<>|\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Playlist';

/** Save `tracks` as "<title>.m3u" in a folder the person picks. The file's name, or null if cancelled. */
export function exportM3u(title, tracks) {
  const lines = ['#EXTM3U', `#PLAYLIST:${title}`];
  for (const t of tracks) {
    const path = filePath(t.url);
    if (!path) continue;
    lines.push(`#EXTINF:${Math.round(t.duration || -1)},${t.artist ? `${t.artist} - ` : ''}${t.title}`, path);
  }
  return saveTextFile(`${safeName(title)}.m3u`, `${lines.join('\n')}\n`, 'audio/x-mpegurl');
}

function parse(text) {
  const entries = [];
  let info = null;
  let name = null;
  for (const line of String(text).replace(/^﻿/, '').split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    if (l.startsWith('#PLAYLIST:')) { name = l.slice(10).trim(); continue; }
    if (l.startsWith('#EXTINF:')) { info = l.slice(l.indexOf(',') + 1).trim(); continue; }
    if (l.startsWith('#')) continue;
    entries.push({ path: filePath(l), info });
    info = null;
  }
  return { name, entries };
}

/**
 * Pick an .m3u file and find its songs among `songs` (the songs on the phone): by file name, else by
 * "Artist - Title". { name, tracks, total } or null if cancelled. Throws if it isn't a playlist.
 */
export async function importM3u(songs) {
  const res = await DocumentPicker.getDocumentAsync({ type: ['audio/x-mpegurl', 'audio/mpegurl', 'application/vnd.apple.mpegurl', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const { name, entries } = parse(await readTextFile(asset));
  if (!entries.length) throw new Error(tr('That file has no songs in it, or isn\'t a playlist (.m3u).'));

  const byFile = new Map();
  const byInfo = new Map();
  for (const t of songs) {
    const file = baseName(filePath(t.url));
    if (file && !byFile.has(file)) byFile.set(file, t);
    for (const k of [norm(`${t.artist} - ${t.title}`), norm(t.title)]) if (k && !byInfo.has(k)) byInfo.set(k, t);
  }
  const seen = new Set();
  const tracks = [];
  for (const e of entries) {
    const t = byFile.get(baseName(e.path))
      || (e.info && (byInfo.get(norm(e.info)) || byInfo.get(norm(e.info.replace(/^.*? - /, '')))))
      || byInfo.get(norm(baseName(e.path).replace(/\.[^.]+$/, '')));
    if (t && !seen.has(t.id)) { seen.add(t.id); tracks.push(t); }
  }
  const fileTitle = (asset.name || '').replace(/\.m3u8?$/i, '');
  return { name: name || fileTitle || tr('Imported playlist'), tracks, total: entries.length };
}

/**
 * A pasted list of songs, one per line ("Artist - Title", "Title by Artist", "1. Title"...), matched
 * to `songs` (the songs on the phone). → { tracks, total, missing: [line] }
 */
export function matchList(text, songs) {
  const lines = String(text || '').split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/\s*[([]\d+:\d+[)\]]\s*$/, '').trim())
    .filter(Boolean);
  const byInfo = new Map();
  for (const t of songs) {
    for (const k of [norm(`${t.artist} - ${t.title}`), norm(`${t.title} - ${t.artist}`), norm(t.title)]) if (k && !byInfo.has(k)) byInfo.set(k, t);
  }
  const seen = new Set();
  const tracks = [];
  const missing = [];
  for (const line of lines) {
    const by = line.match(/^(.+?)\s+by\s+(.+)$/i);
    const tries = [line, by && `${by[2]} - ${by[1]}`, by && by[1], line.replace(/^.*? [-–—] /, '')].filter(Boolean);
    const t = tries.map((x) => byInfo.get(norm(x))).find(Boolean);
    if (t) { if (!seen.has(t.id)) { seen.add(t.id); tracks.push(t); } } else missing.push(line);
  }
  return { tracks, total: lines.length, missing };
}
