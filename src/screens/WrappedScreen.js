import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Pressable, StyleSheet, ActivityIndicator, Share, Animated, Easing, AccessibilityInfo, Platform, useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Cover from '../components/Cover';
import { WEB_FRAME_WIDTH } from '../components/WebFrame';
import { shareViewAsImage } from '../utils/shareImage';
import { getWrapped, wrappedYears } from '../utils/stats';
import { usePlayer } from '../context/PlayerContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { tr, language } from '../i18n';

// VibeRoom Wrapped: the year in music as an animated story. Each card fills the bar at the top and
// moves on by itself; tap the right side for the next card, the left side to go back, and hold to
// pause. Numbers count up, lists slide in, the top song spins like a record. If the phone asks for
// less motion, everything simply appears. Shown from Home all of December; afterwards from Your VibeRoom.

const ND = Platform.OS !== 'web'; // the native animation driver (the browser doesn't have one)
const num = (n) => Math.round(n).toLocaleString('en-US');
const LOCALES = { en: 'en-US', ta: 'ta-IN', hi: 'hi-IN' };
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = EN_MONTHS.map((m, i) => {
  try { return new Date(2024, i, 1).toLocaleString(LOCALES[language] || 'en-US', { month: 'long' }); } catch (e) { return m; }
});
const SHORT = MONTHS.map((m, i) => (language === 'en' ? EN_MONTHS[i].slice(0, 3) : m));

// Each card's colours: the two gradient ends and a glow for the drifting lights.
const PALETTES = {
  intro: ['#2A0F6B', '#B0247A', '#FF5FA2'],
  minutes: ['#06372D', '#14A37A', '#6CFFC9'],
  artist: ['#4A0F24', '#E2513F', '#FFB36B'],
  songs: ['#0D1E5C', '#2F7BE0', '#7FD4FF'],
  months: ['#3D2600', '#D08A12', '#FFE07A'],
  monthTops: ['#0E3A47', '#1E9CA6', '#8FFFF2'],
  style: ['#2B0E52', '#7B3FE4', '#E2A6FF'],
  summary: ['#1A0F3D', '#E0306E', '#FFB86B'],
};
const DURATIONS = { intro: 5000, minutes: 7000, artist: 8000, songs: 9000, months: 8000, monthTops: 9000, style: 7000 };

const Story = createContext({ calm: false });
// Easing curves are made once: a new one on every render would restart the animations.
const EASE = Easing.out(Easing.cubic);
const POP = Easing.out(Easing.back(1.8));
const GROW = Easing.out(Easing.back(1.2));

// 0 → 1 once, when the card appears.
function useShow(delay = 0, duration = 650, { easing = EASE, native = ND } = {}) {
  const { calm } = useContext(Story);
  const [v] = useState(() => new Animated.Value(calm ? 1 : 0));
  useEffect(() => {
    if (calm) { v.setValue(1); return undefined; }
    const a = Animated.timing(v, { toValue: 1, duration, delay, easing, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [v, calm, delay, duration, easing, native]);
  return v;
}

// 0 → 1 → 0 forever (or a steady spin), for things that keep moving.
function useLoop(duration, { spin = false, delay = 0 } = {}) {
  const { calm } = useContext(Story);
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (calm) return undefined;
    const ease = Easing.inOut(Easing.sin);
    const a = spin
      ? Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: ND }))
      : Animated.loop(Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration, easing: ease, useNativeDriver: ND }),
        Animated.timing(v, { toValue: 0, duration, easing: ease, useNativeDriver: ND }),
      ]));
    a.start();
    return () => a.stop();
  }, [v, calm, duration, spin, delay]);
  return v;
}

const range = (v, a, b) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b] });

