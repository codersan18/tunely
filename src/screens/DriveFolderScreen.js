import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { fetchFolder, toDriveTrack } from '../api/drive';
import { usePlayer } from '../context/PlayerContext';
import TrackRow from '../components/TrackRow';
import { tr } from '../i18n';

// One shared Google Drive folder (from DriveScreen): its subfolders, then its songs, streamed from Drive.
const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

export default function DriveFolderScreen({ navigation, route }) {
  const { id, rk, name } = route.params || {};
  const { playTrack, currentTrack, isPlaying, togglePlay, shuffleMode, toggleShuffle } = usePlayer();
  const [folder, setFolder] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchIt = useCallback((signal) => {
    fetchFolder({ id, rk }, signal)
      .then(setFolder)
      .catch((e) => { if (e?.name !== 'AbortError') setError(e?.message || tr('Couldn\'t open that folder.')); })
      .finally(() => setLoading(false));
  }, [id, rk]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchIt(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchIt]);
  const load = () => { setLoading(true); setError(''); fetchIt(); };

  const title = folder?.name || name || tr('Google Drive');
  const tracks = useMemo(() => (folder?.files || []).map((f) => toDriveTrack(f, title)), [folder, title]);
  const playingThis = isPlaying && tracks.some((t) => t.id === currentTrack?.id);
  const play = () => {
    if (!tracks.length) return;
    if (tracks.some((t) => t.id === currentTrack?.id)) togglePlay();
    else playTrack(shuffleMode !== 'off' ? pickRandom(tracks) : tracks[0], tracks);
  };
  const shuffle = () => {
    if (!tracks.length) return;
    if (shuffleMode === 'off') toggleShuffle();
    playTrack(pickRandom(tracks), tracks);
  };

  const top = (
    <View>
      {(folder?.folders || []).map((f) => (
        <Pressable key={f.id} onPress={() => navigation.push('DriveFolder', { id: f.id, rk: f.rk, name: f.name })}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          <View style={styles.folderIcon}><Ionicons name="folder" size={22} color={colors.accent} /></View>
          <Text numberOfLines={1} style={styles.rowTitle}>{f.name}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ))}
      {tracks.length > 0 && (
        <View style={styles.actions}>
          <Pressable onPress={shuffle} style={styles.pillBtn} accessibilityRole="button" accessibilityLabel={tr('Shuffle play')}>
            <Ionicons name="shuffle" size={18} color={colors.text} />
            <Text style={styles.pillText}>{tr('Shuffle')}</Text>
          </Pressable>
          <Text style={styles.count}>{tr(tracks.length === 1 ? '{n} song' : '{n} songs', { n: tracks.length })}</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={play} style={styles.playBtn} accessibilityRole="button" accessibilityLabel={playingThis ? tr('Pause') : tr('Play all')}>
            <Ionicons name={playingThis ? 'pause' : 'play'} size={26} color={colors.onAccent} style={!playingThis && { marginLeft: 3 }} />
          </Pressable>
        </View>
      )}
    </View>
  );

  let empty = null;
  if (loading) empty = <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;
  else if (error) {
    empty = (
      <View style={styles.center}>
        <Text style={styles.msg}>{error}</Text>
        <Pressable onPress={() => load()} style={styles.retry} accessibilityRole="button"><Text style={styles.retryText}>{tr('Try again')}</Text></Pressable>
      </View>
    );
  } else if (!folder?.folders?.length) empty = <Text style={styles.msg}>{tr('No songs in this folder.')}</Text>;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel={tr('Back')}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.h1}>{title}</Text>
      </View>
      <FlatList
        data={loading || error ? [] : tracks}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={loading || error ? null : top}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.list}
        refreshing={false}
        onRefresh={() => load()}
        renderItem={({ item }) => <TrackRow track={item} list={tracks} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800', flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 140 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  folderIcon: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, marginBottom: 6 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, backgroundColor: colors.surfaceHigh, paddingHorizontal: 12, paddingVertical: 8 },
  pillText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  count: { color: colors.textMuted, fontSize: 13 },
  playBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', marginTop: 40, gap: 14, paddingHorizontal: 24 },
  msg: { color: colors.textMuted, textAlign: 'center', fontSize: 14, marginTop: 32 },
  retry: { borderRadius: 20, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 18, paddingVertical: 8 },
  retryText: { color: colors.text, fontWeight: '700' },
});
