import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useVideos } from '../context/VideosContext';
import VideoThumb, { videoTime } from '../components/VideoThumb';
import { PLACE } from '../utils/videoSource';
import { VIDEO_TOOLS_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

// Video editor → "Pick a video": every video on the phone, newest first, with a search box.
// Tapping one opens the editor (trim, cut a part out, remove the sound, rotate).
export default function PickVideoScreen({ navigation }) {
  const { access, videos, loading, start, allow } = useVideos();
  useEffect(() => { start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = [...(videos || [])].sort((a, b) => (b.modified || 0) - (a.modified || 0));
    return q ? all.filter((v) => `${v.filename} ${v.folder}`.toLowerCase().includes(q)) : all;
  }, [videos, query]);

  const open = (v) => navigation.replace('VideoEditor', { id: v.id });

  let empty;
  if (!VIDEO_TOOLS_SUPPORTED) {
    empty = <Text style={styles.emptyText}>{tr('Video editing works in the VibeRoom phone app (with the newest version installed).')}</Text>;
  } else if (access !== 'granted' && access !== 'unknown') {
    empty = (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{access === 'denied' ? PLACE.denied : PLACE.intro}</Text>
        <Pressable onPress={allow} style={styles.allow}>
          <Text style={styles.allowText}>{access === 'denied' ? tr('Open settings') : PLACE.allow}</Text>
        </Pressable>
      </View>
    );
  } else if (videos === null || loading) {
    empty = <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;
  } else {
    empty = <Text style={styles.emptyText}>{query ? tr('No videos match your search.') : tr('No videos on this phone yet.')}</Text>;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel={tr('Close')}>
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.h1}>{tr('Video editor')}</Text>
          <Text style={styles.sub}>{tr('Pick a video to trim, cut, mute or rotate')}</Text>
        </View>
      </View>

      {VIDEO_TOOLS_SUPPORTED && !!videos?.length && (
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={tr('Search videos')} placeholderTextColor={colors.textDim}
            style={styles.input} returnKeyType="search" autoCorrect={false} />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      )}

      <FlatList
        data={VIDEO_TOOLS_SUPPORTED && access === 'granted' ? list : []}
        keyExtractor={(v) => v.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        windowSize={7}
        ListEmptyComponent={empty}
        renderItem={({ item: v }) => (
          <Pressable onPress={() => open(v)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            accessibilityLabel={tr('Edit {filename}', { filename: v.filename })}>
            <VideoThumb video={v} width={112} height={63} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={styles.title}>{v.filename}</Text>
              <Text numberOfLines={1} style={styles.rowSub}>{[v.folder, v.duration ? videoTime(v.duration) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <Ionicons name="cut-outline" size={20} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 20, fontWeight: '800' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, marginBottom: 6, backgroundColor: colors.surfaceHigh, borderRadius: 8, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  center: { alignItems: 'center', marginTop: 40, gap: 14, paddingHorizontal: 24 },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 24, lineHeight: 20 },
  allow: { backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 22, paddingVertical: 10 },
  allowText: { color: colors.onAccent, fontWeight: '800' },
});
