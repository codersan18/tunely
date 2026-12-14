import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, StyleSheet, AccessibilityInfo, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

// Small pieces of motion shared across the app. All of them stand still when the phone asks for
// less motion ("Remove animations" on Android).

const ND = Platform.OS !== 'web';

let calmNow = false;
const calmListeners = new Set();
AccessibilityInfo.isReduceMotionEnabled?.().then((on) => { calmNow = !!on; calmListeners.forEach((f) => f(calmNow)); }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (on) => { calmNow = !!on; calmListeners.forEach((f) => f(calmNow)); });

/** true when the phone asks for less motion. */
export function useCalm() {
  const [calm, setCalm] = useState(calmNow);
  useEffect(() => { calmListeners.add(setCalm); return () => { calmListeners.delete(setCalm); }; }, []);
  return calm;
}

/** A heart that pops (with a little ring) when it becomes liked. */
export function LikeHeart({ liked, size = 24, color = colors.text, likedColor = colors.accent }) {
  const calm = useCalm();
  const [pop] = useState(() => new Animated.Value(1));
  const [ring] = useState(() => new Animated.Value(0));
  const was = useRef(liked);
  useEffect(() => {
    if (was.current === liked) return;
    was.current = liked;
    if (calm) return;
    if (liked) {
      pop.setValue(0.6);
      ring.setValue(0);
      Animated.parallel([
        Animated.spring(pop, { toValue: 1, useNativeDriver: ND, speed: 16, bounciness: 18 }),
        Animated.timing(ring, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: ND }),
      ]).start();
    } else {
      pop.setValue(0.85);
      Animated.spring(pop, { toValue: 1, useNativeDriver: ND, speed: 20, bounciness: 6 }).start();
    }
  }, [liked, calm, pop, ring]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[styles.ring, {
        width: size * 1.6, height: size * 1.6, borderRadius: size * 0.8, borderColor: likedColor,
        opacity: ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.8, 0] }),
        transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.2] }) }],
      }]} />
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Ionicons name={liked ? 'heart' : 'heart-outline'} size={size} color={liked ? likedColor : color} />
      </Animated.View>
    </View>
  );
}

/**
 * Plays an entrance each time `changeKey` changes (e.g. a new song): fades in while sliding from
 * `from` ('up' | 'right' | 'left') or growing ('grow').
 */
export function ChangeIn({ changeKey, from = 'up', distance = 14, duration = 380, style, children }) {
  const calm = useCalm();
  const [v] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; } // no entrance the first time
    if (calm) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start();
  }, [changeKey, calm, v, duration]);
  const move = from === 'grow' ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }]
    : from === 'right' ? [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }]
      : from === 'left' ? [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-distance, 0] }) }]
        : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }];
  return <Animated.View style={[style, { opacity: v, transform: move }]}>{children}</Animated.View>;
}

/** Grey rows with a soft light sweeping over them, while a list loads. */
export function SkeletonRows({ rows = 7, art = 48 }) {
  const calm = useCalm();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (calm) return undefined;
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }));
    a.start();
    return () => a.stop();
  }, [calm, v]);
  const opacity = v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.45, 0.9, 0.45] });
  return (
    <View accessibilityLabel="Loading" style={{ paddingHorizontal: 16, gap: 14, alignSelf: 'stretch' }}>
      {Array.from({ length: rows }, (_, i) => (
        <Animated.View key={i} style={[styles.skRow, { opacity }]}>
          <View style={[styles.skBlock, { width: art, height: art, borderRadius: 8 }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[styles.skBlock, { height: 12, width: `${70 - ((i * 17) % 30)}%` }]} />
            <View style={[styles.skBlock, { height: 10, width: `${45 - ((i * 11) % 20)}%` }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 2 },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skBlock: { backgroundColor: colors.surfaceHigh, borderRadius: 6 },
});
