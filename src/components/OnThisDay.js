import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from './Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { onThisDay, onStatsChange } from '../utils/stats';
import { tr } from '../i18n';

// Home: "On this day last year" (or last month, or this month last year): the songs you were
// playing then. Only songs still on the phone are shown, and tapping one plays them all.
export default function OnThisDay() {
  const [memory, setMemory] = useState(null);
  const { playTrack } = usePlayer();
  const { tracks } = useLocalMusic();

  useEffect(() => {
    let alive = true;
    const load = () => onThisDay().then((m) => { if (alive) setMemory(m); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, []);

  const byId = new Map(tracks.map((t) => [t.id, t]));
  const songs = (memory?.songs || []).map((s) => byId.get(s.id)).filter(Boolean);
  if (!songs.length) return null;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="time-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{memory.label}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
        {songs.map((t) => (
          <Pressable key={t.id} onPress={() => playTrack(t, songs)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
            accessibilityRole="button" accessibilityLabel={tr('Play {title}', { title: t.title })}>
            <Cover uri={t.artwork} seed={t.title} style={styles.art} />
            <Text numberOfLines={1} style={styles.song}>{t.title}</Text>
            <Text numberOfLines={1} style={styles.artist}>{t.artist}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  card: { width: 110 },
  art: { width: 110, height: 110, borderRadius: 6, backgroundColor: colors.surfaceHigh },
  song: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  artist: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
});
