// Real covers for songs on the phone that have none in the file: looked up by title and artist in
// Apple's public iTunes Search (no account or key; just those words are sent, nothing else).
// A cover is only used when the result is clearly the same song, so wrong pictures don't appear.

const STORES = ['IN', 'US']; // India first: Tamil, Hindi, Telugu… songs are there
const norm = (s) => String(s || '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, ' ') // (From "…"), (Remix) don't decide the match
  .replace(/[^a-z0-9஀-௿ऀ-ॿ]+/g, ' ')
  .trim();
const words = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 1));

// Same song? The titles match (one contains the other), and when the artist is known, at least
// one word of it is in the result's artist (or album: film songs list the composer differently).
export function sameSong(title, artist, r) {
  const a = norm(title);
  const b = norm(r.trackName);
  if (!a || !b || !(a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b)))) return false;
  const mine = words(artist);
  if (!mine.size) return a === b;
  const theirs = words(`${r.artistName} ${r.collectionName}`);
  return [...mine].some((w) => theirs.has(w));
}

async function search(term, country) {
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=10&country=${country}&term=${encodeURIComponent(term)}`;
  const res = await fetch(url);
  if (res.status === 403 || res.status === 429) { const e = new Error('slow down'); e.busy = true; throw e; }
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return (await res.json()).results || [];
}

/**
 * The cover for this song (a 600×600 image link), or null if none was found.
 * Throws when it couldn't search (offline; err.busy when asked to slow down).
 */
export async function findCover(title, artist) {
  const term = [title, artist].filter(Boolean).join(' ').slice(0, 100);
  if (!title) return null;
  for (const country of STORES) {
    const hit = (await search(term, country)).find((r) => r.artworkUrl100 && sameSong(title, artist, r));
    if (hit) return hit.artworkUrl100.replace(/100x100bb/, '600x600bb');
  }
  return null;
}
