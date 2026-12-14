import React, { useEffect, useState } from 'react';
import { View, StyleSheet, PermissionsAndroid, Platform } from 'react-native';
import AudioEditor, { VISUALIZER_SUPPORTED } from '../../modules/audio-editor';
import { colors } from '../theme';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { tr } from '../i18n';

export { VISUALIZER_SUPPORTED };

/** Asks for the permission Android files the visualizer under (nothing is recorded). → granted? */
export async function allowVisualizer() {
  if (Platform.OS !== 'android') return false;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: tr('Music visualizer'),
    message: tr('Android calls this "microphone", but VibeRoom only reads the music it is playing to draw the bars. Nothing is recorded.'),
    buttonPositive: tr('OK'),
  });
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

// The moving bars along the bottom of the cover in the player (Settings → Music visualizer).
export default function Visualizer({ width }) {
  const { isPlaying, audioSession, currentTrack } = usePlayer();
  const { visualizer } = useSettings();
  const [bars, setBars] = useState(null);
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (!VISUALIZER_SUPPORTED || !visualizer) return;
    PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO).then(setAllowed).catch(() => {});
  }, [visualizer]);

  const on = VISUALIZER_SUPPORTED && visualizer && allowed && isPlaying;
  useEffect(() => {
    if (!on) return undefined;
    const sub = AudioEditor.addListener('onSpectrum', (e) => setBars(e.bars));
    try { AudioEditor.watchSpectrum(audioSession()); } catch (e) { /* older app build */ }
    return () => {
      sub.remove();
      setBars(null);
      try { AudioEditor.watchSpectrum(0); } catch (e) { /* older app build */ }
    };
  }, [on, audioSession, currentTrack?.qid]);

  if (!on || !bars) return null;
  const h = Math.round(width * 0.28);
  return (
    <View pointerEvents="none" style={[styles.wrap, { height: h }]}>
      {bars.map((b, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <View key={i} style={[styles.bar, { height: Math.max(2, b * h) }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: colors.accent, opacity: 0.85 },
});
