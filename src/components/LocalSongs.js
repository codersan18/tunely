import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, ActivityIndicator, ScrollView, TextInput } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLocalMusic, CATEGORIES, PLACE } from '../context/LocalMusicContext';
import { usePlayer } from '../context/PlayerContext';
import TrackRow from './TrackRow';
import Cover from './Cover';
import ShuffleButton from './ShuffleButton';

// Songs saved on the phone, in sections (Songs, WhatsApp audio, Others) and grouped by artist,
// album or folder, with a search box and one-tap Play / Shuffle. Used by the "On this phone"
// screen and by Home → Phone. `header` sits above everything (it scrolls with the list).

const GROUPS = [
  { key: 'artists', title: 'Artists', icon: 'person', round: true },
  { key: 'albums', title: 'Albums', icon: 'disc' },
  { key: 'folders', title: 'Folders', icon: 'folder' },
];

const matches = (t, q) => `${t.title} ${t.artist} ${t.album} ${t.folder}`.toLowerCase().includes(q);

export default function LocalSongs({ navigation, header = null, contentStyle }) {
  const local = useLocalMusic();
  const { playTrack, currentTrack, isPlaying, togglePlay, shuffleMode, toggleShuffle } = usePlayer();
  const [tab, setTab] = useState('songs');
  const [query, setQuery] = useState('');
  const { byCategory } = local.groups;

  const category = CATEGORIES.find((c) => c.key === tab);
  const group = GROUPS.find((g) => g.key === tab);
  const q = query.trim().toLowerCase();
  const all = category ? byCategory[tab] : [];
  const list = useMemo(() => (q ? all.filter((t) => matches(t, q)) : all), [all, q]);
  const groups = useMemo(() => (group ? (q ? local.groups[tab].filter((g) => g.name.toLowerCase().includes(q)) : local.groups[tab]) : []),
    [group, local.groups, tab, q]);
  const playingThis = isPlaying && list.some((t) => t.id === currentTrack?.id);

  const onPlay = () => {
    if (!list.length) return;
    if (list.some((t) => t.id === currentTrack?.id)) togglePlay();
    else playTrack(shuffleMode !== 'off' ? list[Math.floor(Math.random() * list.length)] : list[0], list);
  };
  // Shuffle play: turn shuffle on and start from a random song.
  const onShufflePlay = () => {
    if (!list.length) return;
    if (shuffleMode === 'off') toggleShuffle();
    playTrack(list[Math.floor(Math.random() * list.length)], list);
  };

  const openGroup = (name) => navigation.navigate('Playlist', { playlistId: `device:${tab.slice(0, -1)}:${name}` });

  // Before the list: ask for access, or say what's happening.
  if (local.status !== 'ready') {
    const denied = local.status === 'denied';
    const asking = local.status === 'needs-permission' || denied;
    return (
      <ScrollView contentContainerStyle={[{ flexGrow: 1 }, contentStyle]}>
        {header}
        <View style={styles.center}>
          <LinearGradient colors={[colors.accentDark, colors.accent]} style={styles.bigIcon}>
            <Ionicons name={PLACE.icon} size={44} color="#fff" />
          </LinearGradient>
          {local.status === 'unsupported' ? (
            <Text style={styles.msg}>{"Songs saved on this device can't be played here."}</Text>
          ) : asking ? (
            <>
              <Text style={styles.msg}>{denied ? PLACE.denied : PLACE.intro}</Text>
              <Pressable onPress={local.requestAccess} style={styles.allowBtn}>
                <Text style={styles.allowText}>{denied ? 'Open settings' : PLACE.allow}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.msg}>Looking for songs {PLACE.where}…</Text>
            </>
          )}
        </View>
      </ScrollView>
    );
  }

  const chips = [
    ...CATEGORIES.map((c) => ({ key: c.key, label: `${c.title} · ${byCategory[c.key].length}` })),
    ...GROUPS.map((g) => ({ key: g.key, label: g.title })),
  ];

  const top = (
    <View>
      {header}
      <View style={styles.pad}>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={`Search songs ${PLACE.where}`} placeholderTextColor={colors.textDim}
            style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map((c) => (
            <Pressable key={c.key} onPress={() => setTab(c.key)} style={[styles.chip, tab === c.key && styles.chipOn]}>
              <Text style={[styles.chipText, tab === c.key && { color: colors.bg }]}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {category && list.length > 0 && (
          <View style={styles.actions}>
            <Pressable onPress={onShufflePlay} style={styles.shuffleBtn} accessibilityRole="button" accessibilityLabel="Shuffle play">
              <Ionicons name="shuffle" size={18} color={colors.text} />
              <Text style={styles.shuffleText}>Shuffle</Text>
            </Pressable>
            <Text style={styles.count}>{`${list.length} ${list.length === 1 ? 'song' : 'songs'}`}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
              <ShuffleButton size={24} idleColor={colors.textMuted} />
              <Pressable onPress={onPlay} style={styles.playBtn} accessibilityRole="button" accessibilityLabel={playingThis ? 'Pause' : 'Play all'}>
                <Ionicons name={playingThis ? 'pause' : 'play'} size={26} color={colors.bg} style={!playingThis && { marginLeft: 3 }} />
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </View>
  );

  const empty = q ? `Nothing ${PLACE.where} matches "${query.trim()}".` : ({
    songs: 'No songs found. Songs in Music, Download and other folders show up here.',
    whatsapp: 'No WhatsApp audio on this phone.',
    others: 'Recordings, call recordings, Telegram audio and podcasts show up here.',
  }[tab] || (tab === 'albums' ? 'Albums show up here when songs have an album name in their details.' : 'Nothing here yet.'));

  if (category) {
    return (
      <FlatList
        key="tracks"
        data={list}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={top}
        ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
        contentContainerStyle={[styles.list, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshing={false}
        onRefresh={local.rescan}
        renderItem={({ item }) => <View style={styles.pad}><TrackRow track={item} list={list} /></View>}
      />
    );
  }
  return (
    <FlatList
      key="groups"
      data={groups}
      keyExtractor={(g) => g.name}
      ListHeaderComponent={top}
      ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
      contentContainerStyle={[styles.list, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshing={false}
      onRefresh={local.rescan}
      renderItem={({ item }) => (
        <Pressable onPress={() => openGroup(item.name)} style={({ pressed }) => [styles.item, styles.pad, pressed && { opacity: 0.6 }]}>
          <Cover uri={item.artwork} seed={item.name} icon={group.icon} style={[styles.art, group.round && { borderRadius: 28 }]} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.title}>{item.name}</Text>
            <Text numberOfLines={1} style={styles.sub}>
              {[group.title.slice(0, -1), item.artist, `${item.count} ${item.count === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 32, gap: 14 },
  bigIcon: { width: 96, height: 96, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  msg: { color: colors.textMuted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  allowBtn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 28, paddingVertical: 12 },
  allowText: { color: colors.bg, fontWeight: '700', fontSize: 15 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceHigh, borderRadius: 10, paddingHorizontal: 12, marginTop: 4 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  chips: { gap: 8, paddingVertical: 12 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  shuffleBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, backgroundColor: colors.surfaceHigh, paddingHorizontal: 14, paddingVertical: 8 },
  shuffleText: { color: colors.text, fontWeight: '700', fontSize: 13 },
  count: { flex: 1, color: colors.textMuted, fontSize: 13 },
  playBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 32 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 56, height: 56, borderRadius: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
});
