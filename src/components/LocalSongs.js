import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, ActivityIndicator, ScrollView, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLocalMusic, CATEGORIES, PLACE, IMPORT_FOLDER } from '../context/LocalMusicContext';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { playCounts, onStatsChange } from '../utils/stats';
import { toast } from '../utils/platform';
import TrackRow from './TrackRow';
import EmptyState from './EmptyState';
import Cover from './Cover';
import Sheet, { SheetItem } from './Sheet';
import { tr } from '../i18n';
import { SkeletonRows } from './Motion';

// Songs saved on the phone: Songs, Recently played, Most played, WhatsApp audio, Others, and
// grouped by artist, album or folder. A search box, sorting, one-tap Play / Shuffle, and each
// artist / album / folder plays with its ▶ button (long-press it for Shuffle or Hide).
// Used by the Audio screen and by Home → Audio. `header` sits above everything and scrolls with it.

const GROUPS = [
  { key: 'artists', title: tr('Artists'), one: tr('Artist'), icon: 'person', round: true },
  { key: 'albums', title: tr('Albums'), one: tr('Album'), icon: 'disc' },
  { key: 'folders', title: tr('Folders'), one: tr('Folder'), icon: 'folder' },
];
const SPECIAL = [
  { key: 'recent', title: tr('Recently played') },
  { key: 'top', title: tr('Most played') },
];
const SORTS = [
  { key: 'added', label: tr("Recently added"), icon: 'time-outline' },
  { key: 'title', label: tr("Title (A–Z)"), icon: 'text-outline' },
  { key: 'artist', label: tr("Artist (A–Z)"), icon: 'person-outline' },
  { key: 'longest', label: tr("Longest first"), icon: 'hourglass-outline' },
  { key: 'shortest', label: tr("Shortest first"), icon: 'timer-outline' },
];
const SORT_KEY = 'viberoom:local-sort:v1';
const byText = (f) => (a, b) => (a[f] || '').localeCompare(b[f] || '', undefined, { sensitivity: 'base' });
const SORTERS = {
  added: (a, b) => (b.added || 0) - (a.added || 0),
  title: byText('title'),
  artist: (a, b) => byText('artist')(a, b) || byText('title')(a, b),
  longest: (a, b) => (b.duration || 0) - (a.duration || 0),
  shortest: (a, b) => (a.duration || 0) - (b.duration || 0),
};

const matches = (t, q) => `${t.title} ${t.artist} ${t.album} ${t.folder}`.toLowerCase().includes(q);
const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

