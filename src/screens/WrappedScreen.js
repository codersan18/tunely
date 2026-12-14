import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, Share, useWindowDimensions, Platform } from 'react-native';
import { shareViewAsImage } from '../utils/shareImage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Cover from '../components/Cover';
import { WEB_FRAME_WIDTH } from '../components/WebFrame';
import { getWrapped, wrappedYears } from '../utils/stats';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { tr } from '../i18n';

// VibeRoom Wrapped: the year in music, as swipeable cards (minutes, top artists, top songs,
// the busiest month). Shown from Home all of December; afterwards from Your VibeRoom.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CARDS = [
  ['#4B2BD6', '#B23A8F'],
  ['#0F5C4A', '#2BD69B'],
  ['#7A1F3D', '#FF7A59'],
  ['#1A3A8B', '#6BC6FF'],
  ['#5C3A10', '#FFC857'],
  ['#1F4D5C', '#5BD6D6'],
  ['#2B1F5C', '#D65BFF'],
];
const num = (n) => n.toLocaleString('en-US');

export default function WrappedScreen({ route, navigation }) {
  const { width: windowWidth } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const frameWidth = Platform.OS === 'web' ? Math.min(windowWidth, WEB_FRAME_WIDTH) : windowWidth;
  const width = Math.max(1, frameWidth - left - right);
  const pageLeft = left + (windowWidth - frameWidth) / 2;
  const [year, setYear] = useState(route.params?.year || new Date().getFullYear());
  const [years, setYears] = useState([]);
  const [result, setResult] = useState(null); // { year, w }
  const [page, setPage] = useState(0);
  const scroller = useRef(null);
  const { playTrack } = usePlayer();
  const local = useLocalMusic();

  useEffect(() => { wrappedYears().then(setYears).catch(() => {}); }, []);
  useEffect(() => {
    let alive = true;
    getWrapped(year)
      .then((r) => { if (alive) setResult({ year, w: r }); })
      .catch(() => { if (alive) setResult({ year, w: { plays: 0, seconds: 0 } }); });
    return () => { alive = false; };
  }, [year]);
  const w = result?.year === year ? result.w : null; // null while another year loads
  const pickYear = (y) => { setYear(y); setPage(0); scroller.current?.scrollTo({ x: 0, animated: false }); };

  // Play the top songs that are still on the phone (the saved details may be old).
  const available = useMemo(() => new Map(local.tracks.map((t) => [t.id, t])), [local.tracks]);
  const topPlayable = (w?.topSongs || []).map((r) => available.get(r.track.id)).filter(Boolean);
  const playTop = () => { if (topPlayable.length) { playTrack(topPlayable[0], topPlayable); navigation.navigate('Player'); } };

  // Share: a picture of the summary card (phone), or the same as text (browser, or if the picture fails).
  const shareCard = useRef(null);
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (sharing) return;
    setSharing(true);
    let shared = false;
    try { shared = await shareViewAsImage(shareCard, tr('My {year} on VibeRoom', { year })); } catch (e) { /* fall back to text */ }
    setSharing(false);
    if (!shared) shareText();
  };
  const shareText = () => {
    const lines = [`${tr('My {year} on VibeRoom', { year })} 🎧`, tr('{minutes} minutes listened · {songs} songs', { minutes: num(w.minutes), songs: num(w.songCount) })];
    if (w.topArtists[0]) lines.push(tr('Top artist: {x}', { x: w.topArtists[0].name }));
    if (w.topSongs[0]) lines.push(tr('Top song: {x} – {x2}', { x: w.topSongs[0].track.title, x2: w.topSongs[0].track.artist }));
    Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  const empty = w && !w.plays && !w.seconds;
  const cards = !w || empty ? [] : [
    // 1: hello
    <View key="intro" style={styles.cardBody}>
      <Ionicons name="sparkles" size={48} color="#fff" />
      <Text style={styles.kicker}>{tr('VibeRoom Wrapped')}</Text>
      <Text style={styles.huge}>{year}</Text>
      <Text style={styles.lead}>{tr('Your year in music. Swipe to see it.')}</Text>
    </View>,
    // 2: minutes
    <View key="minutes" style={styles.cardBody}>
      <Text style={styles.kicker}>{tr('You listened for')}</Text>
      <Text style={styles.huge} adjustsFontSizeToFit numberOfLines={1}>{num(w.minutes)}</Text>
      <Text style={styles.big}>{tr('minutes')}</Text>
      <Text style={styles.lead}>
        {tr("That's {time} of music, {plays} plays of {songs} different songs by {artists} artists.", {
          time: w.minutes >= 1440 ? tr('{x} days', { x: (w.minutes / 1440).toFixed(1) }) : tr('{x} hours', { x: (w.minutes / 60).toFixed(1) }),
          plays: num(w.plays), songs: num(w.songCount), artists: num(w.artistCount),
        })}
      </Text>
    </View>,
    // 3: top artists
    <View key="artists" style={styles.cardBody}>
      <Text style={styles.kicker}>{tr('Your top artist')}</Text>
      {w.topArtists[0] ? (
        <>
          <Cover uri={w.topArtists[0].artwork} seed={w.topArtists[0].name} icon="person" round size={120} />
          <Text style={styles.big} numberOfLines={2}>{w.topArtists[0].name}</Text>
          <Text style={styles.lead}>{tr('{x} minutes together', { x: num(Math.round(w.topArtists[0].seconds / 60)) })}</Text>
          <View style={styles.list}>
            {w.topArtists.slice(1).map((a, i) => (
              <View key={a.name} style={styles.listRow}>
                <Text style={styles.rank}>{i + 2}</Text>
                <Text style={styles.listTitle} numberOfLines={1}>{a.name}</Text>
                <Text style={styles.listSub}>{tr('{x} plays', { x: num(a.plays) })}</Text>
              </View>
            ))}
          </View>
        </>
      ) : <Text style={styles.lead}>{tr('No artists yet.')}</Text>}
    </View>,
    // 4: top songs
    <View key="songs" style={styles.cardBody}>
      <Text style={styles.kicker}>{tr('Your top songs')}</Text>
      <View style={styles.list}>
        {w.topSongs.map((r, i) => (
          <View key={r.track.id} style={styles.listRow}>
            <Text style={styles.rank}>{i + 1}</Text>
            <Cover uri={available.get(r.track.id)?.artwork ?? r.track.artwork} seed={r.track.title} style={styles.art} />
            <View style={{ flex: 1 }}>
              <Text style={styles.listTitle} numberOfLines={1}>{r.track.title}</Text>
              <Text style={styles.listSub} numberOfLines={1}>{tr('{artist} · {x} plays', { artist: r.track.artist, x: num(r.plays) })}</Text>
            </View>
          </View>
        ))}
      </View>
      {topPlayable.length > 0 && (
        <Pressable onPress={playTop} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Ionicons name="play" size={18} color="#111" />
          <Text style={styles.buttonText}>{tr('Play them')}</Text>
        </Pressable>
      )}
    </View>,
    // 5: month by month
    <View key="months" style={styles.cardBody}>
      <Text style={styles.kicker}>{tr('Month by month')}</Text>
      {w.busiestMonth >= 0 && <Text style={styles.big}>{MONTHS[w.busiestMonth]}</Text>}
      {w.busiestMonth >= 0 && <Text style={styles.lead}>{tr('was your biggest month: {x} minutes.', { x: num(Math.round(w.months[w.busiestMonth].s / 60)) })}</Text>}
      <View style={styles.bars}>
        {w.months.map((m, i) => {
          const max = Math.max(1, ...w.months.map((x) => x.s));
          return (
            <View key={MONTHS[i]} style={styles.barCol}>
              <View style={styles.barTrack}>
                <View style={[styles.bar, { height: `${Math.max(2, (m.s / max) * 100)}%` }, i === w.busiestMonth && { backgroundColor: '#fff' }]} />
              </View>
              <Text style={styles.barLabel}>{MONTHS[i][0]}</Text>
            </View>
          );
        })}
      </View>
    </View>,
    // 6: the song of each month
    ...(w.monthTops?.some(Boolean) ? [
      <View key="monthTops" style={styles.cardBody}>
        <Text style={styles.kicker}>{tr('Your song of each month')}</Text>
        <View style={styles.list}>
          {w.monthTops.map((r, i) => r && (
            <View key={MONTHS[i]} style={styles.monthRow}>
              <Text style={styles.monthName}>{MONTHS[i].slice(0, 3)}</Text>
              <Text style={styles.listTitle} numberOfLines={1}>{r.track.title}</Text>
              <Text style={styles.listSub} numberOfLines={1}>{num(r.plays)}×</Text>
            </View>
          ))}
        </View>
      </View>,
    ] : []),
    // 7: summary
    <View key="summary" style={styles.cardBody}>
      {/* This part is the picture that gets shared. */}
      <View ref={shareCard} collapsable={false} style={styles.shareCard}>
        <LinearGradient colors={CARDS[CARDS.length - 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sharePad}>
          <Text style={styles.kicker}>{tr('{year} in VibeRoom', { year })}</Text>
          <View style={styles.summary}>
            <View style={styles.summaryCell}><Text style={styles.summaryNum}>{num(w.minutes)}</Text><Text style={styles.listSub}>{tr('minutes')}</Text></View>
            <View style={styles.summaryCell}><Text style={styles.summaryNum}>{num(w.songCount)}</Text><Text style={styles.listSub}>{tr('songs')}</Text></View>
          </View>
          {!!w.topArtists[0] && <Text style={styles.lead}>{tr('Top artist{n}', { n: '\n' })}<Text style={styles.strong}>{w.topArtists[0].name}</Text></Text>}
          {!!w.topSongs[0] && <Text style={styles.lead}>{tr('Top song{n}', { n: '\n' })}<Text style={styles.strong}>{w.topSongs[0].track.title}</Text></Text>}
          <Text style={styles.brand}>🎧 VibeRoom Wrapped</Text>
        </LinearGradient>
      </View>
      <Pressable onPress={share} disabled={sharing} style={({ pressed }) => [styles.button, (pressed || sharing) && { opacity: 0.8 }]} accessibilityRole="button">
        {sharing ? <ActivityIndicator color="#111" /> : <Ionicons name="share-social" size={18} color="#111" />}
        <Text style={styles.buttonText}>{tr('Share')}</Text>
      </Pressable>
    </View>,
  ];

  const colorsFor = CARDS[Math.min(page, CARDS.length - 1)];
  const go = (i) => { scroller.current?.scrollTo({ x: i * width, animated: true }); setPage(i); };

  return (
    <LinearGradient colors={colorsFor} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.dots}>
          {cards.map((c, i) => <View key={c.key} style={[styles.dot, i <= page && styles.dotOn]} />)}
        </View>
        <View style={styles.top}>
          <View style={styles.years}>
            {years.length > 1 && years.slice(0, 4).map((y) => (
              <Pressable key={y} onPress={() => pickYear(y)} style={[styles.year, y === year && styles.yearOn]}>
                <Text style={[styles.yearText, y === year && { color: '#111' }]}>{y}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>

        {!w ? (
          <ActivityIndicator color="#fff" size="large" style={{ flex: 1 }} />
        ) : empty ? (
          <View style={[styles.cardBody, { width }]}>
            <Ionicons name="musical-notes" size={48} color="#fff" />
            <Text style={styles.big}>{tr('Nothing here yet')}</Text>
            <Text style={styles.lead}>{tr('Play some songs in {year} and your Wrapped will fill up.', { year })}</Text>
          </View>
        ) : (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          >
            {cards.map((c, i) => (
              <Pressable key={c.key} style={{ width }} onPress={(e) => {
                // Tap the right side for the next card, the left side for the previous one.
                if (e.nativeEvent.pageX - pageLeft > width / 3) { if (i < cards.length - 1) go(i + 1); } else if (i > 0) go(i - 1);
              }}>
                <ScrollView contentContainerStyle={{ flexGrow: 1 }}>{c}</ScrollView>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  monthName: { color: 'rgba(255,255,255,0.75)', fontSize: 13, fontWeight: '800', width: 34 },
  dots: { flexDirection: 'row', gap: 4, paddingHorizontal: 12, paddingTop: 8 },
  dot: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { backgroundColor: '#fff' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  years: { flexDirection: 'row', gap: 6 },
  year: { borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', paddingHorizontal: 10, paddingVertical: 4 },
  yearOn: { backgroundColor: '#fff', borderColor: '#fff' },
  yearText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  cardBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 48, gap: 14 },
  kicker: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.5, textAlign: 'center' },
  huge: { color: '#fff', fontSize: 88, fontWeight: '900', textAlign: 'center' },
  big: { color: '#fff', fontSize: 34, fontWeight: '900', textAlign: 'center' },
  lead: { color: 'rgba(255,255,255,0.92)', fontSize: 16, lineHeight: 23, textAlign: 'center' },
  strong: { color: '#fff', fontSize: 22, fontWeight: '900' },
  list: { alignSelf: 'stretch', gap: 10, marginTop: 6 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  rank: { color: '#fff', fontSize: 18, fontWeight: '900', width: 22, textAlign: 'center' },
  art: { width: 44, height: 44, borderRadius: 6 },
  listTitle: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '800' },
  listSub: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12, marginTop: 10 },
  buttonText: { color: '#111', fontWeight: '900', fontSize: 15 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 180, alignSelf: 'stretch', marginTop: 10 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.5)' },
  barLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700' },
  summary: { flexDirection: 'row', gap: 16, alignSelf: 'stretch' },
  shareCard: { alignSelf: 'stretch', borderRadius: 20, overflow: 'hidden' },
  sharePad: { alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 26 },
  brand: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  summaryCell: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 14, paddingVertical: 16 },
  summaryNum: { color: '#fff', fontSize: 30, fontWeight: '900' },
});
