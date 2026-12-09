import { useEffect, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useLibrary } from '../context/LibraryContext';
import { onCarSearch } from '../utils/playerExtras';
import { findForVoice } from '../utils/voiceSearch';

// "Hey Google, play … on VibeRoom" (in the car or on the phone): finds the songs and plays them.
export default function CarVoice() {
  const { playTrack } = usePlayer();
  const { tracks } = useLocalMusic();
  const { liked, playlists } = useLibrary();
  const latest = useRef(null);
  useEffect(() => {
    latest.current = (query) => {
      const list = findForVoice(query, { songs: tracks, liked, playlists });
      if (list.length) playTrack(list[0], list);
    };
  }, [tracks, liked, playlists, playTrack]);
  useEffect(() => onCarSearch((q) => latest.current?.(q)), []);
  return null;
}
