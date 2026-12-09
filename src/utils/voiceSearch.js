// What to play for a spoken request ("play Believer", "play Arijit Singh", "play my liked songs",
// "play Workout playlist", or just "play VibeRoom"). Looks in the phone's songs, likes and playlists.
// → [track] to play in order (empty if nothing matched).

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\u0900-\u0fff ]+/g, ' ').replace(/\s+/g, ' ').trim();
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function findForVoice(query, { songs = [], liked = [], playlists = [] }) {
  const q = norm(query).replace(/^(play|put on|shuffle|listen to)\s+/, '').replace(/\s+(on|in|from)\s+vibe ?room$/, '').replace(/^(some|my|the)\s+/, '').trim();
  if (!q || /^vibe ?room$|^music$|^songs?$|^anything$/.test(q)) return shuffle(songs);
  if (/^(liked|favou?rite|loved)( songs| music)?$|^likes$/.test(q)) return liked.length ? liked : [];

  const list = q.replace(/\s*playlist$/, '');
  const playlist = playlists.find((p) => norm(p.title) === list) || playlists.find((p) => norm(p.title).includes(list) && list.length >= 3);
  if (playlist?.tracks?.length) return playlist.tracks;

  const [title, by] = q.split(/\s+by\s+/);
  const titled = songs.filter((t) => norm(t.title) === title && (!by || norm(t.artist).includes(by)));
  const loose = titled.length ? titled : songs.filter((t) => norm(t.title).includes(title) && title.length >= 3 && (!by || norm(t.artist).includes(by)));
  if (loose.length) {
    const first = loose[0];
    const more = shuffle(songs.filter((t) => t.artist === first.artist && t.id !== first.id));
    return [first, ...more];
  }
  const artist = songs.filter((t) => norm(t.artist) === q);
  const artistLoose = artist.length ? artist : songs.filter((t) => q.length >= 3 && norm(t.artist).includes(q));
  if (artistLoose.length) return shuffle(artistLoose);
  const album = songs.filter((t) => t.album && norm(t.album) === q);
  return album;
}