export default function LocalSongs({ navigation, header = null, contentStyle }) {
  const local = useLocalMusic();
  const { recent } = useLibrary();
  const { playTrack, currentTrack, isPlaying, togglePlay, shuffleMode, toggleShuffle } = usePlayer();
  const [tab, setTab] = useState('songs');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('added');
  const [sortMenu, setSortMenu] = useState(false);
  const [groupMenu, setGroupMenu] = useState(null); // the artist / album / folder long-pressed
  const [adding, setAdding] = useState(null); // { done, total } while saving songs picked from Drive
  const stopAdding = useRef(false);
  const [counts, setCounts] = useState(() => new Map());
  const { byCategory } = local.groups;

  useEffect(() => { AsyncStorage.getItem(SORT_KEY).then((v) => { if (SORTERS[v]) setSort(v); }).catch(() => {}); }, []);
  const chooseSort = (v) => { setSort(v); setSortMenu(false); AsyncStorage.setItem(SORT_KEY, v).catch(() => {}); };

  // Play counts for "Most played", kept up to date while it's open.
  useEffect(() => {
    if (tab !== 'top') return undefined;
    let alive = true;
    const load = () => playCounts().then((c) => { if (alive) setCounts(c); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [tab]);

  const category = CATEGORIES.find((c) => c.key === tab);
  const special = SPECIAL.find((s) => s.key === tab);
  const group = GROUPS.find((g) => g.key === tab);
  const fromDrive = tab === 'drive'; // the songs added with the Drive button
  const songTab = !!(category || special || fromDrive);
  const sortable = !!(category || fromDrive);
  const q = query.trim().toLowerCase();

  const driveSongs = useMemo(() => (IMPORT_FOLDER ? local.tracks.filter((t) => t.folder === IMPORT_FOLDER) : []), [local.tracks]);
  const byId = useMemo(() => new Map(local.tracks.map((t) => [t.id, t])), [local.tracks]);
  const all = useMemo(() => {
    if (tab === 'recent') return recent.map((t) => byId.get(t.id)).filter(Boolean);
    if (tab === 'top') {
      return local.tracks.filter((t) => counts.get(t.id) > 0)
        .sort((a, b) => counts.get(b.id) - counts.get(a.id)).slice(0, 100);
    }
    if (fromDrive) return [...driveSongs].sort(SORTERS[sort]);
    if (!category) return [];
    return [...byCategory[tab]].sort(SORTERS[sort]);
  }, [tab, recent, byId, local.tracks, counts, category, byCategory, sort, fromDrive, driveSongs]);
  const list = useMemo(() => (q ? all.filter((t) => matches(t, q)) : all), [all, q]);
  const groups = useMemo(() => (group ? (q ? local.groups[tab].filter((g) => g.name.toLowerCase().includes(q)) : local.groups[tab]) : []),
    [group, local.groups, tab, q]);
  const playingThis = isPlaying && list.some((t) => t.id === currentTrack?.id);

  const onPlay = () => {
    if (!list.length) return;
    if (list.some((t) => t.id === currentTrack?.id)) togglePlay();
    else playTrack(shuffleMode !== 'off' ? pickRandom(list) : list[0], list);
  };
  // Shuffle play: turn shuffle on and start from a random song.
  const shufflePlay = (songs) => {
    if (!songs.length) return;
    if (shuffleMode === 'off') toggleShuffle();
    playTrack(pickRandom(songs), songs);
  };

  const kindOf = (t) => t.slice(0, -1); // artists → artist
  const openGroup = (name) => navigation.navigate('Playlist', { playlistId: `device:${kindOf(tab)}:${name}` });
  const playGroup = (name, shuffled) => {
    const songs = local.tracksOf(kindOf(tab), name);
    if (!songs.length) return;
    if (shuffled) shufflePlay(songs);
    else playTrack(shuffleMode !== 'off' ? pickRandom(songs) : songs[0], songs);
  };

  // Before the list: ask for access, or say what's happening.
  if (local.status !== 'ready') {
    const denied = local.status === 'denied';
    const asking = local.status === 'needs-permission' || denied;
    return (
      <ScrollView contentContainerStyle={[{ flexGrow: 1 }, contentStyle]}>
        {header}
        <View style={styles.center}>
          <LinearGradient colors={[colors.accentDark, colors.accent]} style={styles.bigIcon}>
            <Ionicons name="musical-notes" size={44} color="#fff" />
          </LinearGradient>
          {local.status === 'unsupported' ? (
            <Text style={styles.msg}>{tr('Songs saved on this device can\'t be played here.')}</Text>
          ) : asking ? (
            <>
              <Text style={styles.msg}>{denied ? PLACE.denied : PLACE.intro}</Text>
              <Pressable onPress={local.requestAccess} style={styles.allowBtn}>
                <Text style={styles.allowText}>{denied ? tr('Open settings') : PLACE.allow}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.msg}>{tr('Looking for songs {where}…', { where: tr(PLACE.where) })}</Text>
              <SkeletonRows rows={6} />
            </>
          )}
        </View>
      </ScrollView>
    );
  }

  const chips = [
    { key: 'songs', label: tr('Songs · {n}', { n: byCategory.songs.length }) },
    ...(driveSongs.length || fromDrive ? [{ key: 'drive', label: tr('From Drive · {n}', { n: driveSongs.length }) }] : []),
    ...SPECIAL.map((s) => ({ key: s.key, label: s.title })),
    ...CATEGORIES.filter((c) => c.key !== 'songs').map((c) => ({ key: c.key, label: `${tr(c.title)} · ${byCategory[c.key].length}` })),
    ...GROUPS.map((g) => ({ key: g.key, label: g.title })),
  ];
  const sortInfo = SORTS.find((s) => s.key === sort);

  // Add from Drive: Android's file picker lists Google Drive; picked songs are saved to Music/VibeRoom.
  // Tapping it again while songs are being added stops after the current one.
  const addFromDrive = async () => {
    if (!local.importFiles) return;
    if (adding) { stopAdding.current = true; setAdding((a) => a && { ...a, stopping: true }); return; }
    stopAdding.current = false;
    setAdding({ done: 0, total: 0 });
    try {
      const r = await local.importFiles({
        onProgress: (done, total) => setAdding((a) => a && { ...a, done, total }),
        cancelled: () => stopAdding.current,
      });
      if (r) {
        const parts = [];
        if (r.added) parts.push(tr(r.added === 1 ? 'Added {n} song to the VibeRoom folder' : 'Added {n} songs to the VibeRoom folder', { n: r.added }));
        if (r.skipped) parts.push(`${r.skipped} already added`);
        if (r.failed) parts.push(`${r.failed} couldn't be added`);
        if (r.cancelled) parts.push(`stopped, ${r.cancelled} not added`);
        toast(parts.join(' · ') || tr('Nothing added'));
      }
    } catch (e) {
      toast(e?.message || tr('Couldn\'t add the songs. Try again.'));
    } finally {
      setAdding(null);
    }
  };
  const addLabel = !adding ? 'Drive'
    : adding.stopping ? 'Stopping…'
      : adding.total > 1 ? tr('{x} of {total} · Stop', { x: Math.min(adding.done + 1, adding.total), total: adding.total }) : 'Adding…';

  const top = (
    <View>
      {header}
      <View style={styles.pad}>
        <View style={styles.searchRow}>
          <View style={[styles.search, { flex: 1 }]}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput value={query} onChangeText={setQuery} placeholder={tr(`Search songs ${PLACE.where}`)} placeholderTextColor={colors.textDim}
              style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
            {!!query && (
              <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel={tr('Clear search')}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </Pressable>
            )}
          </View>
          {!!local.importFiles && (
            <Pressable onPress={addFromDrive} disabled={!!adding?.stopping} style={styles.addBtn} accessibilityRole="button"
              accessibilityLabel={adding ? tr('Adding songs, {addLabel}. Tap to stop.', { addLabel }) : tr('Add songs from Google Drive or files')}>
              {adding ? <ActivityIndicator size="small" color={colors.text} /> : <Ionicons name="cloud-download-outline" size={18} color={colors.text} />}
              <Text style={styles.pillText}>{addLabel}</Text>
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map((c) => (
            <Pressable key={c.key} onPress={() => setTab(c.key)} style={[styles.chip, tab === c.key && styles.chipOn]}>
              <Text style={[styles.chipText, tab === c.key && { color: colors.onAccent }]}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {songTab && list.length > 0 && (
          <View style={styles.actions}>
            <Pressable onPress={() => shufflePlay(list)} style={styles.pillBtn} accessibilityRole="button" accessibilityLabel={tr('Shuffle play')}>
              <Ionicons name="shuffle" size={18} color={colors.text} />
              <Text style={styles.pillText}>{tr("Shuffle")}</Text>
            </Pressable>
            {sortable ? (
              <Pressable onPress={() => setSortMenu(true)} style={styles.pillBtn} accessibilityRole="button" accessibilityLabel={tr('Sort: {label}', { label: sortInfo.label })}>
                <Ionicons name="swap-vertical" size={16} color={colors.text} />
                <Text style={styles.pillText} numberOfLines={1}>{sortInfo.label}</Text>
              </Pressable>
            ) : (
              <Text style={styles.count}>{tr(list.length === 1 ? '{n} song' : '{n} songs', { n: list.length })}</Text>
            )}
            <View style={{ flex: 1 }} />
            <Pressable onPress={onPlay} style={styles.playBtn} accessibilityRole="button" accessibilityLabel={playingThis ? tr('Pause') : tr('Play all')}>
              <Ionicons name={playingThis ? 'pause' : 'play'} size={26} color={colors.onAccent} style={!playingThis && { marginLeft: 3 }} />
            </Pressable>
          </View>
        )}
        {group && groups.length > 0 && <Text style={styles.tip}>{tr('Tap ▶ to play · long-press for Shuffle{x}', { x: tab === 'folders' ? tr(' or Hide') : '' })}</Text>}
      </View>
    </View>
  );

  const empty = q ? tr('Nothing {where} matches "{x}".', { where: tr(PLACE.where), x: query.trim() }) : ({
    songs: tr('No songs found. Songs in Music, Download and other folders show up here{x}.', { x: local.importFiles ? tr(', and tap Drive to add songs from Google Drive') : '' }),
    drive: tr('Songs you add with the Drive button show up here.'),
    recent: tr('Songs you play show up here.'),
    top: tr('Your most played songs show up here once you have listened to a few.'),
    whatsapp: tr('No WhatsApp audio on this phone.'),
    others: tr('Recordings, call recordings, Telegram audio and podcasts show up here.'),
  }[tab] || (tab === 'albums' ? tr('Albums show up here when songs have an album name in their details.') : tr('Nothing here yet.')));

  const emptyView = (
    <EmptyState
      icon={q ? 'search-outline' : { recent: 'time-outline', top: 'trophy-outline', whatsapp: 'logo-whatsapp', drive: 'logo-google' }[tab] || 'musical-notes-outline'}
      title={q ? tr('No matches') : null}
      text={empty}
      action={!q && (tab === 'songs' || tab === 'others' || tab === 'whatsapp') ? tr('Look again') : null}
      onAction={() => local.rescan()}
    />
  );

  const menus = (
    <>
      <Sheet visible={sortMenu} onClose={() => setSortMenu(false)}>
        <Text style={styles.sheetTitle}>{tr("Sort by")}</Text>
        {SORTS.map((s) => (
          <SheetItem key={s.key} icon={s.icon} label={s.label} color={sort === s.key ? colors.accent : colors.text}
            onPress={() => chooseSort(s.key)} right={sort === s.key ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null} />
        ))}
      </Sheet>
      <Sheet visible={!!groupMenu} onClose={() => setGroupMenu(null)}>
        <Text style={styles.sheetTitle} numberOfLines={1}>{groupMenu}</Text>
        <SheetItem icon="play" label={tr("Play")} onPress={() => { playGroup(groupMenu); setGroupMenu(null); }} />
        <SheetItem icon="shuffle" label={tr("Shuffle")} onPress={() => { playGroup(groupMenu, true); setGroupMenu(null); }} />
        <SheetItem icon="list" label={tr("Open")} onPress={() => { openGroup(groupMenu); setGroupMenu(null); }} />
        {tab === 'folders' && (
          <SheetItem icon="eye-off-outline" label={tr("Hide this folder")} onPress={() => {
            local.hideFolder(groupMenu); toast(tr('Hidden "{groupMenu}". Show it again in Settings.', { groupMenu })); setGroupMenu(null);
          }} />
        )}
      </Sheet>
    </>
  );

  if (songTab) {
    return (
      <>
        <FlatList
          key={`tracks-${tab}`}
          data={list}
          keyExtractor={(t) => t.id}
          ListHeaderComponent={top}
          ListEmptyComponent={emptyView}
          contentContainerStyle={[styles.list, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshing={false}
          onRefresh={local.rescan}
          renderItem={({ item }) => <View style={styles.pad}><TrackRow track={item} list={list} /></View>}
        />
        {menus}
      </>
    );
  }
  return (
    <>
      <FlatList
        key="groups"
        data={groups}
        keyExtractor={(g) => g.name}
        ListHeaderComponent={top}
        ListEmptyComponent={emptyView}
        contentContainerStyle={[styles.list, contentStyle]}
        keyboardShouldPersistTaps="handled"
        refreshing={false}
        onRefresh={local.rescan}
        renderItem={({ item }) => (
          <Pressable onPress={() => openGroup(item.name)} onLongPress={() => setGroupMenu(item.name)}
            style={({ pressed }) => [styles.item, styles.pad, pressed && { opacity: 0.6 }]}>
            <Cover uri={item.artwork} seed={item.name} icon={group.icon} style={[styles.art, group.round && { borderRadius: 28 }]} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.title}>{item.name}</Text>
              <Text numberOfLines={1} style={styles.sub}>
                {[group.one, item.artist, tr(item.count === 1 ? '{n} song' : '{n} songs', { n: item.count })].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable onPress={() => playGroup(item.name)} onLongPress={() => playGroup(item.name, true)} hitSlop={8}
              accessibilityLabel={tr('Play {name}', { name: item.name })} style={styles.groupPlay}>
              <Ionicons name="play" size={18} color={colors.onAccent} style={{ marginLeft: 2 }} />
            </Pressable>
          </Pressable>
        )}
      />
      {menus}
    </>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 32, gap: 14 },
  bigIcon: { width: 96, height: 96, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  msg: { color: colors.textMuted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  allowBtn: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 28, paddingVertical: 12 },
  allowText: { color: colors.onAccent, fontWeight: '700', fontSize: 15 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceHigh, borderRadius: 10, paddingHorizontal: 12, marginTop: 4 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  chips: { gap: 8, paddingVertical: 10 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, backgroundColor: colors.surfaceHigh, paddingHorizontal: 12, marginTop: 4 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, borderRadius: 18, backgroundColor: colors.surfaceHigh, paddingHorizontal: 12, paddingVertical: 8 },
  pillText: { color: colors.text, fontWeight: '700', fontSize: 13, flexShrink: 1 },
  count: { color: colors.textMuted, fontSize: 13 },
  playBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tip: { color: colors.textDim, fontSize: 12, marginBottom: 4 },
  list: { paddingBottom: 32 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 56, height: 56, borderRadius: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  groupPlay: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
  sheetTitle: { color: colors.text, fontSize: 16, fontWeight: '800', paddingHorizontal: 20, paddingVertical: 8 },
});
