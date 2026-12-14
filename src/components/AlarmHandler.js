import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useLibrary } from '../context/LibraryContext';
import { useSettings } from '../context/SettingsContext';
import { scheduleAlarm, WAKE_FADE_MS, ALARM_SUPPORTED } from '../utils/wakeAlarm';
import { toast } from '../utils/platform';
import { tr } from '../i18n';

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Wake up to music: at the alarm time Android opens viberoom://alarm (WakeAlarm.kt). Plays the
// chosen songs, quiet at first and louder over 3 minutes, then sets tomorrow's alarm.
export default function AlarmHandler() {
  const { playTrack, startWakeFade } = usePlayer();
  const local = useLocalMusic();
  const { liked, playlists } = useLibrary();
  const { alarm } = useSettings();
  const [ringing, setRinging] = useState(false);

  // Keep the next alarm set (after it rang, after a restart, after settings change).
  useEffect(() => { if (ALARM_SUPPORTED && alarm) scheduleAlarm(alarm); }, [alarm]);

  useEffect(() => {
    const take = (url) => { if (typeof url === 'string' && /^viberoom:\/\/alarm/i.test(url)) setRinging(true); };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => take(e.url));
    return () => sub.remove();
  }, []);

  // Once the songs are loaded, play.
  useEffect(() => {
    if (!ringing || local.status !== 'ready') return;
    setRinging(false);
    const src = alarm?.source || 'liked';
    let list = src === 'liked' ? liked : src === 'shuffle' ? shuffle(local.tracks)
      : (playlists.find((p) => p.id === src)?.tracks || []);
    if (!list.length) list = shuffle(local.tracks);
    if (!list.length) return;
    startWakeFade(WAKE_FADE_MS);
    playTrack(list[0], list);
    toast(tr('Good morning! ☀️'));
    if (alarm) scheduleAlarm(alarm);
  }, [ringing, local.status, local.tracks, liked, playlists, alarm, playTrack, startWakeFade]);

  return null;
}
