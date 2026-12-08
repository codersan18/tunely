import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, FlatList, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../theme';
import { parseFolderLink, fetchFolder, savedFolders, saveFolder, removeFolder } from '../api/drive';
import { confirmAction, toast } from '../utils/platform';

// Library → Google Drive: folders shared as "Anyone with the link", streamed without downloading.
// Paste a folder's link to add it; tap a folder to open it (DriveFolderScreen).
export default function DriveScreen({ navigation }) {
  const [folders, setFolders] = useState([]);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => { savedFolders().then(setFolders); }, []));

  const open = (f) => navigation.navigate('DriveFolder', { id: f.id, rk: f.rk, name: f.name });

  const add = async () => {
    const parsed = parseFolderLink(link);
    if (!parsed) { setError('Paste the link of a Google Drive folder (drive.google.com/drive/folders/…).'); return; }
    setBusy(true);
    try {
      const folder = await fetchFolder(parsed);
      setFolders(await saveFolder({ ...parsed, name: folder.name }));
      setLink('');
      toast(`Added "${folder.name}": ${folder.files.length} ${folder.files.length === 1 ? 'song' : 'songs'}`);
      open({ ...parsed, name: folder.name });
    } catch (e) {
      setError(e?.message || "Couldn't open that folder.");
    } finally {
      setBusy(false);
    }
  };

  const remove = (f) => confirmAction(`Remove "${f.name}"?`, 'It goes from this list only. Nothing is deleted from Google Drive.', 'Remove', async () => {
    setFolders(await removeFolder(f.id));
  });

  const top = (
    <View>
      <Text style={styles.intro}>
        Play songs from a Google Drive folder without downloading them. In Drive, open the folder&apos;s Share menu,
        set General access to &quot;Anyone with the link&quot;, copy the link and paste it here.
      </Text>
      <View style={styles.addRow}>
        <TextInput value={link} onChangeText={(t) => { setLink(t); setError(''); }} placeholder="Paste a Drive folder link" placeholderTextColor={colors.textDim}
          style={styles.input} autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={add} editable={!busy} />
        <Pressable onPress={add} disabled={busy || !link.trim()} style={[styles.addBtn, (busy || !link.trim()) && { opacity: 0.5 }]}
          accessibilityRole="button" accessibilityLabel="Add folder">
          {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.addText}>Add</Text>}
        </Pressable>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Text style={styles.note}>Anyone who has a folder&apos;s link can play its songs, so share only music you&apos;re happy to share.</Text>
      {folders.length > 0 && <Text style={styles.group}>Your folders</Text>}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.h1}>Google Drive</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          data={folders}
          keyExtractor={(f) => f.id}
          ListHeaderComponent={top}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable onPress={() => open(item)} onLongPress={() => remove(item)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <View style={styles.folderIcon}><Ionicons name="folder" size={24} color={colors.accent} /></View>
              <Text numberOfLines={1} style={styles.rowTitle}>{item.name}</Text>
              <Pressable onPress={() => remove(item)} hitSlop={10} accessibilityLabel={`Remove ${item.name}`}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </Pressable>
          )}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800', flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 140 },
  intro: { color: colors.textMuted, fontSize: 14, lineHeight: 20, marginTop: 8 },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  input: { flex: 1, backgroundColor: colors.surfaceHigh, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 14 },
  addBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minWidth: 64 },
  addText: { color: colors.onAccent, fontWeight: '800', fontSize: 14 },
  error: { color: colors.danger, fontSize: 13, marginTop: 8 },
  note: { color: colors.textDim, fontSize: 12, marginTop: 10 },
  group: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  folderIcon: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
});