// Fades in while rising (or sliding in from the right, or popping up with a little bounce).
function Rise({ delay = 0, from = 'up', style, children }) {
  const pop = from === 'pop';
  const v = useShow(delay, pop ? 750 : 650, { easing: pop ? POP : EASE });
  const transform = from === 'right' ? [{ translateX: range(v, 70, 0) }]
    : pop ? [{ scale: range(v, 0.4, 1) }]
      : [{ translateY: range(v, 30, 0) }];
  return <Animated.View style={[style, { opacity: pop ? v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }) : v, transform }]}>{children}</Animated.View>;
}

// A number that counts up from 0.
function CountUp({ value, delay = 300, duration = 1800, style }) {
  const { calm } = useContext(Story);
  const [shown, setShown] = useState(calm ? value : 0);
  useEffect(() => {
    if (calm) return undefined;
    let raf = null;
    let start = null;
    const tick = (ts) => {
      if (start == null) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      setShown(value * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    const timer = setTimeout(() => { raf = requestAnimationFrame(tick); }, delay);
    return () => { clearTimeout(timer); if (raf) cancelAnimationFrame(raf); };
  }, [value, delay, duration, calm]);
  return <Text style={style} adjustsFontSizeToFit numberOfLines={1}>{num(shown)}</Text>;
}

// The coloured background: the gradient fades into the next card's, and soft lights drift about.
function Backdrop({ under, over }) {
  const fade = useShow(0, 700);
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none">
      <LinearGradient colors={under.slice(0, 2)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <LinearGradient colors={over.slice(0, 2)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Light color={over[2]} size={340} top="-8%" left="-25%" duration={7000} />
      <Light color={over[1]} size={300} top="55%" left="45%" duration={9000} delay={800} />
      <Light color="#FFFFFF" size={180} top="30%" left="60%" duration={6000} delay={1600} faint />
    </View>
  );
}

function Light({ color, size, top, left, duration, delay = 0, faint }) {
  const v = useLoop(duration, { delay });
  return (
    <Animated.View style={[styles.light, {
      width: size, height: size, borderRadius: size / 2, top, left, backgroundColor: color, opacity: faint ? 0.12 : 0.32,
      transform: [{ translateX: range(v, -30, 40) }, { translateY: range(v, 20, -40) }, { scale: range(v, 0.9, 1.15) }],
    }]} />
  );
}

// Little bars bouncing like an equalizer.
function Bounce() {
  return (
    <View style={styles.bounce}>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <BounceBar key={i} i={i} />)}
    </View>
  );
}
function BounceBar({ i }) {
  const v = useLoop(380 + ((i * 137) % 300), { delay: i * 60 });
  return <Animated.View style={[styles.bounceBar, { transform: [{ scaleY: range(v, 0.25, 1) }] }]} />;
}

// What kind of listener this year made you, from the numbers we have.
function listeningStyle(w) {
  const artist = w.topArtists[0];
  const song = w.topSongs[0];
  const share = (n) => (w.plays ? n / w.plays : 0);
  if (artist && share(artist.plays) >= 0.3) {
    return { icon: 'heart', title: tr('The Superfan'), text: tr('{artist} was {p}% of everything you played.', { artist: artist.name, p: Math.round(share(artist.plays) * 100) }) };
  }
  if (song && share(song.plays) >= 0.12) {
    return { icon: 'repeat', title: tr('The Repeat Champion'), text: tr('"{song}" played {n} times. You know every word.', { song: song.track.title, n: num(song.plays) }) };
  }
  if (w.plays >= 20 && w.songCount / w.plays >= 0.6) {
    return { icon: 'compass', title: tr('The Explorer'), text: tr('{n} different songs. Always looking for something new.', { n: num(w.songCount) }) };
  }
  if (w.minutes >= 6000) {
    return { icon: 'flame', title: tr('The Marathoner'), text: tr('{n} hours of music this year. Headphones never off.', { n: num(w.minutes / 60) }) };
  }
  return { icon: 'sparkles', title: tr('The Vibe Curator'), text: tr('A bit of everything, just the way you like it.') };
}

export default function WrappedScreen({ route, navigation }) {
  const { width: windowWidth } = useWindowDimensions();
  const { left } = useSafeAreaInsets();
  const frameWidth = Platform.OS === 'web' ? Math.min(windowWidth, WEB_FRAME_WIDTH) : windowWidth;
  const pageLeft = left + (windowWidth - frameWidth) / 2;
  const [year, setYear] = useState(route.params?.year || new Date().getFullYear());
  const [years, setYears] = useState([]);
  const [result, setResult] = useState(null); // { year, w }
  const [page, setPage] = useState(0);
  const [prev, setPrev] = useState(0);
  const [round, setRound] = useState(0); // "Watch again" restarts the animations
  const [paused, setPaused] = useState(false);
  const [calm, setCalm] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const progressAt = useRef(0);
  const { playTrack } = usePlayer();
  const local = useLocalMusic();

  useEffect(() => { wrappedYears().then(setYears).catch(() => {}); }, []);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled?.().then((on) => setCalm(!!on)).catch(() => {}); }, []);
  useEffect(() => {
    const id = progress.addListener(({ value }) => { progressAt.current = value; });
    return () => progress.removeListener(id);
  }, [progress]);
  useEffect(() => {
    let alive = true;
    getWrapped(year)
      .then((r) => { if (alive) setResult({ year, w: r }); })
      .catch(() => { if (alive) setResult({ year, w: { plays: 0, seconds: 0 } }); });
    return () => { alive = false; };
  }, [year]);
  const w = result?.year === year ? result.w : null; // null while another year loads
  const empty = w && !w.plays && !w.seconds;

  // Play the top songs that are still on the phone (the saved details may be old).
  const available = useMemo(() => new Map(local.tracks.map((t) => [t.id, t])), [local.tracks]);
  const topPlayable = (w?.topSongs || []).map((r) => available.get(r.track.id)).filter(Boolean);
  const playTop = () => { if (topPlayable.length) { playTrack(topPlayable[0], topPlayable); navigation.navigate('Player'); } };

  const keys = !w || empty ? [] : [
    'intro', 'minutes', ...(w.topArtists[0] ? ['artist'] : []), ...(w.topSongs[0] ? ['songs'] : []), 'months',
    ...(w.monthTops?.filter(Boolean).length >= 2 ? ['monthTops'] : []), 'style', 'summary',
  ];
  const count = keys.length;
  const key = keys[page];

  const go = (i) => {
    if (i < 0 || i >= count) return;
    progress.setValue(0);
    progressAt.current = 0;
    setPrev(page);
    setPage(i);
  };
  const restart = () => { go(0); setRound((r) => r + 1); };
  const pickYear = (y) => { if (y === year) return; progress.setValue(0); progressAt.current = 0; setYear(y); setPrev(0); setPage(0); };

  // The bar at the top fills while a card shows, then the next card comes. The last one stays.
  useEffect(() => {
    if (!key || paused || page >= count - 1) return undefined;
    const from = progressAt.current;
    const a = Animated.timing(progress, { toValue: 1, duration: (DURATIONS[key] || 7000) * (1 - from), easing: Easing.linear, useNativeDriver: false });
    a.start(({ finished }) => {
      if (!finished) return;
      progress.setValue(0);
      progressAt.current = 0;
      setPrev(page);
      setPage(page + 1);
    });
    return () => a.stop();
  }, [key, page, count, paused, progress, round]);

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

  const palette = PALETTES[key] || PALETTES.intro;
  const under = PALETTES[keys[prev]] || palette;

  return (
    <Story.Provider value={{ calm }}>
      <View style={{ flex: 1, backgroundColor: '#0B0614', overflow: 'hidden' }}>
        <StatusBar style="light" />
        <Backdrop key={`bg-${year}-${page}-${round}`} under={under} over={palette} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={styles.bars}>
            {keys.map((k, i) => (
              <View key={k} style={styles.barTrack}>
                <Animated.View style={[styles.barFill, {
                  width: i < page || (i === page && page === count - 1) ? '100%'
                    : i === page ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) : '0%',
                }]} />
              </View>
            ))}
          </View>
          <View style={styles.top}>
            <View style={styles.years}>
              {years.length > 1 && years.slice(0, 4).map((y) => (
                <Pressable key={y} onPress={() => pickYear(y)} style={[styles.year, y === year && styles.yearOn]}>
                  <Text style={[styles.yearText, y === year && { color: '#111' }]}>{y}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.topRight}>
              {!!key && page < count - 1 && (
                <Pressable onPress={() => setPaused((p) => !p)} hitSlop={12} accessibilityLabel={paused ? tr('Play') : tr('Pause')}>
                  <Ionicons name={paused ? 'play' : 'pause'} size={22} color="#fff" />
                </Pressable>
              )}
              <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityLabel={tr('Close')}>
                <Ionicons name="close" size={28} color="#fff" />
              </Pressable>
            </View>
          </View>

          {!w ? (
            <ActivityIndicator color="#fff" size="large" style={{ flex: 1 }} />
          ) : empty ? (
            <View style={styles.card}>
              <Rise from="pop"><Ionicons name="musical-notes" size={56} color="#fff" /></Rise>
              <Rise delay={200}><Text style={styles.big}>{tr('Nothing here yet')}</Text></Rise>
              <Rise delay={350}><Text style={styles.lead}>{tr('Play some songs in {year} and your Wrapped will fill up.', { year })}</Text></Rise>
            </View>
          ) : (
            <Pressable
              style={{ flex: 1 }}
              delayLongPress={220}
              onLongPress={() => setPaused(true)}
              onPressOut={() => setPaused(false)}
              onPress={(e) => {
                // Right two thirds: next card. Left third: the one before.
                if (e.nativeEvent.pageX - pageLeft > frameWidth / 3) go(page + 1); else go(page - 1);
              }}
              accessibilityHint={tr('Tap the right side for the next card, the left side to go back. Hold to pause.')}
            >
              <CardIn key={`${year}-${page}-${round}`} forward={page >= prev}>
                {key === 'intro' && <IntroCard year={year} />}
                {key === 'minutes' && <MinutesCard w={w} />}
                {key === 'artist' && <ArtistCard w={w} />}
                {key === 'songs' && <SongsCard w={w} available={available} onPlay={topPlayable.length ? playTop : null} />}
                {key === 'months' && <MonthsCard w={w} />}
                {key === 'monthTops' && <MonthTopsCard w={w} />}
                {key === 'style' && <StyleCard w={w} />}
                {key === 'summary' && <SummaryCard w={w} year={year} shareRef={shareCard} onShare={share} sharing={sharing} onAgain={restart} />}
              </CardIn>
            </Pressable>
          )}
        </SafeAreaView>
      </View>
    </Story.Provider>
  );
}

