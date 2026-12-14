// Tidies song titles and artist names from file names and tags, which are often full of extras:
// "01 - Hukum (Official Video) [320kbps] - MassTamilan.dev" -> "Hukum".
// Keeps what matters: (From "Jailer"), (Remix), (Unplugged), (feat. …).

// Download sites and their leftovers (Tamil, Hindi and general).
const SITES = /\b(?:www\.)?(?:mass ?tamilan|masstamilan|isaimini|starmusiq|tamil ?wire|tamilwire|kuttyweb|pagalworld|pagal ?world|mr ?jatt|djpunjab|songs ?pk|songspk|naa ?songs|naasongs|tamiltunes|sensongs|5starmusiq|friendstamilmp3|tamilanda|youtube|y2mate|ytmp3)(?:\.[a-z]{2,6})*\b/gi;
const DOMAIN = /\b(?:www\.)?[a-z0-9-]+\.(?:com|net|org|in|io|dev|co|me|cc|fm|info|xyz|live|site|online|pk)\b/gi;
// Bracketed extras that are noise.
const NOISE = /[([{]\s*(?:official|lyrics?|lyrical|audio|video|full ?(?:song|video|audio)?|hd|hq|4k|1080p|720p|\d{2,3} ?kbps|mp3|high quality|visuali[sz]er|music video|video song|audio song|single|explicit|clean|new|latest|\d{4})[^)\]}]*[)\]}]/gi;
const BITRATE = /\b\d{2,3} ?kbps\b|\bmp3\b/gi;

const tidy = (s) => s
  .replace(/[_]+/g, ' ')
  .replace(/\s*[-|~:–—]+\s*$/g, '')        // dangling separators at the end
  .replace(/^\s*[-|~:–—]+\s*/g, '')        // ... or the start
  .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, '') // emptied brackets
  .replace(/\s+/g, ' ')
  .trim();

/** A cleaner song title. */
export function cleanTitle(title) {
  const before = String(title || '').replace(/\.(mp3|m4a|aac|flac|ogg|opus|wav|weba)$/i, '');
  let s = before
    .replace(SITES, '')
    .replace(DOMAIN, '')
    .replace(NOISE, '')
    .replace(BITRATE, '')
    .replace(/^\s*(?:track\s*)?\d{1,3}\s*[-._)]\s+/i, ''); // "01 - ", "07. ", "Track 3 - "
  // YouTube style "Naa Ready | Leo | Thalapathy Vijay": the song is the first part.
  if (/\s\|\s/.test(s)) s = s.split(/\s\|\s/)[0];
  s = tidy(s);
  return s || tidy(before) || 'Unknown song';
}

/** A cleaner artist name ("" when only junk was left). */
export function cleanArtist(artist) {
  const s = tidy(String(artist || '').replace(SITES, '').replace(DOMAIN, '').replace(BITRATE, ''));
  // A bare number is a track number from "01 - Song", not an artist.
  return /^(unknown|various|va|<unknown>|null|undefined|\d{1,3}|track \d+)$/i.test(s) ? '' : s;
}
