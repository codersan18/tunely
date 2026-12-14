import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, THEMES, themeChoice } from '../theme';
import { saveThemeChoice, restartApp } from '../utils/themeStore';
import { wallpaperColors } from '../../modules/audio-editor';
import { useLocalMusic, LOCAL_SUPPORTED, PLACE } from '../context/LocalMusicContext';
import { usePlayer } from '../context/PlayerContext';
import { tr, LANGUAGES, language, setLanguage } from '../i18n';

const KEY = 'viberoom:welcome:v1';
const TIPS = [
  ['hand-left-outline', tr('Long-press a song'), 'to select several, then play, queue or add them all at once.'],
  ['swap-horizontal', tr('Swipe the cover'), 'left or right in the player to skip songs.'],
  ['people-outline', tr('Listen together'), 'with 👥 in the player: friends hear what you play.'],
  ['sparkles-outline', tr('Sound effects'), 'with ✨: slowed + reverb, concert hall and more.'],
  ['radio-outline', tr('Your DJ'), tr('on Home plays an endless mix of what you love.')],
];

// The first time VibeRoom opens: allow music, pick colours, a few tips. Shown once.
// `ready`: the opening screen has gone, so the two never show on top of each other.
export default function WelcomeTour({ ready = true }) {
  const { width } = useWindowDimensions();
  const [show, setShow] = useState(false);
  const [page, setPage] = useState(0);
  const [theme, setTheme] = useState(null); // a colour picked here (applied with a restart at the end)
  const scroller = useRef(null);
  const local = useLocalMusic();
  const { playTrack } = usePlayer();
  const [wall] = useState(() => wallpaperColors());

  useEffect(() => {
    if (!ready) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      AsyncStorage.getItem(KEY).then((v) => { if (alive && !v) setShow(true); }).catch(() => {});
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [ready]);

  const pages = 4;
  const go = (i) => { setPage(i); scroller.current?.scrollTo({ x: i * width, animated: true }); };
  const finish = (andPlay) => {
    AsyncStorage.setItem(KEY, '1').catch(() => {});
    setShow(false);
    if (andPlay && local.tracks.length) {
      const list = [...local.tracks].sort(() => Math.random() - 0.5);
      playTrack(list[0], list);
    }
    if (theme) { saveThemeChoice({ ...themeChoice, ...theme }); restartApp(); }
  };
  if (!show) return null;

  const themeOptions = [
    ...(wall ? [{ id: 'wallpaper', name: 'Wallpaper', primary: themeChoice.mode === 'light' ? wall.light : wall.primary, secondary: wall.secondary }] : []),
    ...THEMES,
  ];
  const current = theme?.id || themeChoice.id;
  const needsAccess = LOCAL_SUPPORTED && (local.status === 'needs-permission' || local.status === 'denied');

  const pageView = (i, children) => (
    <ScrollView key={i} style={{ width }} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );

  return (
    <Modal visible animationType="fade" onRequestClose={() => finish(false)} statusBarTranslucent>
      <LinearGradient colors={[colors.accentDark, colors.bg]} locations={[0, 0.6]} style={{ flex: 1 }}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <Pressable onPress={() => finish(false)} style={styles.skip} accessibilityRole="button">
          <Text style={styles.skipText}>{tr("Skip")}</Text>
        </Pressable>
        <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {pageView(0, (
            <>
              <Text style={styles.big}>🎧</Text>
              <Text style={styles.h1} accessibilityRole="header">{tr("Welcome to VibeRoom")}</Text>
              <Text style={styles.p}>{tr("All your music in one place: the songs on your phone, beautifully organised, with lyrics, effects and stats.")}</Text>
              {needsAccess ? (
                <Pressable onPress={local.requestAccess} style={styles.primary} accessibilityRole="button">
                  <Text style={styles.primaryText}>{local.status === 'denied' ? tr('Open settings') : PLACE.allow}</Text>
                </Pressable>
              ) : local.status === 'ready' ? (
                <Text style={styles.ok}>{`✓ ${tr(`Found {n} songs ${PLACE.where}`, { n: local.tracks.length })}`}</Text>
              ) : null}
              {/* Language: choosing one restarts the app in it (the tour shows again, in that language). */}
              <View style={styles.langs}>
                {LANGUAGES.map((l) => (
                  <Pressable key={l.id} onPress={() => l.id !== language && setLanguage(l.id)}
                    style={[styles.lang, language === l.id && styles.langOn]} accessibilityRole="button"
                    accessibilityState={{ selected: language === l.id }} accessibilityLabel={l.english || l.label}>
                    <Text style={[styles.langText, language === l.id && { color: colors.onAccent }]}>{l.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ))}
          {pageView(1, (
            <>
              <Text style={styles.h1} accessibilityRole="header">{tr("Pick your colours")}</Text>
              <Text style={styles.p}>{tr("Change them any time in Settings → Theme.")}</Text>
              <View style={styles.themes}>
                {themeOptions.map((t) => {
                  const on = current === t.id;
                  return (
                    <Pressable key={t.id} onPress={() => setTheme(t.id === themeChoice.id ? null : { id: t.id, primary: t.primary, secondary: t.secondary })}
                      style={[styles.theme, on && { borderColor: t.primary }]} accessibilityRole="button" accessibilityState={{ selected: on }}
                      accessibilityLabel={tr('{name} colours', { name: t.name })}>
                      <View style={[styles.dot, { backgroundColor: t.primary }]} />
                      <Text style={[styles.themeName, on && { color: t.primary }]}>{t.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ))}
          {pageView(2, (
            <>
              <Text style={styles.h1} accessibilityRole="header">{tr("A few tricks")}</Text>
              {TIPS.map(([icon, title, text]) => (
                <View key={title} style={styles.tip}>
                  <Ionicons name={icon} size={24} color={colors.accent} />
                  <Text style={styles.tipText}><Text style={styles.tipTitle}>{title}</Text> {text}</Text>
                </View>
              ))}
            </>
          ))}
          {pageView(3, (
            <>
              <Text style={styles.big}>✨</Text>
              <Text style={styles.h1} accessibilityRole="header">{tr("You're all set")}</Text>
              <Text style={styles.p}>{theme ? tr('VibeRoom restarts once to put on your new colours.') : tr('Enjoy your music.')}</Text>
              {local.tracks.length > 0 && (
                <Pressable onPress={() => finish(true)} style={styles.primary} accessibilityRole="button">
                  <Text style={styles.primaryText}>{tr("Shuffle my music")}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => finish(false)} style={styles.secondary} accessibilityRole="button">
                <Text style={styles.secondaryText}>{tr("Start exploring")}</Text>
              </Pressable>
            </>
          ))}
        </ScrollView>
        <View style={styles.bottom}>
          <View style={styles.dots}>
            {Array.from({ length: pages }, (_, i) => <View key={i} style={[styles.pageDot, i === page && styles.pageDotOn]} />)}
          </View>
          {page < pages - 1 && (
            <Pressable onPress={() => go(page + 1)} style={styles.next} accessibilityRole="button" accessibilityLabel={tr('Next')}>
              <Ionicons name="arrow-forward" size={24} color={colors.onAccent} />
            </Pressable>
          )}
        </View>
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  langs: { flexDirection: 'row', gap: 8, marginTop: 28, flexWrap: 'wrap', justifyContent: 'center' },
  lang: { borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', paddingHorizontal: 16, paddingVertical: 8 },
  langOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  langText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  skip: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  skipText: { color: colors.textMuted, fontWeight: '700', fontSize: 15 },
  page: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  big: { fontSize: 64, textAlign: 'center' },
  h1: { color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center' },
  p: { color: colors.textMuted, fontSize: 16, textAlign: 'center', lineHeight: 23 },
  ok: { color: colors.accent, fontWeight: '800', textAlign: 'center', fontSize: 15 },
  primary: { backgroundColor: colors.accent, borderRadius: 28, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  primaryText: { color: colors.onAccent, fontWeight: '900', fontSize: 16 },
  secondary: { borderRadius: 28, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: colors.textMuted },
  secondaryText: { color: colors.text, fontWeight: '800', fontSize: 16 },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 8 },
  theme: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 9 },
  dot: { width: 18, height: 18, borderRadius: 9 },
  themeName: { color: colors.text, fontWeight: '700' },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderRadius: 14, padding: 14 },
  tipText: { flex: 1, color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  tipTitle: { color: colors.text, fontWeight: '800' },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 28, paddingVertical: 12, minHeight: 80 },
  dots: { flexDirection: 'row', gap: 8 },
  pageDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigh },
  pageDotOn: { width: 24, backgroundColor: colors.accent },
  next: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
