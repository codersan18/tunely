import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView, useWindowDimensions, Image, Animated, PanResponder, AccessibilityInfo, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { LikeHeart, ChangeIn } from '../components/Motion';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, formatTime, alpha, mix } from '../theme';
import { useArtwork } from '../utils/localCover';
import { loadLyrics, lineAt } from '../utils/lyrics';
import Cover from '../components/Cover';
import { WEB_FRAME_WIDTH } from '../components/WebFrame';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import TrackOptions from '../components/TrackOptions';
import SleepTimerSheet from '../components/SleepTimerSheet';
import EqualizerSheet from '../components/EqualizerSheet';
import { EQ_AVAILABLE, EFFECTS_AVAILABLE } from '../utils/playerExtras';
import Sheet, { SheetItem } from '../components/Sheet';
import { SOUND_EFFECTS } from '../utils/soundEffects';
import ShuffleButton from '../components/ShuffleButton';
import { vibeLabel } from '../utils/smartShuffle';
import { useSettings, SPEED_OPTIONS } from '../context/SettingsContext';
import { useListeners, listenersLabel } from '../utils/listeners';
import { songPageId, openSongPage } from '../utils/songPages';
import { setBookSpeed } from '../utils/longAudio';
import JamSheet from '../components/JamSheet';
import Visualizer from '../components/Visualizer';
import { useJam } from '../context/JamContext';
import { press, tap } from '../utils/haptics';
import { tr } from '../i18n';

const MAX_ART = 520;
const WIDE_MAX = 1100;
const WIDE_GAP = 32;
const SIDE_MIN = 320;

// Size the artwork to fit both the width and the height of the current window,
// so it works on small phones, large phones, tablets, foldables and split-screen.
function useArtLayout(hasNextPreview) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = height - insets.top - insets.bottom;
  const frameWidth = Platform.OS === 'web' ? Math.min(width, WEB_FRAME_WIDTH) : width;
  const usableWidth = frameWidth - insets.left - insets.right;
  const padding = usableWidth < 360 ? 16 : 24;
  const wide = width > height && usableWidth >= 640;
  const maxWidth = wide ? WIDE_MAX : MAX_ART + padding * 2;
  const contentWidth = Math.min(usableWidth, maxWidth) - padding * 2;
  const gap = usableHeight < 680 ? 16 : 24;
  // Size the cover around the controls, then let short windows scroll naturally.
  const reserve = 354 + gap + (hasNextPreview ? 44 : 0) + Math.max(0, fontScale - 1) * 100;
  const coverWidth = wide ? contentWidth - SIDE_MIN - WIDE_GAP : contentWidth;
  const coverHeight = wide ? usableHeight - 88 : Math.max(144, Math.min(usableHeight - reserve, usableHeight * 0.45));
  const size = Math.max(1, Math.min(MAX_ART, coverWidth, coverHeight));
  return { size, gap, wide, padding, maxWidth };
}

