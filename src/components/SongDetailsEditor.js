import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator } from 'react-native';
import { colors } from '../theme';
import { useLocalMusic } from '../context/LocalMusicContext';
import Cover from './Cover';
import { lookUpSong } from '../utils/songLookup';
import { tr } from '../i18n';

// Fix a phone song's title, artist and album as the app shows them (search, sorting, Artists and
// Albums use them too). The song file itself isn't changed; "Undo my changes" goes back to its own.
export default function SongDetailsEditor({ track, visible, onClose }) {
  const { setDetails, resetDetails, hasDetails } = useLocalMusic();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [artwork, setArtwork] = useState(null); // a cover found online (else the file's own)
  const [found, setFound] = useState(null); // null | 'searching' | [matches] | 'error'
  useEffect(() => {
    if (!visible || !track) return;
    setTitle(track.title || ''); setArtist(track.artist === 'Unknown artist' ? '' : track.artist || ''); setAlbum(track.album || '');
    setArtwork(track.coverOverride || null); setFound(null);
  }, [visible, track]);
  const lookUp = () => {
    setFound('searching');
    lookUpSong(title, artist).then(setFound).catch(() => setFound('error'));
  };
  const use = (m) => { setTitle(m.title); setArtist(m.artist); setAlbum(m.album); if (m.artwork) setArtwork(m.artwork); setFound(null); };
  if (!track) return null;

  const save = () => { setDetails(track.id, { title: title.trim(), artist: artist.trim(), album: album.trim(), artwork: artwork || undefined }); onClose(); };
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
          <Text style={styles.title}>{tr('Edit song details')}</Text>
          {field('Title', title, setTitle, tr('Song title'))}
          {field('Artist', artist, setArtist, 'Unknown artist')}
          {field('Album', album, setAlbum, tr('No album'))}
          {!!artwork && (
            <View style={styles.coverRow}>
              <Cover uri={artwork} seed={title} style={styles.cover} />
              <Text style={styles.coverText}>{tr('New cover')}</Text>
              <Pressable onPress={() => setArtwork(null)} hitSlop={8}><Text style={styles.reset}>{tr('Remove')}</Text></Pressable>
            </View>
          )}
          {found === null && (
            <Pressable onPress={lookUp} disabled={!title.trim()} hitSlop={8} style={styles.lookUp}>
              <Text style={styles.lookUpText}>🔍 Look it up online (cover and details)</Text>
            </Pressable>
          )}
          {found === 'searching' && <ActivityIndicator color={colors.accent} style={{ marginBottom: 14 }} />}
          {found === 'error' && <Text style={styles.note}>{tr('Couldn\'t search. Check your internet.')}</Text>}
          {Array.isArray(found) && (
            <ScrollView style={styles.matches}>
              {!found.length && <Text style={styles.note}>{tr('Nothing found. Try fixing the title or artist first.')}</Text>}
              {found.map((m, i) => (
                <Pressable key={`${m.title}-${i}`} onPress={() => use(m)} style={({ pressed }) => [styles.match, pressed && { opacity: 0.6 }]}>
                  <Cover uri={m.artwork} seed={m.title} style={styles.matchArt} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.matchTitle}>{m.title}</Text>
                    <Text numberOfLines={1} style={styles.note}>{[m.artist, m.album].filter(Boolean).join(' · ')}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {hasDetails(track.id) && (
            <Pressable onPress={() => { resetDetails(track.id); onClose(); }} hitSlop={8} style={{ alignSelf: 'center', marginBottom: 14 }}>
              <Text style={styles.reset}>{tr('Undo my changes')}</Text>
            </Pressable>
          )}
          <View style={styles.row}>
            <Pressable onPress={onClose} style={[styles.btn, styles.ghost]}><Text style={styles.ghostText}>{tr('Cancel')}</Text></Pressable>
            <Pressable onPress={save} disabled={!title.trim()} style={[styles.btn, styles.primary, !title.trim() && { opacity: 0.5 }]}>
              <Text style={styles.primaryText}>{tr('Save')}</Text>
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
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  cover: { width: 44, height: 44, borderRadius: 4 },
  coverText: { flex: 1, color: colors.text, fontWeight: '600' },
  lookUp: { alignSelf: 'center', marginBottom: 14 },
  lookUpText: { color: colors.accent, fontWeight: '800' },
  note: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  matches: { maxHeight: 220, marginBottom: 12 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  matchArt: { width: 40, height: 40, borderRadius: 4 },
  matchTitle: { color: colors.text, fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  btn: { borderRadius: 24, paddingHorizontal: 24, paddingVertical: 10 },
  ghost: { borderWidth: 1, borderColor: colors.textMuted },
  ghostText: { color: colors.text, fontWeight: '700' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontWeight: '800' },
});
