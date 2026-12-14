import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useCatalog, hasArtist } from '../context/CatalogContext';
import Cover from '../components/Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { useLocalMusic, PLACE } from '../context/LocalMusicContext';
import TrackRow from '../components/TrackRow';
import NamePrompt from '../components/NamePrompt';
import Sheet, { SheetItem } from '../components/Sheet';
import ShuffleButton from '../components/ShuffleButton';
import { confirmAction, toast } from '../utils/platform';
import { exportM3u } from '../utils/m3u';
import EmptyState from '../components/EmptyState';
import { SMART_LISTS } from '../utils/smartLists';
import { playInfo, monthPlays, artistTotals, onStatsChange } from '../utils/stats';
import { dailyMixes } from '../utils/dailyMixes';
import { weeklyListeners } from '../utils/listeners';
import { tr } from '../i18n';

const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export default function PlaylistScreen({ route, navigation }) {
  const { playlistId } = route.params;
  const { playTrack, currentTrack, isPlaying, togglePlay, shuffleMode } = usePlayer();
  const {
    liked, playlists, downloadedTracks, downloadedBytes, deletePlaylist, renamePlaylist,
    isDownloaded, isDownloading, downloadMany, removeDownload,
    recent,
  } = useLibrary();
  const { songs, artists, albums, popular, status } = useCatalog();
  const local = useLocalMusic();
  // Play counts, for the "Never played" smart playlist.
  const smartDef = SMART_LISTS.find((x) => playlistId === `device:smart:${x.key}`);
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    if (!smartDef?.needsCounts) return undefined;
    let alive = true;
    const load = () => playInfo().then((c) => { if (alive) setCounts(c); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [smartDef?.needsCounts]);
  // "On repeat": this month's plays.
  const [month, setMonth] = useState(null);
  useEffect(() => {
    if (!smartDef?.needsMonth) return undefined;
    let alive = true;
    const load = () => monthPlays().then((m) => { if (alive) setMonth(m); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [smartDef?.needsMonth]);
  // "Popular on VibeRoom": listeners this week for the phone's songs (needs internet).
  const [popularNow, setPopularNow] = useState(null); // null loading | Map | 'offline'
  const phoneSongs = local.groups.byCategory.songs;
  useEffect(() => {
    if (!smartDef?.needsPopular || !phoneSongs.length) return undefined;
    let alive = true;
    weeklyListeners(phoneSongs).then((m) => { if (alive) setPopularNow(m); }).catch(() => { if (alive) setPopularNow('offline'); });
    return () => { alive = false; };
  }, [smartDef?.needsPopular, phoneSongs]);
  // Today's mixes (Home → Made for you): device:mix:<key>
  const mixKey = playlistId.startsWith('device:mix:') ? playlistId.slice('device:mix:'.length) : null;
  const [mixes, setMixes] = useState(null);
  useEffect(() => {
    if (!mixKey || !phoneSongs.length) return undefined;
    let alive = true;
    dailyMixes(phoneSongs, liked).then((m) => { if (alive) setMixes(m); }).catch(() => { if (alive) setMixes([]); });
    return () => { alive = false; };
  }, [mixKey, phoneSongs, liked]);
  // An artist on the phone: how long you've listened to them.
  const artistName = playlistId.startsWith('device:artist:') ? playlistId.slice('device:artist:'.length) : null;
  const [artistTime, setArtistTime] = useState(null);
  useEffect(() => {
    if (!artistName) return undefined;
    let alive = true;
    const load = () => artistTotals(artistName).then((t) => { if (alive) setArtistTime(t); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [artistName]);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const isUser = playlistId.startsWith('u-');

  const playlist = useMemo(() => {
    if (playlistId === 'liked') {
      return { id: 'liked', title: tr('Liked Songs'), description: tr('Songs you have liked'), color: '#4B2BD6', icon: 'heart', tracks: liked };
    }
    if (playlistId === 'downloads') {
      return {
        id: 'downloads', title: tr('Downloaded'), color: colors.accentDark, icon: 'arrow-down', tracks: downloadedTracks,
        description: tr('Plays without internet · {x} used', { x: formatMB(downloadedBytes) }),
      };
    }
    if (playlistId === 'device') {
      return {
        id: 'device', title: PLACE.title, color: '#5C3A1F', icon: PLACE.icon, tracks: local.tracks,
        description: tr('Songs saved {where} · play without internet', { where: tr(PLACE.where) }),
      };
    }
    if (mixKey) {
      const m = mixes?.find((x) => x.key === mixKey);
      return {
        id: playlistId, title: m?.title || tr('Mix of the day'), color: m?.colors[0] || '#5B2BD6', icon: 'shuffle', artwork: m?.artwork?.[0],
        description: m ? `${m.description} · ${tr('A new mix every day')}` : '', tracks: m?.tracks || [],
      };
    }
    // A playlist that fills itself (utils/smartLists.js): device:smart:<key>
    if (smartDef) {
      const waiting = (smartDef.needsCounts && !counts) || (smartDef.needsMonth && !month) || (smartDef.needsPopular && !(popularNow instanceof Map));
      const tracks = waiting ? [] : smartDef.pick(local.groups.byCategory.songs, { info: counts, recent, month, popular: popularNow });
      return {
        id: playlistId, title: smartDef.title, description: `${smartDef.description} · ${tr(tracks.length === 1 ? '{n} song' : '{n} songs', { n: tracks.length })}`,
        color: smartDef.color, icon: smartDef.icon, tracks,
      };
    }
    // An artist, album or folder of songs on the phone: device:<artist|album|folder>:<name>
    const dev = playlistId.match(/^device:(artist|album|folder):(.*)$/);
    if (dev) {
      const [, kind, name] = dev;
      const key = name.toLowerCase();
      const songsOnly = local.groups.byCategory.songs;
      const tracks = kind === 'folder'
        ? local.tracks.filter((t) => t.folder.toLowerCase() === key)
        : kind === 'album'
          ? songsOnly.filter((t) => t.album.toLowerCase() === key)
          : songsOnly.filter((t) => t.artist.split(/\s*,\s*/).some((a) => a.toLowerCase() === key));
      const look = { artist: ['Artist', 'person', '#4A2A5C'], album: ['Album', 'disc', '#5C3A1F'], folder: ['Folder', 'folder', '#1F4D5C'] }[kind];
      const mins = kind === 'artist' && artistTime?.seconds >= 60 ? Math.round(artistTime.seconds / 60) : 0;
      const listened = mins ? ` · you've listened ${mins >= 120 ? `${Math.round(mins / 60)} hours` : `${mins} min`}` : '';
      return {
        id: playlistId, title: name, description: `${look[0]} · on this phone${listened}`, color: look[2], icon: look[1],
        round: kind === 'artist', artwork: tracks[0]?.artwork, tracks,
      };
    }
    if (isUser) {
      const p = playlists.find((x) => x.id === playlistId);
      return p && { ...p, description: tr('Your playlist'), color: '#3A3A46', artwork: p.tracks[0]?.artwork, icon: 'musical-notes' };
    }
    if (playlistId === 'popular') {
      return {
        id: 'popular', title: tr('Popular this week'), color: '#7A2E3B', icon: 'flame', tracks: popular,
        description: tr('Most played by everyone on VibeRoom in the last 7 days'),
      };
    }
    if (playlistId === 'all') {
      return { id: 'all', title: tr('All songs'), description: tr('Everything in the VibeRoom library'), color: '#2A5C3B', icon: 'musical-notes', tracks: songs };
    }
    if (playlistId.startsWith('artist:')) {
      const name = playlistId.slice('artist:'.length);
      const artist = artists.find((x) => x.name.toLowerCase() === name.toLowerCase());
      return {
        id: playlistId, title: name, description: tr('Artist'), color: '#4A2A5C', icon: 'person', round: true,
        artwork: artist?.artwork, tracks: songs.filter((t) => hasArtist(t, name)),
      };
    }
    if (playlistId.startsWith('album:')) {
      const name = playlistId.slice('album:'.length);
      const album = albums.find((x) => x.name.toLowerCase() === name.toLowerCase());
      // Oldest upload first, which is usually track order when an album is uploaded in one go.
      const tracks = songs.filter((t) => t.album && t.album.toLowerCase() === name.toLowerCase())
        .sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? -1 : 1));
      return {
        id: playlistId, title: album?.name || name, color: '#5C3A1F', icon: 'disc',
        description: ['Album', album?.artist].filter(Boolean).join(' · '),
        artwork: album?.artwork, tracks,
      };
    }
    if (playlistId.startsWith('genre:')) {
      const name = playlistId.slice('genre:'.length);
      return {
        id: playlistId, title: name, description: tr('Genre'), color: '#1F4D5C', icon: 'musical-notes',
        tracks: songs.filter((t) => t.genre && t.genre.toLowerCase() === name.toLowerCase()),
      };
    }
    return null;
  }, [playlistId, isUser, songs, artists, albums, popular, liked, playlists, downloadedTracks, downloadedBytes, local.tracks, local.groups, smartDef, counts, recent, month, popularNow, artistTime, mixKey, mixes]);

  if (!playlist) {
    // e.g. the playlist was just deleted
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  const list = playlist.tracks;
  const playingThis = isPlaying && list.some((t) => t.id === currentTrack?.id);
  const online = list.filter((t) => !t.local); // songs on the phone don't need downloading
  const allDownloaded = online.length > 0 && online.every((t) => isDownloaded(t.id));
  const anyDownloading = online.some((t) => isDownloading(t.id));
  const isDevice = playlistId === 'device' || playlistId.startsWith('device:');

  const onPlay = () => {
    if (!list.length) return;
    if (list.some((t) => t.id === currentTrack?.id)) togglePlay();
    else playTrack(shuffleMode !== 'off' ? list[Math.floor(Math.random() * list.length)] : list[0], list);
  };

  const onDownloadAll = () => {
    if (anyDownloading || !online.length) return;
    if (allDownloaded) {
      confirmAction(tr('Remove downloads?'), tr('These songs will no longer play offline.'), tr('Remove'),
        () => online.forEach((t) => removeDownload(t.id)));
    } else {
      downloadMany(online.filter((t) => !isDownloaded(t.id)));
    }
  };

  const onDelete = () => {
    setMenu(false);
    confirmAction(tr('Delete playlist?'), tr('"{playlist}" will be removed from your library.', { playlist: playlist.title }), tr('Delete'),
      () => { navigation.goBack(); deletePlaylist(playlist.id); });
  };

  const header = (
    <View>
      <View style={styles.artWrap}>
        {playlist.artwork ? (
          <Cover uri={playlist.artwork} seed={playlist.title} icon={playlist.icon} style={[styles.art, playlist.round && { borderRadius: 115 }]} />
        ) : (
          <LinearGradient colors={[playlist.color, colors.accentLight]} style={[styles.art, styles.center]}>
            <Ionicons name={playlist.icon || 'musical-notes'} size={72} color="#fff" />
          </LinearGradient>
        )}
      </View>
      <Text style={styles.title}>{playlist.title}</Text>
      {!!playlist.description && <Text numberOfLines={2} style={styles.desc}>{playlist.description}</Text>}
      <Text style={styles.count}>
        {tr(list.length === 1 ? '{n} song' : '{n} songs', { n: list.length })}
      </Text>
      <View style={styles.actions}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
          {playlistId !== 'downloads' && !isDevice && (
            <Pressable onPress={onDownloadAll} hitSlop={8}>
              {anyDownloading ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <Ionicons
                  name={allDownloaded ? 'arrow-down-circle' : 'arrow-down-circle-outline'}
                  size={30}
                  color={allDownloaded ? colors.accent : colors.textMuted}
                />
              )}
            </Pressable>
          )}
          {isUser && (
            <Pressable onPress={() => setMenu(true)} hitSlop={8}>
              <Ionicons name="ellipsis-horizontal" size={28} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <ShuffleButton size={28} idleColor={colors.textMuted} />
          <Pressable onPress={onPlay} style={styles.playBtn}>
            <Ionicons name={playingThis ? 'pause' : 'play'} size={28} color={colors.onAccent} style={!playingThis && { marginLeft: 3 }} />
          </Pressable>
        </View>
      </View>
    </View>
  );

  const emptyText = smartDef?.needsPopular && popularNow === 'offline'
    ? tr('Couldn\'t reach VibeRoom. Check your internet and open this again.')
    : smartDef?.needsPopular && !(popularNow instanceof Map)
      ? tr('Asking VibeRoom what people are playing…')
      : smartDef?.key === 'popular'
        ? tr('None of your songs were played by others this week yet.')
        : ({
          liked: tr('Tap the heart on any song to add it here.'),
          downloads: tr('Download songs or playlists to listen without internet.'),
          all: status === 'loading' ? tr('Loading songs...') : tr('No songs in the library yet.'),
        }[playlistId] || (playlistId.includes(':')
          ? tr('No songs here yet.')
          : tr('Add songs from any song\'s ••• menu → "Add to playlist".')));

  // "On this phone" before the list is ready: ask for access, or say what's happening.
  const deviceEmpty = (() => {
    if (!isDevice) return null;
    if (local.status === 'checking' || local.status === 'loading') {
      return (
        <View style={styles.deviceBox}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.empty}>{tr('Looking for songs {where}…', { where: tr(PLACE.where) })}</Text>
        </View>
      );
    }
    if (local.status === 'needs-permission' || local.status === 'denied') {
      const denied = local.status === 'denied';
      return (
        <View style={styles.deviceBox}>
          <Text style={styles.empty}>
            {denied ? PLACE.denied : PLACE.intro}
          </Text>
          <Pressable onPress={local.requestAccess} style={styles.allowBtn}>
            <Text style={styles.allowText}>{denied ? tr('Open settings') : PLACE.allow}</Text>
          </Pressable>
        </View>
      );
    }
    if (local.tracks.length) return null; // there are songs, just none in this list
    return <Text style={styles.empty}>{tr('No songs found {where}. Pull down to look again.', { where: tr(PLACE.where) })}</Text>;
  })();

  return (
    <LinearGradient colors={[playlist.color, colors.bg]} locations={[0, 0.45]} style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <Pressable onPress={() => navigation.goBack()} style={styles.back} hitSlop={10}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <FlatList
          data={list}
          keyExtractor={(t) => t.id}
          ListHeaderComponent={header}
          ListEmptyComponent={deviceEmpty || (
            <EmptyState
              icon={playlistId === 'liked' ? 'heart-outline' : playlistId === 'downloads' ? 'arrow-down-circle-outline' : smartDef ? 'sparkles-outline' : 'musical-notes-outline'}
              title={playlistId === 'liked' ? tr('No liked songs yet') : smartDef ? tr('Nothing here yet') : tr('This playlist is empty')}
              text={emptyText}
              action={!smartDef && !playlistId.includes(':') && playlistId !== 'downloads' ? tr('Find songs') : null}
              onAction={() => navigation.navigate('Search')}
            />
          )}
          {...(isDevice && local.status === 'ready' ? { refreshing: false, onRefresh: local.rescan } : null)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          renderItem={({ item, index }) => <TrackRow track={item} list={list} index={index} playlistId={playlistId} />}
        />
      </SafeAreaView>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetItem icon="create-outline" label={tr("Rename playlist")} onPress={() => { setMenu(false); setRenaming(true); }} />
        {!!playlist?.tracks?.length && (
          <SheetItem icon="share-outline" label={tr("Export as .m3u file")} onPress={() => {
            setMenu(false);
            exportM3u(playlist.title, playlist.tracks)
              .then((name) => { if (name) toast(tr('Saved {name}', { name })); })
              .catch(() => toast(tr('Couldn\'t save the playlist. Try another folder.')));
          }} />
        )}
        <SheetItem icon="trash-outline" color={colors.danger} label={tr("Delete playlist")} onPress={onDelete} />
      </Sheet>
      <NamePrompt
        visible={renaming}
        title={tr("Rename playlist")}
        confirmLabel={tr('Save')}
        initialValue={playlist.title}
        onCancel={() => setRenaming(false)}
        onConfirm={(name) => { if (name.trim()) renamePlaylist(playlist.id, name.trim()); setRenaming(false); }}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  back: { paddingHorizontal: 12, paddingVertical: 6 },
  artWrap: { alignItems: 'center', marginTop: 4, marginBottom: 20, elevation: 12 },
  art: { width: 230, height: 230, borderRadius: 4 },
  center: { alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  desc: { color: colors.textMuted, fontSize: 13, marginTop: 6 },
  count: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 14 },
  playBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
  deviceBox: { alignItems: 'center', gap: 4, marginTop: 8 },
  allowBtn: { marginTop: 20, backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 28, paddingVertical: 12 },
  allowText: { color: colors.onAccent, fontWeight: '700', fontSize: 15 },
});