function PlayerShortcut({ icon, label, active, onPress }) {
  const color = active ? colors.accent : colors.text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={active == null ? undefined : { selected: active }}
      style={({ pressed }) => [styles.shortcut, active && styles.shortcutActive, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.shortcutLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

// Tap or drag anywhere on the bar to seek.
function SeekBar({ position, duration, onSeek }) {
  const [width, setWidth] = useState(1);
  const [dragX, setDragX] = useState(null);

  const ratio = dragX != null ? dragX / width : duration ? position / duration : 0;
  const clamp = (x) => Math.max(0, Math.min(x, width));

  return (
    <View>
      <View
        style={styles.barHit}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        // Don't let the surrounding ScrollView steal the drag while seeking.
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setDragX(clamp(e.nativeEvent.locationX))}
        onResponderMove={(e) => setDragX(clamp(e.nativeEvent.locationX))}
        onResponderRelease={() => {
          if (dragX != null && duration) onSeek((dragX / width) * duration);
          setDragX(null);
        }}
        onResponderTerminate={() => setDragX(null)}
      >
        <View style={styles.bar} pointerEvents="none">
          <View style={[styles.barFill, { width: `${Math.min(ratio, 1) * 100}%` }]} />
        </View>
        <View pointerEvents="none" style={[styles.knob, { left: Math.min(ratio, 1) * width - 6 }]} />
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{formatTime(ratio * duration)}</Text>
        <Text style={styles.time}>{formatTime(duration)}</Text>
      </View>
    </View>
  );
}

// Lyrics in place of the cover. Timed (LRC) lyrics follow the song: the line being sung is
// highlighted and kept in view, and tapping a line jumps there. Tap the empty space to go back.
function LyricsView({ lyrics, size, position, onSeek, onClose }) {
  const scroll = useRef(null);
  const tops = useRef([]);
  const current = lyrics?.synced ? lineAt(lyrics.lines, position + 0.3) : -1;
  useEffect(() => {
    if (current < 0 || tops.current[current] == null) return;
    scroll.current?.scrollTo({ y: Math.max(0, tops.current[current] - size / 3), animated: true });
  }, [current, size]);
  return (
    <Pressable onPress={onClose} style={[styles.lyricsBox, { width: size, height: size }]} accessibilityLabel={tr('Show the cover')}>
      {!lyrics ? (
        <View style={styles.lyricsEmpty}>
          <Ionicons name="document-text-outline" size={40} color={colors.textMuted} />
          <Text style={styles.lyricsNone}>{tr("No lyrics for this song.")}</Text>
          <Text style={styles.lyricsHint}>{tr("Put a .lrc file with the same name next to the song, or save the lyrics in the song's details.")}</Text>
        </View>
      ) : (
        <ScrollView ref={scroll} contentContainerStyle={{ paddingVertical: size / 3 }} showsVerticalScrollIndicator={false}>
          {lyrics.lines.map((l, i) => (
            <Text key={i} onLayout={(e) => { tops.current[i] = e.nativeEvent.layout.y; }}
              onPress={lyrics.synced ? () => onSeek(l.time) : undefined}
              style={[styles.lyricLine, lyrics.synced && i !== current && styles.lyricDim, i === current && styles.lyricNow]}>
              {l.text || '♪'}
            </Text>
          ))}
        </ScrollView>
      )}
    </Pressable>
  );
}

export default function PlayerScreen({ navigation }) {
  const {
    currentTrack, isPlaying, isBuffering, position, duration, togglePlay, next, previous, seekTo,
    smartShuffle, upNext, repeat, cycleRepeat, sleepAt, sleepAfterTrack, playSpeed, longTrack,
  } = usePlayer();
  const { isLiked, toggleLike, isDownloaded } = useLibrary();
  const { speed, eqOn, effect, set: setSettings } = useSettings();
  const [eqMenu, setEqMenu] = useState(false);
  const [fxMenu, setFxMenu] = useState(false);
  const [jamMenu, setJamMenu] = useState(false);
  const [toolsMenu, setToolsMenu] = useState(false);
  const { jam } = useJam();
  // Long files (audiobooks, podcasts) keep their own speed; songs share the one in Settings.
  const shownSpeed = longTrack ? playSpeed : speed;
  const nextSpeed = () => {
    const to = SPEED_OPTIONS[(SPEED_OPTIONS.indexOf(shownSpeed) + 1) % SPEED_OPTIONS.length] || 1;
    if (longTrack && currentTrack) setBookSpeed(currentTrack.id, to);
    else setSettings({ speed: to });
  };
  // Audiobook / podcast mode: ±30 s instead of shuffle and repeat.
  const jump = (s) => seekTo(Math.max(0, Math.min((duration || 0) - 1, (position || 0) + s)));
  const [menu, setMenu] = useState(false);
  const [sleepMenu, setSleepMenu] = useState(false);
  const nextPick = smartShuffle ? upNext[0] : null;
  const art = useArtLayout(!!nextPick);
  const cover = useArtwork(currentTrack?.artwork); // for the blurred background
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState(null);
  useEffect(() => {
    let alive = true;
    setLyrics(null);
    loadLyrics(currentTrack).then((l) => { if (alive) setLyrics(l); });
    return () => { alive = false; };
  }, [currentTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-render every 30s so the sleep timer countdown stays fresh.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, [sleepAt]);

  const listeners = listenersLabel(useListeners(currentTrack)); // library songs only

  // The cover: swipe it left / right to skip (with a slide), and it shrinks a little when paused.
  const [swipeX] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));
  const [calm, setCalm] = useState(false); // "Remove animations" in Android settings: no movement
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setCalm).catch(() => {}); }, []);
  useEffect(() => {
    if (calm) { scale.setValue(1); return; }
    Animated.spring(scale, { toValue: isPlaying ? 1 : 0.97, useNativeDriver: true, friction: 7 }).start();
  }, [isPlaying, calm, scale]);
  const skipRef = useRef({});
  useEffect(() => { skipRef.current = { next, previous, size: art.size }; });
  const [swipe] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (e, g) => swipeX.setValue(g.dx),
    onPanResponderRelease: (e, g) => {
      const { size } = skipRef.current;
      const far = Math.abs(g.dx) > size * 0.25 || Math.abs(g.vx) > 0.8;
      if (!far) { Animated.spring(swipeX, { toValue: 0, useNativeDriver: true }).start(); return; }
      const dir = g.dx < 0 ? -1 : 1;
      press();
      Animated.timing(swipeX, { toValue: dir * size * 1.3, duration: 160, useNativeDriver: true }).start(() => {
        if (dir < 0) skipRef.current.next(); else skipRef.current.previous();
        swipeX.setValue(-dir * size * 0.6);
        Animated.spring(swipeX, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
      });
    },
    onPanResponderTerminate: () => Animated.spring(swipeX, { toValue: 0, useNativeDriver: true }).start(),
  }));

  if (!currentTrack) {
    return (
      <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ color: colors.textMuted }}>{tr("Nothing playing")}</Text>
      </View>
    );
  }

  const liked = isLiked(currentTrack.id);
  const sleepMinutes = sleepAt ? Math.max(1, Math.round((sleepAt - Date.now()) / 60000)) : null;
  const openTool = (open) => { setToolsMenu(false); open(true); };

  return (
    <LinearGradient colors={[mix(colors.accentDark, colors.bg, 0.6), colors.bg, colors.bg]} locations={[0, 0.64, 1]} style={styles.screen}>
      {!!cover && <Image source={{ uri: cover }} blurRadius={60} style={styles.backdropArt} resizeMode="cover" />}
      {!!cover && <LinearGradient colors={[alpha(colors.bg, 0.1), colors.bg]} locations={[0.15, 0.7]} style={StyleSheet.absoluteFill} />}
      <SafeAreaView style={styles.inner}>
        {/* Scrolls only if the content still doesn't fit (e.g. very large system font size). */}
        <ScrollView
          contentContainerStyle={[styles.content, { paddingHorizontal: art.padding, maxWidth: art.maxWidth }]}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
        <View style={styles.top}>
          <Pressable onPress={() => navigation.goBack()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={tr('Close player')}>
            <Ionicons name="chevron-down" size={28} color={colors.text} />
          </Pressable>
          <View style={styles.topMeta}>
            <Text style={styles.topLabel} numberOfLines={1}>{tr(isDownloaded(currentTrack.id) ? tr('PLAYING OFFLINE') : tr('NOW PLAYING'))}</Text>
            {!!currentTrack.album && <Text style={styles.topTitle} numberOfLines={1}>{currentTrack.album}</Text>}
          </View>
          <Pressable onPress={() => setMenu(true)} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={tr('More options')}>
            <Ionicons name="ellipsis-vertical" size={22} color={colors.text} />
          </Pressable>
        </View>

        {/* Phones: cover and controls share the screen's height evenly, instead of bunching at the top. */}
        <View style={[styles.playerBody, art.wide ? styles.wideRow : [styles.tallBody, { gap: art.gap }]]}>
        <View style={styles.artwork}>
          {showLyrics ? (
            <LyricsView lyrics={lyrics} size={art.size} position={position} onSeek={seekTo} onClose={() => setShowLyrics(false)} />
          ) : (
            <Animated.View {...swipe.panHandlers}
              style={{ transform: [{ translateX: swipeX }, { scale }], opacity: swipeX.interpolate({ inputRange: [-art.size, 0, art.size], outputRange: [0.3, 1, 0.3] }) }}>
              <Pressable onPress={() => setShowLyrics(true)} accessibilityLabel={tr('Cover. Tap to show lyrics')}
                accessibilityHint={tr('Swipe left or right to skip songs')}
                accessibilityActions={[{ name: 'increment', label: tr("Next song") }, { name: 'decrement', label: tr("Previous song") }]}
                onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'increment' ? next() : previous())}>
                <ChangeIn changeKey={currentTrack.qid || currentTrack.id} from="grow" duration={420}>
                  <Cover uri={currentTrack.artwork} seed={currentTrack.title} style={[styles.art, { width: art.size, height: art.size }]} />
                </ChangeIn>
                <Visualizer width={art.size} />
              </Pressable>
            </Animated.View>
          )}
        </View>

        <View style={[styles.playback, art.wide && styles.wideSide]}>
        <View style={styles.infoRow}>
          <ChangeIn changeKey={currentTrack.qid || currentTrack.id} style={{ flex: 1 }}>
            <Text numberOfLines={2} style={styles.title} accessibilityRole="header">{currentTrack.title}</Text>
            <Pressable onPress={() => openSongPage(navigation, currentTrack, 'artist')} disabled={!songPageId(currentTrack, 'artist')}
              accessibilityRole="link" accessibilityLabel={tr('Go to {artist}', { artist: currentTrack.artist })} hitSlop={6}>
              <Text numberOfLines={1} style={styles.artist}>{currentTrack.artist}</Text>
            </Pressable>
            {!!listeners && (
              <View style={styles.listeners}>
                <Ionicons name="headset-outline" size={13} color={colors.textMuted} />
                <Text style={styles.listenersText}>{listeners}</Text>
              </View>
            )}
          </ChangeIn>
          <Pressable onPress={() => { tap(); toggleLike(currentTrack); }} style={styles.iconBtn}
            accessibilityRole="button" accessibilityLabel={liked ? tr('Unlike') : tr('Like')} accessibilityState={{ selected: liked }}>
            <LikeHeart liked={liked} size={28} />
          </Pressable>
        </View>

        <SeekBar position={position} duration={duration} onSeek={seekTo} />

        <View style={styles.controls}>
          {longTrack ? (
            <Pressable onPress={() => jump(-30)} hitSlop={10} accessibilityLabel={tr('Back 30 seconds')}>
              <MaterialCommunityIcons name="rewind-30" size={30} color={colors.text} />
            </Pressable>
          ) : <ShuffleButton size={26} />}
          <Pressable onPress={() => { tap(); previous(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Previous song')}>
            <Ionicons name="play-skip-back" size={34} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => { press(); togglePlay(); }} style={styles.playBtn} accessibilityRole="button" accessibilityLabel={isPlaying ? tr('Pause') : tr('Play')}>
            {isBuffering && !isPlaying ? (
              <ActivityIndicator color={colors.onAccent} />
            ) : (
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={32} color={colors.onAccent} style={!isPlaying && { marginLeft: 3 }} />
            )}
          </Pressable>
          <Pressable onPress={() => { tap(); next(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Next song')}>
            <Ionicons name="play-skip-forward" size={34} color={colors.text} />
          </Pressable>
          {longTrack ? (
            <Pressable onPress={() => jump(30)} hitSlop={10} accessibilityLabel={tr('Forward 30 seconds')}>
              <MaterialCommunityIcons name="fast-forward-30" size={30} color={colors.text} />
            </Pressable>
          ) : (
            <Pressable onPress={() => { tap(); cycleRepeat(); }} hitSlop={10} accessibilityRole="button"
              accessibilityLabel={repeat === 'one' ? tr('Repeat one song') : repeat === 'off' ? tr('Repeat off') : tr('Repeat all')}>
              <MaterialCommunityIcons
                name={repeat === 'one' ? 'repeat-once' : 'repeat'}
                size={26}
                color={repeat === 'off' ? colors.text : colors.accent}
              />
            </Pressable>
          )}
        </View>

        <View style={styles.shortcuts}>
          <PlayerShortcut icon={showLyrics ? 'document-text' : 'document-text-outline'} label={tr("Lyrics")}
            active={showLyrics} onPress={() => setShowLyrics((value) => !value)} />
          <PlayerShortcut icon="list-outline" label={tr("Queue")} onPress={() => navigation.navigate('Queue')} />
          <PlayerShortcut icon="options-outline" label={tr("Tools")} onPress={() => setToolsMenu(true)} />
        </View>
        {!!nextPick && (
          <Pressable onPress={() => navigation.navigate('Queue')} style={styles.smartPill} accessibilityRole="button">
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text numberOfLines={1} style={styles.smartText}>
              {tr('Next: {title}', { title: nextPick.title })}{vibeLabel(nextPick) ? ` · ${vibeLabel(nextPick)}` : ''}
            </Text>
          </Pressable>
        )}
        </View>
        </View>
        </ScrollView>
      </SafeAreaView>
      {menu && <TrackOptions track={currentTrack} visible={menu} onClose={() => setMenu(false)} />}
      <Sheet visible={toolsMenu} onClose={() => setToolsMenu(false)}>
        <Text style={styles.fxTitle}>{tr("Playback tools")}</Text>
        <ScrollView>
          <SheetItem icon="moon-outline" label={sleepMinutes ? tr('Sleep timer · {sleepMinutes} min', { sleepMinutes }) : sleepAfterTrack ? tr('Sleep timer · End of track') : tr('Sleep timer')}
            onPress={() => openTool(setSleepMenu)} />
          <SheetItem icon="speedometer-outline" label={tr('Playback speed · {shownSpeed}×', { shownSpeed })} onPress={nextSpeed} />
          {EQ_AVAILABLE && <SheetItem icon="stats-chart-outline" label={eqOn ? tr('Equalizer · On') : tr('Equalizer')} onPress={() => openTool(setEqMenu)} />}
          {EFFECTS_AVAILABLE && <SheetItem icon="sparkles-outline" label={tr("Sound effects")} onPress={() => openTool(setFxMenu)} />}
          <SheetItem icon="people-outline" label={jam ? tr('Listen together · Active') : tr('Listen together')} onPress={() => openTool(setJamMenu)} />
        </ScrollView>
      </Sheet>
      <SleepTimerSheet visible={sleepMenu} onClose={() => setSleepMenu(false)} />
      <JamSheet visible={jamMenu} onClose={() => setJamMenu(false)} />
      {EQ_AVAILABLE && <EqualizerSheet visible={eqMenu} onClose={() => setEqMenu(false)} />}
      {EFFECTS_AVAILABLE && (
        <Sheet visible={fxMenu} onClose={() => setFxMenu(false)}>
          <Text style={styles.fxTitle}>{tr("Sound effects")}</Text>
          <ScrollView>
            {SOUND_EFFECTS.map((e) => {
              const on = (effect || 'none') === e.key;
              return (
                <SheetItem key={e.key} icon={e.icon} color={on ? colors.accent : colors.text}
                  label={`${e.label}  ·  ${e.hint}`}
                  right={on ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                  onPress={() => { setSettings({ effect: e.key }); setFxMenu(false); }} />
              );
            })}
          </ScrollView>
        </Sheet>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fxTitle: { color: colors.text, fontSize: 17, fontWeight: '800', paddingHorizontal: 20, paddingBottom: 6 },
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: 16, width: '100%', alignSelf: 'center' },
  playerBody: { paddingTop: 20 },
  tallBody: { flexGrow: 1, justifyContent: 'space-evenly', paddingBottom: 8 },
  wideRow: { flexDirection: 'row', alignItems: 'center', gap: WIDE_GAP },
  playback: { width: '100%', minWidth: 0 },
  wideSide: { width: 'auto', flex: 1, minWidth: SIDE_MIN },
  backdropArt: { ...StyleSheet.absoluteFillObject, opacity: 0.22 },
  artwork: { alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  topMeta: { flex: 1, minWidth: 0, alignItems: 'center' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topLabel: { color: colors.textMuted, fontSize: 11, letterSpacing: 1 },
  topTitle: { color: colors.text, fontWeight: '700', fontSize: 13, marginTop: 2 },
  art: { borderRadius: 20, backgroundColor: colors.surfaceHigh },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 12 },
  title: { color: colors.text, fontSize: 26, fontWeight: '800' },
  artist: { color: colors.textMuted, fontSize: 16, marginTop: 4 },
  listeners: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  listenersText: { color: colors.textMuted, fontSize: 13 },
  barHit: { height: 24, justifyContent: 'center' },
  bar: { height: 4, borderRadius: 2, backgroundColor: alpha(colors.text, 0.22), overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: colors.text },
  knob: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text, top: 6 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: colors.textMuted, fontSize: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  playBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20 },
  shortcut: { flexBasis: 76, flexGrow: 1, minHeight: 56, padding: 8, alignItems: 'center', justifyContent: 'center',
    gap: 4, borderRadius: 14, backgroundColor: colors.surface },
  shortcutActive: { backgroundColor: colors.accentSoft },
  shortcutLabel: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.72 },
  smartPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 12, minHeight: 40,
    borderRadius: 14, backgroundColor: colors.accentSoft },
  lyricsBox: { borderRadius: 8, backgroundColor: alpha(colors.surfaceHigh, 0.6), overflow: 'hidden', paddingHorizontal: 18 },
  lyricsEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  lyricsNone: { color: colors.text, fontSize: 16, fontWeight: '800' },
  lyricsHint: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  lyricLine: { color: colors.text, fontSize: 20, fontWeight: '800', lineHeight: 28, marginVertical: 6 },
  lyricDim: { opacity: 0.45 },
  lyricNow: { color: colors.accent, opacity: 1 },
  smartText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: '600' },
});
