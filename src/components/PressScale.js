import React, { useState } from 'react';
import { Animated, Pressable, Platform } from 'react-native';

// A Pressable that gives a little when pressed: it shrinks a touch and springs back on release.
// Use it for cards and tiles (anything big enough to feel it); plain rows keep their highlight.
const ND = Platform.OS !== 'web';

export default function PressScale({ style, outerStyle, children, scaleTo = 0.96, onPressIn, onPressOut, ...rest }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v, bouncy) => Animated.spring(scale, { toValue: v, useNativeDriver: ND, speed: bouncy ? 14 : 40, bounciness: bouncy ? 10 : 0 }).start();
  return (
    <Pressable
      {...rest}
      style={outerStyle}
      onPressIn={(e) => { to(scaleTo, false); onPressIn?.(e); }}
      onPressOut={(e) => { to(1, true); onPressOut?.(e); }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}
