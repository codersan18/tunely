import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { loadLyrics, lineAt } from '../utils/lyrics';

// Settings → Lyrics on the lock screen: while a song with timed lyrics plays, the line being sung
// shows on the lock screen, in the notification and on the car screen (in place of the artist).
export default function LockScreenLyrics() {
  const { currentTrack, position, isPlaying, setLockLine } = usePlayer();
  const { lockLyrics } = useSettings();
  const [lines, setLines] = useState(null);
  const shown = useRef(-2);

  useEffect(() => {
    let alive = true;
    shown.current = -2;
    if (!lockLyrics || !currentTrack) return undefined;
    loadLyrics(currentTrack).then((l) => { if (alive) setLines(l?.synced ? l.lines : null); }).catch(() => {});
    return () => { alive = false; setLines(null); };
  }, [lockLyrics, currentTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!lockLyrics || !lines || !isPlaying) return;
    const i = lineAt(lines, (position || 0) + 0.3);
    if (i === shown.current) return;
    shown.current = i;
    const text = i >= 0 ? (lines[i].text || '♪').trim() || '♪' : null;
    setLockLine(text ? `♪ ${text}` : null);
  }, [lockLyrics, lines, position, isPlaying, setLockLine]);

  // Turned off: put the artist back.
  useEffect(() => { if (!lockLyrics) setLockLine(null); }, [lockLyrics]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
