import { useEffect, useState } from 'react';
import AudioEditor, { STILLNESS_SUPPORTED } from '../../modules/audio-editor';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { toast } from '../utils/platform';
import { tr } from '../i18n';

export const STILL_MINUTES = 15;
const isNight = (d = new Date()) => d.getHours() >= 22 || d.getHours() < 6;

// Sleep detection (Settings): from 10 PM to 6 AM, if the phone lies still for 15 minutes while music
// plays, the music fades out and stops, like the sleep timer (Stillness.kt watches the motion sensor).
export default function SleepDetector() {
  const { isPlaying, setSleepTimer, sleepAt } = usePlayer();
  const { sleepDetect, sleepFade } = useSettings();
  const [night, setNight] = useState(isNight());
  useEffect(() => {
    const t = setInterval(() => setNight(isNight()), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const on = STILLNESS_SUPPORTED && sleepDetect && night && isPlaying && !sleepAt;
  useEffect(() => {
    if (!on) return undefined;
    const sub = AudioEditor.addListener('onStill', () => {
      toast(tr('Looks like you fell asleep. Fading out…'));
      setSleepTimer(Math.max(0.5, (sleepFade || 30) / 60));
    });
    try { AudioEditor.watchStillness(STILL_MINUTES); } catch (e) { /* older app build */ }
    return () => {
      sub.remove();
      try { AudioEditor.watchStillness(0); } catch (e) { /* older app build */ }
    };
  }, [on, setSleepTimer, sleepFade]);
  return null;
}
