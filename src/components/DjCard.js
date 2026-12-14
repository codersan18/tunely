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
import { tr } from '../i18n';

// Home: "Your DJ", one tap for a long mix of your favourites and songs like them (utils/djMix.js).
// `compact`: a half-width tile beside the Wrapped tile.
export default function DjCard({ compact = false }) {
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
      if (mix.length) { playTrack(mix[0], mix); toast(tr('Your DJ: {n} songs, mixed for you', { n: mix.length })); }
    } finally { setBusy(false); }
  };

  const label = tr('Your DJ. Plays a long mix of your favourites and songs like them');
  if (compact) {
    return (
      <Pressable onPress={start} disabled={busy} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
        accessibilityRole="button" accessibilityLabel={label}>
        <LinearGradient colors={[colors.accentDark, '#3A1F5C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tile}>
          {busy ? <ActivityIndicator color="#fff" style={{ alignSelf: 'flex-start' }} /> : <Ionicons name="radio" size={22} color="#fff" />}
          <Text style={styles.title} numberOfLines={1}>{tr("Your DJ")}</Text>
          <Text style={styles.sub} numberOfLines={2}>{tr("A mix of what you love")}</Text>
        </LinearGradient>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={start} disabled={busy} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityLabel={label}>
      <LinearGradient colors={[colors.accentDark, '#3A1F5C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={styles.icon}>
          {busy ? <ActivityIndicator color={colors.onAccent} /> : <Ionicons name="radio" size={26} color={colors.onAccent} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr("Your DJ")}</Text>
          <Text style={styles.sub}>{tr("Your favourites and songs like them, mixed for you")}</Text>
        </View>
        <Ionicons name="play-circle" size={36} color="#fff" />
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  tile: { flex: 1, borderRadius: 14, padding: 14, gap: 4, minHeight: 104 },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 17, fontWeight: '900' },
  sub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
});
