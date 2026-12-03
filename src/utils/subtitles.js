// Subtitle files for the video player: SubRip (.srt) and WebVTT (.vtt).
// parseSubtitles(text) → [{ start, end, text }] in seconds, sorted; cueAt(cues, t) → the text at t.

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const toSeconds = (m) => (Number(m[1] || 0) * 3600) + (Number(m[2]) * 60) + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;

// <i>, <b>, <font …>, {\an8} and similar styling marks are dropped; the words stay.
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();

export function parseSubtitles(text) {
  const cues = [];
  const blocks = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [from, to] = lines[at].split('-->');
    const a = from.match(TIME);
    const b = to?.match(TIME);
    if (!a || !b) continue;
    const words = clean(lines.slice(at + 1).join('\n'));
    if (words) cues.push({ start: toSeconds(a), end: toSeconds(b), text: words });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** The cue text showing at `t` seconds (several cues at once are joined), or ''. */
export function cueAt(cues, t) {
  if (!cues?.length) return '';
  // Binary search for the last cue starting at or before t, then look back for overlaps.
  let lo = 0; let hi = cues.length - 1; let i = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) { i = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const out = [];
  for (let j = i; j >= 0 && j > i - 5; j -= 1) if (cues[j].end > t) out.unshift(cues[j].text);
  return out.join('\n');
}