// Each new card slides in from the side it comes from.
function CardIn({ forward, children }) {
  const v = useShow(0, 450);
  return (
    <Animated.View style={[styles.card, { opacity: v, transform: [{ translateX: range(v, forward ? 40 : -40, 0) }, { scale: range(v, 0.96, 1) }] }]}>
      {children}
    </Animated.View>
  );
}

function IntroCard({ year }) {
  const spin = useLoop(9000, { spin: true });
  return (
    <>
      <Rise from="pop">
        <Animated.View style={{ transform: [{ rotate: range(spin, '0deg', '360deg') }] }}>
          <Ionicons name="sparkles" size={56} color="#fff" />
        </Animated.View>
      </Rise>
      <Rise delay={200}><Text style={styles.kicker}>{tr('VibeRoom Wrapped')}</Text></Rise>
      <View style={styles.digits}>
        {String(year).split('').map((d, i) => (
          <Rise key={i} from="pop" delay={400 + i * 140}><Text style={styles.giant}>{d}</Text></Rise>
        ))}
      </View>
      <Rise delay={1100}><Text style={styles.lead}>{tr('Your year in music. Tap to see it.')}</Text></Rise>
      <Hint delay={1800} />
    </>
  );
}

// "Tap to continue", gently breathing at the bottom.
function Hint({ delay }) {
  const breathe = useLoop(1200);
  return (
    <Rise delay={delay} style={styles.hint}>
      <Animated.View style={[styles.hintRow, { opacity: range(breathe, 0.5, 1) }]}>
        <Text style={styles.hintText}>{tr('Tap to continue')}</Text>
        <Ionicons name="chevron-forward" size={16} color="#fff" />
      </Animated.View>
    </Rise>
  );
}

