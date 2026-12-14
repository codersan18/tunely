import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { colors } from '../theme';
import { tr } from '../i18n';

// Paste a list of songs (one per line) to make a playlist from the ones on this phone.
export default function PasteListPrompt({ visible, onCancel, onConfirm }) {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  useEffect(() => { if (visible) { setName(''); setText(''); } }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>{tr('Paste a list of songs')}</Text>
          <Text style={styles.hint}>{tr('One song per line, like "Artist - Title". Songs that are on this phone go into the new playlist.')}</Text>
          <TextInput value={name} onChangeText={setName} placeholder={tr('Playlist name')} placeholderTextColor={colors.textDim}
            style={styles.name} selectionColor={colors.accent} />
          <TextInput value={text} onChangeText={setText} multiline placeholder={tr('Artist - Song\nAnother artist - Another song')}
            placeholderTextColor={colors.textDim} style={styles.list} selectionColor={colors.accent} textAlignVertical="top" />
          <View style={styles.row}>
            <Pressable onPress={onCancel} style={[styles.btn, styles.ghost]}><Text style={styles.ghostText}>{tr('Cancel')}</Text></Pressable>
            <Pressable onPress={() => onConfirm(name, text)} disabled={!text.trim()} style={[styles.btn, styles.primary, !text.trim() && { opacity: 0.5 }]}>
              <Text style={styles.primaryText}>{tr('Make playlist')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  box: { backgroundColor: colors.surface, borderRadius: 12, padding: 18, gap: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  name: { color: colors.text, fontSize: 16, fontWeight: '700', borderBottomWidth: 1, borderBottomColor: colors.textMuted, paddingVertical: 8 },
  list: { color: colors.text, fontSize: 14, minHeight: 160, maxHeight: 300, backgroundColor: colors.surfaceHigh, borderRadius: 8, padding: 10 },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 4 },
  btn: { borderRadius: 24, paddingHorizontal: 22, paddingVertical: 10 },
  ghost: { borderWidth: 1, borderColor: colors.textMuted },
  ghostText: { color: colors.text, fontWeight: '700' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontWeight: '800' },
});
