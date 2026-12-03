import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { colors } from '../theme';
import { useLocalMusic } from '../context/LocalMusicContext';

// Fix a phone song's title, artist and album as the app shows them (search, sorting, Artists and
// Albums use them too). The song file itself isn't changed; "Undo my changes" goes back to its own.
export default function SongDetailsEditor({ track, visible, onClose }) {
  const { setDetails, resetDetails, hasDetails } = useLocalMusic();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  useEffect(() => {
    if (!visible || !track) return;
    setTitle(track.title || ''); setArtist(track.artist === 'Unknown artist' ? '' : track.artist || ''); setAlbum(track.album || '');
  }, [visible, track]);
  if (!track) return null;

  const save = () => { setDetails(track.id, { title: title.trim(), artist: artist.trim(), album: album.trim() }); onClose(); };
  const field = (label, value, onChange, placeholder) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textDim}
        style={styles.input} selectionColor={colors.accent} />
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>Edit song details</Text>
          {field('Title', title, setTitle, 'Song title')}
          {field('Artist', artist, setArtist, 'Unknown artist')}
          {field('Album', album, setAlbum, 'No album')}
          {hasDetails(track.id) && (
            <Pressable onPress={() => { resetDetails(track.id); onClose(); }} hitSlop={8} style={{ alignSelf: 'center', marginBottom: 14 }}>
              <Text style={styles.reset}>Undo my changes</Text>
            </Pressable>
          )}
          <View style={styles.row}>
            <Pressable onPress={onClose} style={[styles.btn, styles.ghost]}><Text style={styles.ghostText}>Cancel</Text></Pressable>
            <Pressable onPress={save} disabled={!title.trim()} style={[styles.btn, styles.primary, !title.trim() && { opacity: 0.5 }]}>
              <Text style={styles.primaryText}>Save</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 24 },
  box: { backgroundColor: colors.surface, borderRadius: 12, padding: 20 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  field: { marginBottom: 14 },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  input: { color: colors.text, fontSize: 16, fontWeight: '600', borderBottomWidth: 1, borderBottomColor: colors.textMuted, paddingVertical: 8 },
  reset: { color: colors.danger, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  btn: { borderRadius: 24, paddingHorizontal: 24, paddingVertical: 10 },
  ghost: { borderWidth: 1, borderColor: colors.textMuted },
  ghostText: { color: colors.text, fontWeight: '700' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontWeight: '800' },
});