function MinutesCard({ w }) {
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('You listened for')}</Text></Rise>
      <Rise from="pop" delay={150} style={{ alignSelf: 'stretch' }}><CountUp value={w.minutes} style={styles.giant} /></Rise>
      <Rise delay={400}><Text style={styles.big}>{tr('minutes')}</Text></Rise>
      <Rise delay={700}><Bounce /></Rise>
      <Rise delay={2000}>
        <Text style={styles.lead}>
          {tr("That's {time} of music, {plays} plays of {songs} different songs by {artists} artists.", {
            time: w.minutes >= 1440 ? tr('{x} days', { x: (w.minutes / 1440).toFixed(1) }) : tr('{x} hours', { x: (w.minutes / 60).toFixed(1) }),
            plays: num(w.plays), songs: num(w.songCount), artists: num(w.artistCount),
          })}
        </Text>
      </Rise>
    </>
  );
}

function ArtistCard({ w }) {
  const a = w.topArtists[0];
  const pulse = useLoop(1400);
  const pct = w.plays ? Math.round((a.plays / w.plays) * 100) : 0;
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('Your top artist')}</Text></Rise>
      <Rise from="pop" delay={200} style={styles.haloWrap}>
        <Animated.View style={[styles.halo, { opacity: range(pulse, 0.55, 0), transform: [{ scale: range(pulse, 1, 1.35) }] }]} />
        <Animated.View style={[styles.halo, styles.halo2, { opacity: range(pulse, 0, 0.5), transform: [{ scale: range(pulse, 1.35, 1.05) }] }]} />
        <Cover uri={a.artwork} seed={a.name} icon="person" round size={150} />
      </Rise>
      <Rise delay={600}><Text style={styles.big} numberOfLines={2}>{a.name}</Text></Rise>
      <Rise delay={800}>
        <Text style={styles.lead}>
          {tr('{x} minutes together', { x: num(a.seconds / 60) })}
          {pct >= 5 ? ` · ${tr('{p}% of your listening', { p: pct })}` : ''}
        </Text>
      </Rise>
      <View style={styles.list}>
        {w.topArtists.slice(1).map((r, i) => (
          <Rise key={r.name} from="right" delay={1200 + i * 150}>
            <View style={styles.row}>
              <Text style={styles.rank}>{i + 2}</Text>
              <Text style={styles.rowTitle} numberOfLines={1}>{r.name}</Text>
              <Text style={styles.rowSub}>{tr(r.plays === 1 ? '{n} play' : '{n} plays', { n: num(r.plays) })}</Text>
            </View>
          </Rise>
        ))}
      </View>
    </>
  );
}

