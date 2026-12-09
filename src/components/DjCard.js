import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useLibrary } from '../context/LibraryContext';
import { buildDjMix } from '../utils/djMix';
import { press } from '../utils/haptics';
import { toast } from '../utils/platform';

// Home: "Your DJ", one tap for a long mix of your favourites and songs like them (utils/djMix.js).
export default function DjCard() {
  const { playTrack } = usePlayer();
  const { tracks, status } = useLocalMusic();
  const { liked } = useLibrary();
  const [busy, setBusy] = useState(false);
  if (status !== 'ready' || tracks.length < 5) return null;

  const start = async () => {
    press();
    setBusy(true);
    try {
      const mix = await buildDjMix(tracks.filter((t) => t.category === 'songs' || !t.category), liked);
      if (mix.length) { playTrack(mix[0], mix); toast(`Your DJ: ${mix.length} songs, mixed for you`); }
    } finally { setBusy(false); }
  };

  return (
    <Pressable onPress={start} disabled={busy} style={({ pressed }) => [{ marginTop: 12 }, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityLabel="Your DJ. Plays a long mix of your favourites and songs like them">
      <LinearGradient colors={[colors.accentDark, '#3A1F5C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.icon}>
          {busy ? <ActivityIndicator color={colors.onAccent} /> : <Ionicons name="radio" size={26} color={colors.onAccent} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Your DJ</Text>
          <Text style={styles.sub}>Your favourites and songs like them, mixed for you</Text>
        </View>
        <Ionicons name="play-circle" size={36} color="#fff" />
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 14, padding: 14 },
  icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 17, fontWeight: '900' },
  sub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
});
