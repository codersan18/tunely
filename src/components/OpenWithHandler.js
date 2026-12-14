import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useIncomingShare } from 'expo-sharing';
import { useLocalMusic, IMPORT_FOLDER } from '../context/LocalMusicContext';
import { usePlayer } from '../context/PlayerContext';
import { toast } from '../utils/platform';
import { tr } from '../i18n';

// Songs other apps hand to VibeRoom (the Google Drive app, Files, WhatsApp…), two ways:
//  - "Open with VibeRoom": a VIEW intent with the file (app.json → android.intentFilters, audio/*)
//  - "Share → VibeRoom": a SEND intent (the expo-sharing plugin in app.json, audio/*)
// Each song is saved to Music/VibeRoom, like the Drive button does, then the first one plays.
// If it can't be saved or found, it plays straight from the other app.
// The web version (OpenWithHandler.web.js) does nothing.
const FIND_MS = 8000; // how long to wait for the saved song to show up in the list

const titleOf = (name) => (name || 'Song').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
const isAudio = (p) => !!p.contentUri && (p.contentType === 'audio' || /^audio\//.test(p.contentMimeType || p.mimeType || ''));

export default function OpenWithHandler({ navigation }) {
  const local = useLocalMusic();
  const { playTrack } = usePlayer();
  const { resolvedSharedPayloads, clearSharedPayloads } = useIncomingShare();
  const [pending, setPending] = useState(null); // { name, uri, at }: saved, waiting to show up in the list

  const playDirect = (uri, name) => {
    const track = { id: `open:${uri}`, title: titleOf(name), artist: 'Unknown artist', album: '', artwork: null, url: uri };
    playTrack(track, [track]);
    navigation.navigate('Player');
  };

  // Save the songs, then play the first. `items`: [{ uri, name }]. `keep`: false when the files go
  // away afterwards (shared files are temporary copies), so a song that couldn't be saved can't play.
  const receive = async (items, keep) => {
    let first = null;
    let saved = 0;
    for (const item of items) {
      try {
        const r = local.importUri ? await local.importUri(item.uri, item.name) : null;
        if (r?.added) saved += 1;
        if (!first) first = { uri: item.uri, name: r?.name || item.name, found: !!r };
      } catch (e) {
        console.warn('Could not save the song', e);
        if (!first && keep) first = { uri: item.uri, name: item.name, found: false };
      }
    }
    if (saved) toast(saved === 1 && first ? tr('Saved "{title}" to the VibeRoom folder', { title: titleOf(first.name) }) : tr('Saved {n} songs to the VibeRoom folder', { n: saved }));
    else if (!first) toast(tr('Couldn\'t add that song.'));
    if (!first) return;
    if (first.found && local.status === 'ready') setPending({ name: first.name, uri: first.uri, keep, at: Date.now() });
    else if (keep) playDirect(first.uri, first.name);
  };
  const receiveRef = useRef(receive);
  useEffect(() => { receiveRef.current = receive; });

  // "Open with VibeRoom": the file's address arrives as the app's link.
  useEffect(() => {
    const take = (url) => {
      if (typeof url === 'string' && /^(content|file):\/\//i.test(url)) receiveRef.current([{ uri: url, name: null }], true);
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => take(e.url));
    return () => sub.remove();
  }, []);

  // "Share → VibeRoom": expo-sharing keeps copies of the shared files until they're cleared.
  const handling = useRef(false);
  useEffect(() => {
    const songs = resolvedSharedPayloads.filter(isAudio);
    if (!songs.length || handling.current) return;
    handling.current = true;
    receiveRef.current(songs.map((p) => ({ uri: p.contentUri, name: p.originalName })), false)
      .finally(() => { clearSharedPayloads(); handling.current = false; });
  }, [resolvedSharedPayloads, clearSharedPayloads]);

  // Once the saved song is in the list, play it from there (so likes, stats and edits stick to it).
  useEffect(() => {
    if (!pending) return undefined;
    const key = pending.name.toLowerCase();
    const song = local.tracks.find((t) => t.folder === IMPORT_FOLDER && t.file?.toLowerCase() === key);
    const done = () => setPending(null);
    if (song) {
      const timer = setTimeout(() => { done(); playTrack(song, [song]); navigation.navigate('Player'); }, 0);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      done();
      if (pending.keep) {
        const track = { id: `open:${pending.uri}`, title: titleOf(pending.name), artist: 'Unknown artist', album: '', artwork: null, url: pending.uri };
        playTrack(track, [track]);
        navigation.navigate('Player');
      } else {
        toast(tr('Saved. Find it in Audio → From Drive.'));
      }
    }, Math.max(0, FIND_MS - (Date.now() - pending.at)));
    return () => clearTimeout(timer);
  }, [pending, local.tracks, playTrack, navigation]);

  return null;
}