function SongsCard({ w, available, onPlay }) {
  const [first, ...rest] = w.topSongs;
  const spin = useLoop(6000, { spin: true });
  const art = (r) => available.get(r.track.id)?.artwork ?? r.track.artwork;
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('Your top songs')}</Text></Rise>
      <Rise from="pop" delay={200} style={styles.vinylWrap}>
        <Animated.View style={[styles.vinyl, { transform: [{ rotate: range(spin, '0deg', '360deg') }] }]}>
          <Cover uri={art(first)} seed={first.track.title} round size={128} />
          <View style={styles.vinylHole} />
        </Animated.View>
        <View style={styles.crown}><Text style={styles.crownText}>#1</Text></View>
      </Rise>
      <Rise delay={500}>
        <Text style={styles.songTitle} numberOfLines={1}>{first.track.title}</Text>
        <Text style={styles.rowSub} numberOfLines={1}>{first.track.artist} · {tr(first.plays === 1 ? '{n} play' : '{n} plays', { n: num(first.plays) })}</Text>
      </Rise>
      <View style={styles.list}>
        {rest.map((r, i) => (
          <Rise key={r.track.id} from="right" delay={900 + i * 150}>
            <View style={styles.row}>
              <Text style={styles.rank}>{i + 2}</Text>
              <Cover uri={art(r)} seed={r.track.title} style={styles.art} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{r.track.title}</Text>
                <PlayBar share={r.plays / first.plays} delay={1100 + i * 150} />
              </View>
              <Text style={styles.rowSub}>{num(r.plays)}×</Text>
            </View>
          </Rise>
        ))}
      </View>
      {!!onPlay && (
        <Rise delay={1700}>
          <Pressable onPress={onPlay} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
            <Ionicons name="play" size={18} color="#111" />
            <Text style={styles.buttonText}>{tr('Play them')}</Text>
          </Pressable>
        </Rise>
      )}
    </>
  );
}

