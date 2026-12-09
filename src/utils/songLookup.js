// "Look it up online" (Edit song details): finds a song's proper title, artist, album and cover
// in Apple's public iTunes Search (no account or key). Only runs when the person taps the button,
// and sends just the words in the title and artist boxes.

const clean = (s) => String(s || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ')
  .replace(/\((official|lyrics?|audio|video|hd|hq)[^)]*\)|\[(official|lyrics?|audio|video|hd|hq)[^\]]*\]/gi, '')
  .replace(/\s+/g, ' ').trim();

/** Up to 6 matches: [{ title, artist, album, artwork }]. Throws if it couldn't search. */
export async function lookUpSong(title, artist) {
  const term = [clean(title), /^unknown/i.test(artist || '') ? '' : clean(artist)].filter(Boolean).join(' ');
  if (!term) return [];
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=6&term=${encodeURIComponent(term)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const { results = [] } = await res.json();
  return results.map((r) => ({
    title: r.trackName || '',
    artist: r.artistName || '',
    album: r.collectionName || '',
    artwork: r.artworkUrl100 ? r.artworkUrl100.replace(/100x100bb/, '600x600bb') : null,
  })).filter((r) => r.title);
}
