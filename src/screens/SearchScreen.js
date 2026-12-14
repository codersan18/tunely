import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import EmptyState from '../components/EmptyState';
import { useLocalMusic, PLACE } from '../context/LocalMusicContext';
import TrackRow from '../components/TrackRow';
import Cover from '../components/Cover';
import VideoThumb, { videoTime } from '../components/VideoThumb';
import { useVideos } from '../context/VideosContext';
import { tr } from '../i18n';

// Searches the songs and videos saved on the phone (works offline). With nothing typed: the songs'
// artists and folders.
const matches = (t, s) => [t.title, t.artist, t.album, t.folder].some((f) => f && f.toLowerCase().includes(s));

function GroupRow({ item, icon, round, kind, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
      <Cover uri={item.artwork} seed={item.name} size={52} round={round} icon={icon} style={!round && { borderRadius: 4 }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={styles.itemTitle}>{item.name}</Text>
        <Text numberOfLines={1} style={styles.itemSub}>{[tr(kind), item.artist, tr(item.count === 1 ? '{n} song' : '{n} songs', { n: item.count })].filter(Boolean).join(' · ')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
    </Pressable>
  );
}

function VideoRow({ video, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
      <VideoThumb video={video} width={92} height={52} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={styles.itemTitle}>{video.filename.replace(/\.[^.]+$/, '')}</Text>
        <Text numberOfLines={1} style={styles.itemSub}>{['Video', video.folder, video.duration ? videoTime(video.duration) : ''].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

export default function SearchScreen({ navigation }) {
  const { tracks, groups } = useLocalMusic();
  const { supported: videosSupported, videos, start: startVideos } = useVideos();
  useEffect(() => { if (videosSupported) startVideos(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const results = useMemo(() => (q ? tracks.filter((t) => matches(t, q)) : []), [tracks, q]);
  const artistHits = useMemo(() => (q ? groups.artists.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 5) : []), [groups, q]);
  const videoHits = useMemo(() => (q && videos
    ? videos.filter((v) => v.filename.toLowerCase().includes(q) || v.folder.toLowerCase().includes(q)).slice(0, 30)
    : []), [videos, q]);
  const [allVideos, setAllVideos] = useState(false);
  useEffect(() => setAllVideos(false), [q]);
  const shownVideos = allVideos ? videoHits : videoHits.slice(0, 3);
  const playVideo = (i) => navigation.navigate('VideoPlayer', { ids: videoHits.map((v) => v.id), index: i });
  const albumHits = useMemo(() => (q ? groups.albums.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 5) : []), [groups, q]);

  const open = (kind, name) => navigation.navigate('Playlist', { playlistId: `device:${kind}:${name}` });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <Text style={styles.h1}>{tr("Search")}</Text>
      <View style={styles.inputWrap}>
        <Ionicons name="search" size={20} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tr("Songs, artists, albums, folders or videos")}
          placeholderTextColor={colors.textDim}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      {!q ? (
        <FlatList
          key="browse"
          data={groups.folders}
          keyExtractor={(g) => `f-${g.name}`}
          ListHeaderComponent={(
            <View>
              {groups.artists.length > 0 && <Text style={styles.h2}>{tr("Artists")}</Text>}
              {groups.artists.slice(0, 8).map((a) => (
                <GroupRow key={a.name} item={a} icon="person" round kind="Artist" onPress={() => open('artist', a.name)} />
              ))}
              {groups.folders.length > 0 && <Text style={styles.h2}>{tr("Folders")}</Text>}
            </View>
          )}
          ListEmptyComponent={!groups.artists.length && <EmptyState icon="search-outline" title={tr("Search your music")} text={tr('Songs, artists, albums and folders {where} show up here.', { where: tr(PLACE.where) })} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}
          renderItem={({ item }) => <GroupRow item={item} icon="folder" kind="Folder" onPress={() => open('folder', item.name)} />}
        />
      ) : (
        <FlatList
          key="results"
          data={results}
          keyExtractor={(t) => t.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}
          ListHeaderComponent={(artistHits.length > 0 || albumHits.length > 0 || videoHits.length > 0) && (
            <View style={{ marginBottom: 8 }}>
              {albumHits.map((a) => <GroupRow key={`al-${a.name}`} item={a} icon="disc" kind="Album" onPress={() => open('album', a.name)} />)}
              {artistHits.map((a) => <GroupRow key={`ar-${a.name}`} item={a} icon="person" round kind="Artist" onPress={() => open('artist', a.name)} />)}
              {videoHits.length > 0 && <Text style={styles.h2}>{tr("Videos")}</Text>}
              {shownVideos.map((v, i) => <VideoRow key={v.id} video={v} onPress={() => playVideo(i)} />)}
              {videoHits.length > 3 && !allVideos && (
                <Pressable onPress={() => setAllVideos(true)} hitSlop={6}>
                  <Text style={styles.more}>{tr('Show all {n}{n2} videos', { n: videoHits.length, n2: videoHits.length === 30 ? '+' : '' })}</Text>
                </Pressable>
              )}
              {videoHits.length > 0 && results.length > 0 && <Text style={styles.h2}>{tr("Songs")}</Text>}
            </View>
          )}
          ListEmptyComponent={!artistHits.length && !albumHits.length && !videoHits.length && <EmptyState icon="search-outline" title={tr("No matches")} text={tr('Nothing matches "{x}". Check the spelling or try fewer words.', { x: query.trim() })} />}
          renderItem={({ item }) => <TrackRow track={item} list={results} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  h2: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 8, marginBottom: 8 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceHigh, marginHorizontal: 16, borderRadius: 12, paddingHorizontal: 12, gap: 8, minHeight: 48 },
  input: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 15, color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  itemSub: { color: colors.textMuted, fontSize: 13, marginTop: 3 },
  more: { color: colors.accent, fontWeight: '700', paddingVertical: 8 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
});