// A thin bar that grows to show plays compared with the #1 song.
function PlayBar({ share, delay }) {
  const v = useShow(delay, 900, { native: false });
  return (
    <View style={styles.playTrack}>
      <Animated.View style={[styles.playFill, { width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.max(6, share * 100)}%`] }) }]} />
    </View>
  );
}

function MonthsCard({ w }) {
  const max = Math.max(1, ...w.months.map((x) => x.s));
  const best = w.busiestMonth;
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('Month by month')}</Text></Rise>
      {best >= 0 && <Rise from="pop" delay={200}><Text style={styles.big}>{MONTHS[best]}</Text></Rise>}
      {best >= 0 && (
        <Rise delay={400}>
          <Text style={styles.lead}>{tr('was your biggest month: {x} minutes.', { x: num(w.months[best].s / 60) })}</Text>
        </Rise>
      )}
      <View style={styles.chart}>
        {w.months.map((m, i) => (
          <MonthBar key={EN_MONTHS[i]} label={SHORT[i].slice(0, language === 'en' ? 1 : 2)} share={m.s / max} best={i === best} delay={600 + i * 90} />
        ))}
      </View>
    </>
  );
}

function MonthBar({ label, share, best, delay }) {
  const v = useShow(delay, 800, { easing: GROW, native: false });
  return (
    <View style={styles.monthCol}>
      <View style={styles.monthTrack}>
        <Animated.View style={[styles.monthFill, best && styles.monthBest, {
          height: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.max(3, share * 100)}%`] }),
        }]} />
      </View>
      <Text style={[styles.monthLabel, best && { color: '#fff' }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function MonthTopsCard({ w }) {
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('Your song of each month')}</Text></Rise>
      <View style={styles.grid}>
        {w.monthTops.map((r, i) => r && (
          <Rise key={EN_MONTHS[i]} from="pop" delay={250 + i * 90} style={styles.gridCell}>
            <Text style={styles.gridMonth}>{SHORT[i]}</Text>
            <Text style={styles.gridTitle} numberOfLines={2}>{r.track.title}</Text>
            <Text style={styles.gridSub}>{num(r.plays)}×</Text>
          </Rise>
        ))}
      </View>
    </>
  );
}

