import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Easing, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, mix, alpha } from '../theme';
import { coverColors } from './Cover';
import { useCalm } from './Motion';

// The player's background: the song's cover, blurred, or (no cover) the colour of its placeholder
// cover. When the song changes, the new background fades in over the old one instead of jumping.
const ND = Platform.OS !== 'web';
const FADE = 900;

function Layer({ cover, tint, opacity }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <LinearGradient colors={[tint, colors.bg, colors.bg]} locations={[0, 0.64, 1]} style={StyleSheet.absoluteFill} />
      {!!cover && <Image source={{ uri: cover }} blurRadius={60} style={styles.art} resizeMode="cover" />}
      {!!cover && <LinearGradient colors={[alpha(colors.bg, 0.1), colors.bg]} locations={[0.15, 0.7]} style={StyleSheet.absoluteFill} />}
    </Animated.View>
  );
}

export default function SongBackdrop({ songKey, cover, seed }) {
  const calm = useCalm();
  const tint = cover ? mix(colors.accentDark, colors.bg, 0.6) : mix(coverColors(seed)[1], colors.bg, 0.55);
  const [layers, setLayers] = useState(() => [{ id: 0, songKey, cover, tint, v: new Animated.Value(1) }]);
  const next = useRef(1);

  // A new song (or its cover just loaded): put its background on top and fade it in.
  useEffect(() => {
    setLayers((ls) => {
      const top = ls[ls.length - 1];
      if (top.songKey === songKey && top.cover === cover && top.tint === tint) return ls;
      const v = new Animated.Value(calm ? 1 : 0);
      // Older layers stay under it until it's fully in, so nothing flashes through mid-fade.
      return [...ls.slice(-2), { id: next.current++, songKey, cover, tint, v }];
    });
  }, [songKey, cover, tint, calm]);

  const top = layers[layers.length - 1];
  useEffect(() => {
    if (layers.length < 2) return undefined;
    const a = Animated.timing(top.v, { toValue: 1, duration: FADE, easing: Easing.inOut(Easing.quad), useNativeDriver: ND });
    a.start(({ finished }) => { if (finished) setLayers((ls) => (ls[ls.length - 1] === top ? [top] : ls)); });
    return () => a.stop();
  }, [layers.length, top]);

  return (
    <>
      {layers.map((l) => <Layer key={l.id} cover={l.cover} tint={l.tint} opacity={l.v} />)}
    </>
  );
}

const styles = StyleSheet.create({
  art: { ...StyleSheet.absoluteFillObject, opacity: 0.22 },
});
