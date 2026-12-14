import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Animated, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from './Cover';
import PressScale from './PressScale';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useLibrary } from '../context/LibraryContext';
import { dailyMixes } from '../utils/dailyMixes';
import { SMART_LISTS } from '../utils/smartLists';
import { playInfo, monthPlays, onStatsChange } from '../utils/stats';
import { press } from '../utils/haptics';
import { tr } from '../i18n';

// Home → "Made for you": today's mixes (utils/dailyMixes.js), then the self-filling lists that
// have songs in them right now (On repeat, Forgotten favourites, Added this week). The cards slide in
// one after another.
const ND = Platform.OS !== 'web';
const LISTS = ['repeat', 'forgotten', 'week'];
const CARD = 148;

export default function MadeForYou({ navigation }) {
  const { status, groups } = useLocalMusic();
  const { liked, recent } = useLibrary();
  const songs = groups.byCategory.songs;
  const [cards, setCards] = useState(null);

  useEffect(() => {
    if (status !== 'ready' || songs.length < 12) return undefined;
    let alive = true;
    const load = async () => {
      const [mixes, info, month] = await Promise.all([dailyMixes(songs, liked), playInfo(), monthPlays()]).catch(() => [[], new Map(), new Map()]);
      const lists = LISTS.map((k) => SMART_LISTS.find((l) => l.key === k))
        .map((l) => ({ l, tracks: l.pick(songs, { info, month, recent }) }))
        .filter(({ tracks }) => tracks.length >= 3);
      if (alive) {
        setCards([
          ...mixes.map((m) => ({ id: `device:mix:${m.key}`, title: m.title, sub: m.description, colors: m.colors, art: m.artwork, icon: 'shuffle' })),
          ...lists.map(({ l, tracks }) => ({ id: `device:smart:${l.key}`, title: l.title, sub: tr(tracks.length === 1 ? '{n} song' : '{n} songs', { n: tracks.length }),
            colors: [l.color, colors.accentLight], art: tracks.filter((t) => t.artwork).slice(0, 4).map((t) => t.artwork), icon: l.icon })),
        ]);
      }
    };
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [status, songs, liked, recent]);

  if (!cards?.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.h2}>{tr('Made for you')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {cards.map((c, i) => (
          <SlideIn key={c.id} index={i}>
            <PressScale onPress={() => { press(); navigation.navigate('Playlist', { playlistId: c.id }); }}
              accessibilityRole="button" accessibilityLabel={`${c.title}. ${c.sub}`} style={styles.card}>
              <View style={styles.art}>
                {c.art.length >= 4 ? (
                  <View style={styles.grid}>
                    {c.art.slice(0, 4).map((a, j) => <Cover key={`${c.id}-${j}`} uri={a} seed={`${c.title}${j}`} size={CARD / 2} style={{ borderRadius: 0 }} />)}
                  </View>
                ) : c.art[0] ? <Cover uri={c.art[0]} seed={c.title} size={CARD} style={{ borderRadius: 0 }} /> : null}
                <LinearGradient colors={[`${c.colors[0]}${c.art.length ? '99' : 'FF'}`, `${c.colors[1]}${c.art.length ? 'CC' : 'FF'}`]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Ionicons name={c.icon} size={22} color="#fff" style={styles.icon} />
                <Text style={styles.cardTitle} numberOfLines={2}>{c.title}</Text>
              </View>
              <Text style={styles.sub} numberOfLines={2}>{c.sub}</Text>
            </PressScale>
          </SlideIn>
        ))}
      </ScrollView>
    </View>
  );
}

// Fades in while sliding from the right, a moment after the card before it.
function SlideIn({ index, children }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: 420, delay: Math.min(index, 6) * 70, useNativeDriver: ND });
    a.start();
    return () => a.stop();
  }, [v, index]);
  return <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  wrap: { marginTop: 18 },
  h2: { color: colors.text, fontSize: 20, fontWeight: '800', paddingHorizontal: 16, marginBottom: 10 },
  row: { paddingHorizontal: 16, gap: 12 },
  card: { width: CARD },
  art: { width: CARD, height: CARD, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.surfaceHigh, justifyContent: 'flex-end', padding: 10 },
  grid: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', flexWrap: 'wrap' },
  icon: { position: 'absolute', top: 10, left: 10 },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 6, lineHeight: 16 },
});
