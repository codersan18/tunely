import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from '../components/Cover';
import { getStats, onStatsChange, wrappedYears, isWrappedSeason, getStreak, getBadges } from '../utils/stats';
import { usePlayer } from '../context/PlayerContext';
import { useCatalog } from '../context/CatalogContext';
import { useLocalMusic } from '../context/LocalMusicContext';

// "Your VibeRoom": this listener's top songs, artists and listening time (kept on the phone only).

const PERIODS = [
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
];

const formatListening = (s) => {
  const m = Math.round(s / 60);
  if (m < 60) return { big: `${m}`, unit: m === 1 ? 'minute' : 'minutes' };
  const h = Math.floor(m / 60);
  return { big: `${h}h ${m % 60}m`, unit: 'listening' };
};

export default function StatsScreen({ navigation }) {
  const [period, setPeriod] = useState('month');
  const [stats, setStats] = useState(null);
  const { playTrack } = usePlayer();
  const { songs } = useCatalog();
  const local = useLocalMusic();

  useEffect(() => {
    let alive = true;
    const load = () => getStats(period).then((s) => { if (alive) setStats(s); });
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [period]);

  // Days in a row, and badges (all time, so they don't change with the period chips).
  const [streak, setStreak] = useState(null);
  const [badges, setBadges] = useState([]);
  const [allBadges, setAllBadges] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => Promise.all([getStreak(), getBadges()])
      .then(([st, b]) => { if (alive) { setStreak(st); setBadges(b); } }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, []);
  const earned = badges.filter((b) => b.earned).length;
  const shownBadges = allBadges ? badges : badges.slice(0, 6);

  // Wrapped: this year's in December, last year's (if there is one) the rest of the year.
  const [wrapYear, setWrapYear] = useState(null);
  useEffect(() => {
    const now = new Date().getFullYear();
    wrappedYears().then((ys) => {
      const y = ys.find((x) => (isWrappedSeason() ? x <= now : x < now));
      setWrapYear(y || null);
    }).catch(() => {});
  }, []);

  // Play a top song: use the library's or the phone's current version of it (the saved details
  // may be old), and skip songs that no longer exist.
  const available = new Map([...songs, ...local.tracks].map((t) => [t.id, t]));
  const topList = (stats?.topSongs || []).map((r) => available.get(r.track.id)).filter(Boolean);

  const listening = formatListening(stats?.seconds || 0);
  const year = new Date().getFullYear();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.h1}>Your VibeRoom</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.chips}>
          {PERIODS.map((p) => (
            <Pressable key={p.key} onPress={() => setPeriod(p.key)} style={[styles.chip, period === p.key && styles.chipOn]}>
              <Text style={[styles.chipText, period === p.key && { color: colors.onAccent }]}>{p.key === 'year' ? `${year}` : p.label}</Text>
            </Pressable>
          ))}
        </View>

        {!!wrapYear && (
          <Pressable onPress={() => navigation.navigate('Wrapped', { year: wrapYear })} style={({ pressed }) => [styles.wrapped, pressed && { opacity: 0.7 }]}
            accessibilityRole="button">
            <Ionicons name="sparkles" size={20} color={colors.accent} />
            <Text style={styles.wrappedText}>Your {wrapYear} Wrapped</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
          </Pressable>
        )}

        <LinearGradient colors={['#2B4A40', '#4B2BD6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <Text style={styles.heroBig}>{listening.big}</Text>
          <Text style={styles.heroUnit}>{listening.unit}</Text>
          <View style={styles.heroRow}>
            <View>
              <Text style={styles.heroNum}>{stats?.plays || 0}</Text>
              <Text style={styles.heroLabel}>plays</Text>
            </View>
            <View>
              <Text style={styles.heroNum}>{stats?.songCount || 0}</Text>
              <Text style={styles.heroLabel}>different songs</Text>
            </View>
          </View>
        </LinearGradient>

        {!!streak && (
          <View style={styles.streak}>
            <Ionicons name="flame" size={28} color={streak.current ? '#FF8A3D' : colors.textDim} />
            <View style={{ flex: 1 }}>
              <Text style={styles.streakBig}>
                {streak.current} {streak.current === 1 ? 'day' : 'days'} in a row
              </Text>
              <Text style={styles.sub}>
                {streak.current && !streak.today ? 'Play a song today to keep it going · ' : ''}Best: {streak.best} {streak.best === 1 ? 'day' : 'days'}
              </Text>
            </View>
          </View>
        )}

        {!!badges.length && (
          <>
            <View style={styles.badgeHead}>
              <Text style={[styles.h2, { marginTop: 0, marginBottom: 0 }]}>Badges</Text>
              <Text style={styles.sub}>{earned} of {badges.length}</Text>
            </View>
            <View style={styles.badges}>
              {shownBadges.map((b) => (
                <View key={b.key} style={[styles.badge, !b.earned && { opacity: 0.45 }]}
                  accessibilityLabel={`${b.title}: ${b.earned ? 'earned' : b.need}`}>
                  <View style={[styles.badgeIcon, b.earned && { backgroundColor: colors.accent }]}>
                    <Ionicons name={b.earned ? b.icon : 'lock-closed'} size={22} color={b.earned ? colors.onAccent : colors.textMuted} />
                  </View>
                  <Text numberOfLines={1} style={styles.badgeTitle}>{b.title}</Text>
                  <Text numberOfLines={2} style={styles.badgeNeed}>{b.earned ? 'Earned' : b.need}</Text>
                </View>
              ))}
            </View>
            {badges.length > 6 && (
              <Pressable onPress={() => setAllBadges((v) => !v)} hitSlop={8} style={{ alignSelf: 'center', marginTop: 4 }}>
                <Text style={styles.more}>{allBadges ? 'Show fewer' : 'Show all badges'}</Text>
              </Pressable>
            )}
          </>
        )}

        {stats && !stats.plays ? (
          <Text style={styles.empty}>Play some songs and your top songs and artists will show up here.</Text>
        ) : (
          <>
            <Text style={styles.h2}>Top songs</Text>
            {(stats?.topSongs || []).map((r, i) => {
              const playable = available.get(r.track.id);
              return (
                <Pressable
                  key={r.track.id}
                  disabled={!playable}
                  onPress={() => playTrack(playable, topList)}
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }, !playable && { opacity: 0.5 }]}
                >
                  <Text style={styles.rank}>{i + 1}</Text>
                  <Cover uri={playable?.artwork ?? r.track.artwork} seed={r.track.title} style={styles.art} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.title}>{r.track.title}</Text>
                    <Text numberOfLines={1} style={styles.sub}>{r.track.artist}</Text>
                  </View>
                  <Text style={styles.plays}>{r.plays} {r.plays === 1 ? 'play' : 'plays'}</Text>
                </Pressable>
              );
            })}

            <Text style={styles.h2}>Top artists</Text>
            {(stats?.topArtists || []).map((a, i) => (
              <View key={a.name} style={styles.row}>
                <Text style={styles.rank}>{i + 1}</Text>
                <Cover seed={a.name} icon="person" round size={48} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.title}>{a.name}</Text>
                  <Text style={styles.sub}>{Math.round(a.seconds / 60)} min</Text>
                </View>
                <Text style={styles.plays}>{a.plays} {a.plays === 1 ? 'play' : 'plays'}</Text>
              </View>
            ))}
          </>
        )}
        <Text style={styles.note}>Kept on your phone only. A song counts as played after 30 seconds.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  streak: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surfaceHigh, borderRadius: 12, padding: 14, marginTop: 14 },
  streakBig: { color: colors.text, fontSize: 17, fontWeight: '800' },
  badgeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 22, marginBottom: 10 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { width: '31%', alignItems: 'center', backgroundColor: colors.surfaceHigh, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 6 },
  badgeIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  badgeTitle: { color: colors.text, fontSize: 13, fontWeight: '800', marginTop: 8 },
  badgeNeed: { color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 2 },
  more: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingBottom: 40 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  wrapped: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12 },
  wrappedText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  hero: { borderRadius: 16, padding: 20 },
  heroBig: { color: '#fff', fontSize: 44, fontWeight: '900' },
  heroUnit: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: '600' },
  heroRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 12, marginTop: 20 },
  heroNum: { color: '#fff', fontSize: 22, fontWeight: '800' },
  heroLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  h2: { color: colors.text, fontSize: 19, fontWeight: '800', marginTop: 28, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  rank: { color: colors.textMuted, width: 20, textAlign: 'center', fontWeight: '700' },
  art: { width: 48, height: 48, borderRadius: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 3 },
  plays: { color: colors.textMuted, fontSize: 12 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 28, paddingHorizontal: 24 },
  note: { color: colors.textDim, fontSize: 12, textAlign: 'center', marginTop: 28 },
});
