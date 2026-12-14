import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from './Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { stoppedPartWay } from '../utils/longAudio';
import { tr } from '../i18n';

const clock = (s) => {
  const m = Math.floor(s / 60);
  return m >= 60 ? tr('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }) : tr('{m} min', { m });
};

// Home: audiobooks, podcasts and long recordings stopped part-way. Tap one to carry on.
export default function ContinueListening() {
  const { playTrack, currentTrack } = usePlayer();
  const { tracks } = useLocalMusic();
  const [stopped, setStopped] = useState([]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    stoppedPartWay().then((r) => { if (alive) setStopped(r); }).catch(() => {});
    return () => { alive = false; };
  }, [currentTrack?.id]));

  const byId = new Map(tracks.map((t) => [t.id, t]));
  const items = stopped.map((s) => ({ track: byId.get(s.id), position: s.position })).filter((x) => x.track).slice(0, 10);
  if (!items.length) return null;

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="book-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{tr('Continue listening')}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
        {items.map(({ track, position }) => (
          <Pressable key={track.id} onPress={() => playTrack(track, [track])} style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
            accessibilityRole="button" accessibilityLabel={tr('Continue {title}', { title: track.title })}>
            <Cover uri={track.artwork} seed={track.title} icon="book" style={styles.art} />
            <View style={styles.barTrack}>
              <View style={[styles.bar, { width: `${Math.min(100, (position / (track.duration || position || 1)) * 100)}%` }]} />
            </View>
            <Text numberOfLines={1} style={styles.name}>{track.title}</Text>
            <Text style={styles.left}>{track.duration ? tr('{x} left', { x: clock(Math.max(0, track.duration - position)) }) : clock(position)}</Text>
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
  card: { width: 120 },
  art: { width: 120, height: 120, borderRadius: 6, backgroundColor: colors.surfaceHigh },
  barTrack: { height: 3, backgroundColor: colors.surfaceHigh, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  bar: { height: 3, backgroundColor: colors.accent },
  name: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  left: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
});
