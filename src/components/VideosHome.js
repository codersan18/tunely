import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, TextInput, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import VideoThumb, { videoTime } from './VideoThumb';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useVideos } from '../context/VideosContext';
import { PLACE } from '../utils/videoSource';
import { VIDEO_TOOLS_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

// Home → Videos: a search box, "Continue watching" (videos stopped part-way), then the video
// folders (a folder icon each). Tapping a folder opens VideoFolder.
export default function VideosHome({ navigation }) {
  const { supported, access, videos, folders, loading, error, start, allow, refresh, pickFolder, continueWatching, watchLater } = useVideos();
  useEffect(() => { start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [query, setQuery] = useState('');
  const [resume, setResume] = useState([]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    continueWatching().then((r) => { if (alive) setResume(r); }).catch(() => {});
    return () => { alive = false; };
  }, [continueWatching]));
  const q = query.trim().toLowerCase();
  const results = useMemo(() => (q ? (videos || []).filter((v) => `${v.filename} ${v.folder}`.toLowerCase().includes(q)).slice(0, 100) : []), [videos, q]);
  const playList = (list, i) => navigation.navigate('VideoPlayer', { ids: list.map((v) => v.id), index: i });

  if (!supported) return <Text style={styles.note}>{tr('Videos aren\'t available here.')}</Text>;

  if (access !== 'granted') {
    return (
      <View style={styles.ask}>
        <Ionicons name="film-outline" size={44} color={colors.accent} />
        <Text style={styles.askText}>{access === 'denied' ? PLACE.denied : PLACE.intro}</Text>
        <Pressable onPress={allow} style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>{access === 'denied' ? tr('Open settings') : PLACE.allow}</Text>
        </Pressable>
      </View>
    );
  }

  if (videos === null || (loading && !videos?.length)) {
    return <View style={styles.ask}><ActivityIndicator color={colors.accent} size="large" /></View>;
  }

  return (
    <View>
      <View style={styles.bar}>
        <Text style={styles.count}>{tr('{n} video{n2} in {n3} folder{n4}', { n: videos.length, n2: videos.length === 1 ? '' : 's', n3: folders.length, n4: folders.length === 1 ? '' : 's' })}</Text>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {pickFolder && (
            <Pressable onPress={pickFolder} hitSlop={8} accessibilityLabel={tr('Choose another folder')}>
              <Ionicons name="folder-open-outline" size={20} color={colors.textMuted} />
            </Pressable>
          )}
          <Pressable onPress={refresh} hitSlop={8} accessibilityLabel={tr('Look for new videos')}>
            {loading ? <ActivityIndicator color={colors.textMuted} size="small" /> : <Ionicons name="refresh" size={20} color={colors.textMuted} />}
          </Pressable>
        </View>
      </View>
      {!!error && <Text style={styles.note}>{error}</Text>}
      {!videos.length && <Text style={styles.note}>{tr('No videos found.')}</Text>}
      {videos.length > 0 && (
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={tr('Search videos')} placeholderTextColor={colors.textDim}
            style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
          {!!query && <Pressable onPress={() => setQuery('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></Pressable>}
        </View>
      )}
      {!!q && (
        <>
          {!results.length && <Text style={styles.note}>{tr('No videos match "{x}".', { x: query.trim() })}</Text>}
          {results.map((v, i) => (
            <Pressable key={v.id} onPress={() => playList(results, i)} style={({ pressed }) => [styles.folder, pressed && { opacity: 0.6 }]}>
              <VideoThumb video={v} width={112} height={63} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={styles.folderName}>{v.filename}</Text>
                <Text style={styles.folderSub}>{[v.folder, v.duration ? videoTime(v.duration) : ''].filter(Boolean).join(' · ')}</Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
      {!q && VIDEO_TOOLS_SUPPORTED && videos.length > 0 && (
        <Pressable onPress={() => navigation.navigate('PickVideo')} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.7 }]}
          accessibilityRole="button" accessibilityLabel={tr('Video editor')}>
          <View style={styles.toolIcon}><Ionicons name="cut" size={20} color={colors.onAccent} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.folderName}>{tr('Video editor')}</Text>
            <Text style={styles.folderSub}>{tr('Trim, cut a part out, remove the sound, rotate')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
        </Pressable>
      )}
      {!q && resume.length > 0 && (
        <>
          <Text style={styles.h2}>{tr('Continue watching')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.resumeRow}>
            {resume.map(({ video, position }, i) => (
              <Pressable key={video.id} onPress={() => playList(resume.map((r) => r.video), i)} style={styles.resumeCard}
                accessibilityLabel={tr('Continue {filename}', { filename: video.filename })}>
                <VideoThumb video={video} width={160} height={90} progress={video.duration ? position / video.duration : 0} />
                <Text numberOfLines={1} style={styles.resumeName}>{video.filename}</Text>
                <Text style={styles.folderSub}>{video.duration ? tr('{x} left', { x: videoTime(Math.max(0, video.duration - position)) }) : videoTime(position)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
      {!q && watchLater.length > 0 && (
        <>
          <Text style={styles.h2}>{tr('Watch later')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.resumeRow}>
            {watchLater.map((video, i) => (
              <Pressable key={video.id} onPress={() => playList(watchLater, i)} style={styles.resumeCard}
                accessibilityLabel={tr('Play {filename}', { filename: video.filename })}>
                <VideoThumb video={video} width={160} height={90} />
                <Text numberOfLines={1} style={styles.resumeName}>{video.filename}</Text>
                <Text style={styles.folderSub}>{video.duration ? videoTime(video.duration) : video.folder}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
      {!q && (resume.length > 0 || watchLater.length > 0) && <Text style={styles.h2}>{tr('Folders')}</Text>}
      {!q && folders.map((f) => (
        <Pressable key={f.name} onPress={() => navigation.navigate('VideoFolder', { folder: f.name })}
          style={({ pressed }) => [styles.folder, pressed && { opacity: 0.6 }]} accessibilityRole="button">
          <View style={styles.folderIcon}>
            <Ionicons name="folder" size={40} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.folderName}>{f.name}</Text>
            <Text style={styles.folderSub}>{tr('{n} video{n2}', { n: f.videos.length, n2: f.videos.length === 1 ? '' : 's' })}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { alignItems: 'center', padding: 32, gap: 16 },
  askText: { color: colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  button: { backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12 },
  buttonText: { color: colors.onAccent, fontWeight: '800', fontSize: 15 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  count: { color: colors.textMuted, fontSize: 13 },
  note: { color: colors.textMuted, fontSize: 14, textAlign: 'center', padding: 24 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceHigh, borderRadius: 10, paddingHorizontal: 12, marginHorizontal: 16, marginBottom: 8 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  h2: { color: colors.text, fontSize: 18, fontWeight: '800', paddingHorizontal: 16, marginTop: 10, marginBottom: 8 },
  resumeRow: { gap: 12, paddingHorizontal: 16 },
  resumeCard: { width: 160 },
  resumeName: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginHorizontal: 16, marginTop: 4, marginBottom: 6 },
  toolIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  folderIcon: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  folderName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  folderSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
