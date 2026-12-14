import React from 'react';
import { Modal, View, Pressable, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { tr } from '../i18n';

// A bottom sheet built on Modal: dim backdrop, tap outside to close.
export default function Sheet({ visible, onClose, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.frame, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Close sheet')} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function SheetItem({ icon, label, onPress, color = colors.text, right }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceHigh }]}>
      <Ionicons name={icon} size={24} color={color} />
      <Text style={[styles.label, { color }]}>{label}</Text>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 560, flexShrink: 1, maxHeight: '85%',
    backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.textDim, marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 14 },
  label: { flex: 1, fontSize: 15, fontWeight: '500' },
});
