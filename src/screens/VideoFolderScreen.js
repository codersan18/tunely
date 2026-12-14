import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, Text, Pressable, StyleSheet, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useVideos } from '../context/VideosContext';
import VideoThumb, { videoTime } from '../components/VideoThumb';
import Sheet, { SheetItem } from '../components/Sheet';
import { toast, confirmAction } from '../utils/platform';
import { EDITOR_SUPPORTED, VIDEO_TOOLS_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

const SORTS = [
  { key: 'newest', label: tr('Newest first'), icon: 'time-outline', by: (a, b) => (b.modified || 0) - (a.modified || 0) },
  { key: 'oldest', label: tr('Oldest first'), icon: 'hourglass-outline', by: (a, b) => (a.modified || 0) - (b.modified || 0) },
  { key: 'name', label: tr('Name (A–Z)'), icon: 'text-outline', by: (a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: 'base' }) },
  { key: 'longest', label: tr('Longest first'), icon: 'film-outline', by: (a, b) => (b.duration || 0) - (a.duration || 0) },
  { key: 'shortest', label: tr('Shortest first'), icon: 'timer-outline', by: (a, b) => (a.duration || 0) - (b.duration || 0) },
];
const SORT_KEY = 'viberoom:video-sort:v1';

// One video folder: its videos (sorted as chosen, remembered), how far each was watched, and per video: play,
// edit (trim / cut / mute / rotate), or turn its sound into a song (the audio editor).
export default function VideoFolderScreen({ route, navigation }) {
  const { folder } = route.params;
  const { folders, positionOf, deleteVideo, isLater, toggleLater } = useVideos();
  const [sort, setSort] = useState('newest');
  const [sortMenu, setSortMenu] = useState(false);
  useEffect(() => { AsyncStorage.getItem(SORT_KEY).then((v) => { if (SORTS.some((x) => x.key === v)) setSort(v); }).catch(() => {}); }, []);
  const chooseSort = (v) => { setSort(v); setSortMenu(false); AsyncStorage.setItem(SORT_KEY, v).catch(() => {}); };
  const sortInfo = SORTS.find((x) => x.key === sort);
  const list = useMemo(() => [...(folders.find((f) => f.name === folder)?.videos || [])].sort(sortInfo.by), [folders, folder, sortInfo]);
  const [progress, setProgress] = useState({});
  const [open, setOpen] = useState(null);

  // How far each was watched (refreshed when coming back from the player).
  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const p = {};
      for (const v of list) {
        const pos = await positionOf(v.id);
        if (pos && v.duration) p[v.id] = pos / v.duration;
      }
      if (alive) setProgress(p);
    })();
    return () => { alive = false; };
  }, [list.length, positionOf])); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (i) => navigation.navigate('VideoPlayer', { folder, ids: list.map((v) => v.id), index: i });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel={tr('Back')}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.h1}>{folder}</Text>
        <Pressable onPress={() => setSortMenu(true)} hitSlop={8} style={styles.sortBtn} accessibilityLabel={tr('Sort: {label}', { label: sortInfo.label })}>
          <Ionicons name="swap-vertical" size={16} color={colors.text} />
          <Text style={styles.sortText}>{sortInfo.label}</Text>
        </Pressable>
      </View>
      <FlatList
        data={list}
        keyExtractor={(v) => v.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={<Text style={styles.note}>{tr('No videos here.')}</Text>}
        renderItem={({ item, index }) => (
          <Pressable onPress={() => play(index)} onLongPress={() => setOpen(item)}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={tr('Play {filename}', { filename: item.filename })}>
            <VideoThumb video={item} width={128} height={72} progress={progress[item.id] || 0} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={styles.name}>{item.filename}</Text>
              <Text style={styles.sub}>
                {item.duration ? videoTime(item.duration) : ''}{item.width && item.height ? `  ·  ${Math.min(item.width, item.height)}p` : ''}
              </Text>
            </View>
            <Pressable onPress={() => setOpen(item)} hitSlop={10} accessibilityLabel={tr('More for {filename}', { filename: item.filename })}>
              <Ionicons name="ellipsis-vertical" size={20} color={colors.textMuted} />
            </Pressable>
          </Pressable>
        )}
      />
      <Sheet visible={sortMenu} onClose={() => setSortMenu(false)}>
        <Text style={styles.sheetTitle}>{tr('Sort by')}</Text>
        {SORTS.map((x) => (
          <SheetItem key={x.key} icon={x.icon} label={x.label} color={sort === x.key ? colors.accent : colors.text} onPress={() => chooseSort(x.key)}
            right={sort === x.key ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null} />
        ))}
      </Sheet>
      <Sheet visible={!!open} onClose={() => setOpen(null)}>
        {!!open && (
          <>
            <Text numberOfLines={1} style={styles.sheetTitle}>{open.filename}</Text>
            <SheetItem icon="play" label={tr('Play')} onPress={() => { const i = list.indexOf(open); setOpen(null); play(i); }} />
            <SheetItem icon={isLater(open.id) ? 'bookmark' : 'bookmark-outline'}
              label={isLater(open.id) ? tr('Remove from Watch later') : tr('Watch later')}
              onPress={() => { const v = open; setOpen(null); toast(isLater(v.id) ? tr('Removed from Watch later') : tr('Saved to Watch later')); toggleLater(v.id); }} />
            {VIDEO_TOOLS_SUPPORTED && (
              <SheetItem icon="cut-outline" label={tr('Edit video')} onPress={() => { const v = open; setOpen(null); navigation.navigate('VideoEditor', { id: v.id }); }} />
            )}
            {EDITOR_SUPPORTED && (
              <SheetItem icon="musical-notes-outline" label={tr('Convert to audio')} onPress={() => {
                const v = open;
                setOpen(null);
                navigation.navigate('Editor', { source: { uri: v.uri, title: v.filename.replace(/\.[^.]+$/, '') } });
              }} />
            )}
            {!!deleteVideo && (
              <SheetItem icon="trash-outline" color={colors.danger} label={tr('Delete from phone')} onPress={() => {
                const v = open;
                setOpen(null);
                confirmAction(tr('Delete this video?'), tr('"{filename}" will be deleted from your phone. This can\'t be undone.', { filename: v.filename }), tr('Delete'), () => {
                  deleteVideo(v).then(() => toast('Deleted')).catch(() => toast(tr('Couldn\'t delete the video')));
                });
              }} />
            )}
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8 },
  h1: { flex: 1, color: colors.text, fontSize: 22, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  name: { color: colors.text, fontSize: 14, fontWeight: '600' },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, backgroundColor: colors.surfaceHigh, paddingHorizontal: 12, paddingVertical: 6 },
  sortText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  note: { color: colors.textMuted, textAlign: 'center', padding: 24 },
  sheetTitle: { color: colors.text, fontSize: 16, fontWeight: '800', paddingHorizontal: 20, paddingBottom: 8 },
});
