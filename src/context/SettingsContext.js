import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The listener's settings, saved on the phone.
//   transitions: seconds of fade between songs (0 = off)
//   dataSaver:   on mobile data, load only a little ahead (see PlayerContext)
//   speed:       playback speed
//   eqOn, eqBands: equalizer for songs as they play (dB per band, see utils/eqPresets.js)

const KEY = 'tunely:settings:v1';
export const TRANSITION_OPTIONS = [0, 3, 6, 10];
export const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
//   sleepFade:   seconds the sleep timer takes to fade the music out (0 = stop straight away)
export const SLEEP_FADE_OPTIONS = [0, 30, 120, 300];
//   crossfade:   seconds the end of a song overlaps the start of the next (0 = off)
//   resumeLong:  long audio files (recordings, audiobooks) carry on where they were stopped
export const CROSSFADE_OPTIONS = [0, 2, 4, 6, 8, 12];
const DEFAULTS = { transitions: 0, dataSaver: false, speed: 1, eqOn: false, eqBands: [0, 0, 0, 0, 0], sleepFade: 30, crossfade: 0, resumeLong: true, levelOn: false, levelSongs: true, skipSilence: true, lock: 'off', resumeOnConnect: true, effect: 'none',
  visualizer: false, sleepDetect: false, lockLyrics: false, findCovers: true, alarm: { on: false, h: 7, m: 0, source: 'liked' } };
//   visualizer:  moving bars over the cover in the player (needs the microphone permission)
//   findCovers:  look up covers online for songs without one (components/CoverFinder.js)
//   lockLyrics:  the line being sung shows on the lock screen, the notification and in the car
//   sleepDetect: at night, fade out and pause when the phone hasn't moved for 15 minutes
//   alarm:       wake up to music: { on, h, m, source: 'liked' | 'shuffle' | playlist id }
//   effect:      sound effect for songs as they play (utils/soundEffects.js): 'none', 'slowed', ...
//   levelSongs:  loud songs are turned down to match the rest (each song measured once, utils/loudness.js)
//   skipSilence: skip silent starts and endings; the crossfade starts where the music really ends
//   resumeOnConnect: carry on playing when headphones, a Bluetooth speaker or the car connect
//   lock:        'off' | 'app' (fingerprint/PIN to open the app) | 'hidden' (only to see hidden songs)

const SettingsContext = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => { if (raw) setSettings({ ...DEFAULTS, ...JSON.parse(raw) }); })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const set = useCallback((patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(() => ({ ...settings, ready, set }), [settings, ready, set]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>');
  return ctx;
}
