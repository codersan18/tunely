import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

// What an empty list shows: an icon, a title, a line on what to do, and a button that does it.
export default function EmptyState({ icon = 'musical-notes-outline', title, text, action, onAction }) {
  return (
    <View style={styles.box} accessibilityRole="summary">
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={34} color={colors.accent} />
      </View>
      {!!title && <Text style={styles.title} accessibilityRole="header">{title}</Text>}
      {!!text && <Text style={styles.text}>{text}</Text>}
      {!!action && !!onAction && (
        <Pressable onPress={onAction} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Text style={styles.btnText}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 36, gap: 10 },
  iconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  text: { color: colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 22, paddingVertical: 10, marginTop: 6 },
  btnText: { color: colors.onAccent, fontWeight: '800' },
});
