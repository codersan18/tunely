import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Animated, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import Cover from './Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { tap, press } from '../utils/haptics';
import { tr } from '../i18n';

// Swipe the mini player left / right to skip, or up to open the full player.
export default function MiniPlayer() {
  const navigation = useNavigation();
  const { currentTrack, isPlaying, isBuffering, togglePlay, next, previous, position, duration } = usePlayer();
  const { isLiked, toggleLike } = useLibrary();
  const [x] = useState(() => new Animated.Value(0));
  const latest = useRef({});
  useEffect(() => { latest.current = { next, previous, open: () => navigation.navigate('Player') }; });
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > 12 || g.dy < -12,
    onPanResponderMove: (e, g) => { if (Math.abs(g.dx) > Math.abs(g.dy)) x.setValue(g.dx); },
    onPanResponderRelease: (e, g) => {
      if (g.dy < -30 && Math.abs(g.dy) > Math.abs(g.dx)) { x.setValue(0); latest.current.open(); return; }
      if (Math.abs(g.dx) > 70) {
        press();
        if (g.dx < 0) latest.current.next(); else latest.current.previous();
      }
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  }));
  if (!currentTrack) return null;

  const progress = duration ? Math.min(position / duration, 1) : 0;
  const liked = isLiked(currentTrack.id);

  return (
    <View style={styles.wrap}>
      <Animated.View {...pan.panHandlers} style={[styles.card, { transform: [{ translateX: x }] }]}>
        <Pressable onPress={() => navigation.navigate('Player')} style={styles.open}
          accessibilityRole="button" accessibilityLabel={tr('Open player: {currentTrack} by {artist}', { currentTrack: currentTrack.title, artist: currentTrack.artist })}>
          <Cover uri={currentTrack.artwork} seed={currentTrack.title} style={styles.art} />
          <View style={styles.meta}>
            <Text numberOfLines={1} style={styles.title}>{currentTrack.title}</Text>
            <Text numberOfLines={1} style={styles.artist}>{currentTrack.artist}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => { tap(); toggleLike(currentTrack); }} style={styles.btn}
          accessibilityRole="button" accessibilityLabel={liked ? tr('Unlike') : tr('Like')}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={22} color={liked ? colors.accent : '#fff'} />
        </Pressable>
        <Pressable onPress={() => { press(); togglePlay(); }} style={styles.btn}
          accessibilityRole="button" accessibilityLabel={isPlaying ? tr('Pause') : tr('Play')}>
          {isBuffering && !isPlaying ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Ionicons name={isPlaying ? 'pause' : 'play'} size={26} color="#fff" />
          )}
        </Pressable>
        <Pressable onPress={() => { tap(); next(); }} style={styles.btn} accessibilityRole="button" accessibilityLabel={tr('Next song')}>
          <Ionicons name="play-skip-forward" size={22} color="#fff" />
        </Pressable>
      </Animated.View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 12, marginBottom: 4, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.accentDark },
  card: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4 },
  open: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 2, gap: 10 },
  art: { width: 40, height: 40, borderRadius: 8 },
  meta: { flex: 1, minWidth: 0 },
  title: { color: '#fff', fontWeight: '700', fontSize: 14 },
  artist: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  track: { height: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginHorizontal: 8 },
  fill: { height: 2, backgroundColor: '#fff' },
});
