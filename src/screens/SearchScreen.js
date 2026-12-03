import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLocalMusic, PLACE } from '../context/LocalMusicContext';
import TrackRow from '../components/TrackRow';
import Cover from '../components/Cover';

// Searches the songs saved on the phone (works offline). With nothing typed: their artists and folders.
const matches = (t, s) => [t.title, t.artist, t.album, t.folder].some((f) => f && f.toLowerCase().includes(s));

function GroupRow({ item, icon, round, kind, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
      <Cover uri={item.artwork} seed={item.name} size={52} round={round} icon={icon} style={!round && { borderRadius: 4 }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={styles.itemTitle}>{item.name}</Text>
        <Text numberOfLines={1} style={styles.itemSub}>{[kind, item.artist, `${item.count} ${item.count === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
    </Pressable>
  );
}

export default function SearchScreen({ navigation }) {
  const { tracks, groups } = useLocalMusic();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const results = useMemo(() => (q ? tracks.filter((t) => matches(t, q)) : []), [tracks, q]);
  const artistHits = useMemo(() => (q ? groups.artists.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 5) : []), [groups, q]);
  const albumHits = useMemo(() => (q ? groups.albums.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 5) : []), [groups, q]);

  const open = (kind, name) => navigation.navigate('Playlist', { playlistId: `device:${kind}:${name}` });

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Text style={styles.h1}>Search</Text>
      <View style={styles.inputWrap}>
        <Ionicons name="search" size={20} color="#222" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Songs, artists, albums or folders"
          placeholderTextColor="#555"
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Ionicons name="close" size={20} color="#222" />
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
              {groups.artists.length > 0 && <Text style={styles.h2}>Artists</Text>}
              {groups.artists.slice(0, 8).map((a) => (
                <GroupRow key={a.name} item={a} icon="person" round kind="Artist" onPress={() => open('artist', a.name)} />
              ))}
              {groups.folders.length > 0 && <Text style={styles.h2}>Folders</Text>}
            </View>
          )}
          ListEmptyComponent={!groups.artists.length && <Text style={styles.empty}>{`Songs saved ${PLACE.where} show up here.`}</Text>}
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
          ListHeaderComponent={(artistHits.length > 0 || albumHits.length > 0) && (
            <View style={{ marginBottom: 8 }}>
              {albumHits.map((a) => <GroupRow key={`al-${a.name}`} item={a} icon="disc" kind="Album" onPress={() => open('album', a.name)} />)}
              {artistHits.map((a) => <GroupRow key={`ar-${a.name}`} item={a} icon="person" round kind="Artist" onPress={() => open('artist', a.name)} />)}
            </View>
          )}
          ListEmptyComponent={!artistHits.length && !albumHits.length && <Text style={styles.empty}>No songs match &quot;{query.trim()}&quot;.</Text>}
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
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 16, borderRadius: 6, paddingHorizontal: 12, gap: 8, height: 46 },
  input: { flex: 1, fontSize: 15, color: '#111' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  itemSub: { color: colors.textMuted, fontSize: 13, marginTop: 3 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
});