function StyleCard({ w }) {
  const s = listeningStyle(w);
  const spin = useLoop(14000, { spin: true });
  const pulse = useLoop(1600);
  return (
    <>
      <Rise><Text style={styles.kicker}>{tr('Your listening style')}</Text></Rise>
      <Rise from="pop" delay={250} style={styles.badgeWrap}>
        <Animated.View style={[styles.badgeRing, { transform: [{ rotate: range(spin, '0deg', '360deg') }] }]} />
        <Animated.View style={[styles.badge, { transform: [{ scale: range(pulse, 1, 1.06) }] }]}>
          <Ionicons name={s.icon} size={64} color="#fff" />
        </Animated.View>
      </Rise>
      <Rise delay={700}><Text style={styles.big}>{s.title}</Text></Rise>
      <Rise delay={1000}><Text style={styles.lead}>{s.text}</Text></Rise>
    </>
  );
}

function SummaryCard({ w, year, shareRef, onShare, sharing, onAgain }) {
  const shine = useLoop(2600, { spin: true });
  return (
    <>
      <Rise from="pop" style={styles.shareWrap}>
        {/* This part is the picture that gets shared. */}
        <View ref={shareRef} collapsable={false} style={styles.shareCard}>
          <LinearGradient colors={['#3A0F6B', '#E0306E', '#FF9A5C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sharePad}>
            <Text style={styles.kicker}>{tr('{year} in VibeRoom', { year })}</Text>
            <View style={styles.summary}>
              <View style={styles.cell}><Text style={styles.cellNum}>{num(w.minutes)}</Text><Text style={styles.rowSub}>{tr('minutes')}</Text></View>
              <View style={styles.cell}><Text style={styles.cellNum}>{num(w.songCount)}</Text><Text style={styles.rowSub}>{tr('songs')}</Text></View>
            </View>
            {!!w.topArtists[0] && <Text style={styles.lead}>{tr('Top artist{n}', { n: '\n' })}<Text style={styles.strong}>{w.topArtists[0].name}</Text></Text>}
            {!!w.topSongs[0] && <Text style={styles.lead}>{tr('Top song{n}', { n: '\n' })}<Text style={styles.strong}>{w.topSongs[0].track.title}</Text></Text>}
            <Text style={styles.lead}>{tr('Style{n}', { n: '\n' })}<Text style={styles.strong}>{listeningStyle(w).title}</Text></Text>
            <Text style={styles.brand}>🎧 VibeRoom Wrapped</Text>
          </LinearGradient>
        </View>
        {/* A band of light sweeping across the card (not part of the shared picture). */}
        <View style={styles.shineClip} pointerEvents="none">
          <Animated.View style={[styles.shine, { transform: [{ translateX: range(shine, -300, 500) }, { rotate: '20deg' }] }]} />
        </View>
      </Rise>
      <Rise delay={400} style={styles.actions}>
        <Pressable onPress={onShare} disabled={sharing} style={({ pressed }) => [styles.button, (pressed || sharing) && { opacity: 0.8 }]} accessibilityRole="button">
          {sharing ? <ActivityIndicator color="#111" /> : <Ionicons name="share-social" size={18} color="#111" />}
          <Text style={styles.buttonText}>{tr('Share')}</Text>
        </Pressable>
        <Pressable onPress={onAgain} style={({ pressed }) => [styles.ghost, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Ionicons name="refresh" size={18} color="#fff" />
          <Text style={styles.ghostText}>{tr('Watch again')}</Text>
        </Pressable>
      </Rise>
    </>
  );
}

const styles = StyleSheet.create({
  light: { position: 'absolute', ...(Platform.OS === 'web' ? { filter: 'blur(50px)' } : null) },
  bars: { flexDirection: 'row', gap: 4, paddingHorizontal: 12, paddingTop: 8 },
  barTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#fff' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  years: { flexDirection: 'row', gap: 6 },
  year: { borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', paddingHorizontal: 10, paddingVertical: 4 },
  yearOn: { backgroundColor: '#fff', borderColor: '#fff' },
  yearText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  card: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 40, gap: 14, width: '100%', maxWidth: 460, alignSelf: 'center' },
  kicker: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 2, textAlign: 'center' },
  giant: { color: '#fff', fontSize: 96, fontWeight: '900', textAlign: 'center', letterSpacing: -2 },
  digits: { flexDirection: 'row' },
  big: { color: '#fff', fontSize: 34, fontWeight: '900', textAlign: 'center' },
  lead: { color: 'rgba(255,255,255,0.92)', fontSize: 16, lineHeight: 23, textAlign: 'center' },
  strong: { color: '#fff', fontSize: 22, fontWeight: '900' },
  hint: { position: 'absolute', bottom: 24 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hintText: { color: '#fff', fontSize: 13, fontWeight: '700', letterSpacing: 1 },
  bounce: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44 },
  bounceBar: { width: 8, height: 44, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.85)' },
  haloWrap: { width: 190, height: 190, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 170, height: 170, borderRadius: 85, borderWidth: 3, borderColor: '#fff' },
  halo2: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)' },
  list: { alignSelf: 'stretch', gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(0,0,0,0.22)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  rank: { color: '#fff', fontSize: 18, fontWeight: '900', width: 22, textAlign: 'center' },
  art: { width: 40, height: 40, borderRadius: 6 },
  rowTitle: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '800' },
  rowSub: { color: 'rgba(255,255,255,0.8)', fontSize: 13, textAlign: 'center' },
  songTitle: { color: '#fff', fontSize: 24, fontWeight: '900', textAlign: 'center' },
  vinylWrap: { width: 170, height: 170, alignItems: 'center', justifyContent: 'center' },
  vinyl: { width: 160, height: 160, borderRadius: 80, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#1C1C1C' },
  vinylHole: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#111', borderWidth: 3, borderColor: 'rgba(255,255,255,0.6)' },
  crown: { position: 'absolute', top: 0, right: 0, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  crownText: { color: '#111', fontWeight: '900', fontSize: 14 },
  playTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  playFill: { height: '100%', borderRadius: 2, backgroundColor: '#fff' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 200, alignSelf: 'stretch', marginTop: 10 },
  monthCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  monthTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  monthFill: { width: '100%', borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.45)' },
  monthBest: { backgroundColor: '#fff', shadowColor: '#fff', shadowOpacity: 0.8, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  monthLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch', justifyContent: 'center' },
  gridCell: { width: '31%', backgroundColor: 'rgba(0,0,0,0.22)', borderRadius: 14, padding: 10, gap: 2 },
  gridMonth: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1 },
  gridTitle: { color: '#fff', fontSize: 13, fontWeight: '800' },
  gridSub: { color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  badgeWrap: { width: 190, height: 190, alignItems: 'center', justifyContent: 'center' },
  badgeRing: { position: 'absolute', width: 184, height: 184, borderRadius: 92, borderWidth: 3, borderColor: 'rgba(255,255,255,0.75)', borderStyle: 'dashed' },
  badge: { width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  shareWrap: { alignSelf: 'stretch' },
  shareCard: { borderRadius: 22, overflow: 'hidden' },
  sharePad: { alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 24 },
  shineClip: { ...StyleSheet.absoluteFillObject, borderRadius: 22, overflow: 'hidden' },
  shine: { position: 'absolute', top: -60, bottom: -60, width: 70, backgroundColor: 'rgba(255,255,255,0.18)' },
  summary: { flexDirection: 'row', gap: 14, alignSelf: 'stretch' },
  cell: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 14, paddingVertical: 14 },
  cellNum: { color: '#fff', fontSize: 30, fontWeight: '900' },
  brand: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 6 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12 },
  buttonText: { color: '#111', fontWeight: '900', fontSize: 15 },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 24, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.8)', paddingHorizontal: 18, paddingVertical: 11 },
  ghostText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
