// "Go to artist" / "Go to album": the page that lists a song's artist's or album's songs
// (screens/PlaylistScreen.js). Works from a tab (pushes the page there) and from the player
// (closes it and opens the page in the Library tab).

const firstArtist = (t) => String(t?.artist || '').split(/\s*,\s*/)[0] || '';
const known = (v) => !!v && !/^unknown/i.test(v);

/** The page id for a song's artist or album, or null if the song doesn't say. kind: 'artist' | 'album' */
export function songPageId(track, kind) {
  const name = kind === 'artist' ? firstArtist(track) : String(track?.album || '');
  if (!known(name)) return null;
  return track.local ? `device:${kind}:${name}` : `${kind}:${name}`;
}

export function openSongPage(navigation, track, kind) {
  const playlistId = songPageId(track, kind);
  if (!playlistId) return false;
  if (navigation.getState?.()?.routeNames?.includes('Playlist')) navigation.push('Playlist', { playlistId });
  else navigation.navigate('Tabs', { screen: 'Library', params: { screen: 'Playlist', params: { playlistId }, initial: false } });
  return true;
}
