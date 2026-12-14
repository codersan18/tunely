import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, BackHandler } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useSelection } from '../context/SelectionContext';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import Sheet, { SheetItem } from './Sheet';
import NamePrompt from './NamePrompt';
import { toast } from '../utils/platform';
import { tr } from '../i18n';

// The bar shown while songs are selected: play them, queue them, add them to a playlist, like or
// hide them. ✕ (or the back button) stops selecting.
export default function SelectionBar() {
  const { selecting, count, tracks, clear } = useSelection();
  const { playTrack, playNext, addToQueue } = usePlayer();
  const { playlists, createPlaylist, addToPlaylist, isLiked, toggleLike } = useLibrary();
  const { hideSong } = useLocalMusic();
  const [picking, setPicking] = useState(false);
  const [naming, setNaming] = useState(false);

  useEffect(() => {
    if (!selecting) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { clear(); return true; });
    return () => sub.remove();
  }, [selecting, clear]);

  if (!selecting) return null;
  const songs = (n) => tr(n === 1 ? '{n} song' : '{n} songs', { n });
  const done = (msg) => { toast(msg); clear(); };

  const toPlaylist = (p) => {
    tracks.forEach((t) => addToPlaylist(p.id, t));
    setPicking(false);
    done(tr('Added {n} to {title}', { n: songs(count), title: p.title }));
  };
  const actions = [
    ['play', 'Play', () => { playTrack(tracks[0], tracks); clear(); }],
    ['play-forward-outline', tr('Next'), () => { [...tracks].reverse().forEach((t) => playNext(t)); done(tr('Playing {n} next', { n: songs(count) })); }],
    ['list-outline', 'Queue', () => { tracks.forEach((t) => addToQueue(t)); done(tr('Added {n} to the queue', { n: songs(count) })); }],
    ['add-circle-outline', 'Playlist', () => setPicking(true)],
    ['heart-outline', 'Like', () => { tracks.filter((t) => !isLiked(t.id)).forEach((t) => toggleLike(t)); done(tr('Liked {n}', { n: songs(count) })); }],
  ];
  const local = tracks.filter((t) => t.local);
  if (local.length) {
    actions.push(['eye-off-outline', tr('Hide'), () => { local.forEach((t) => hideSong(t.id)); done(tr('Hidden {n}. Show them again in Settings.', { n: songs(local.length) })); }]);
  }

  return (
    <View style={styles.bar}>
      <View style={styles.head}>
        <Pressable onPress={clear} hitSlop={10} accessibilityLabel={tr('Stop selecting')}>
          <Ionicons name="close" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.count}>{tr('{n} selected', { n: songs(count) })}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
        {actions.map(([icon, label, onPress]) => (
          <Pressable key={label} onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} accessibilityRole="button">
            <Ionicons name={icon} size={20} color={colors.accent} />
            <Text style={styles.actionText}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Sheet visible={picking && !naming} onClose={() => setPicking(false)}>
        <ScrollView>
          <SheetItem icon="add" label={tr("New playlist")} onPress={() => setNaming(true)} />
          {playlists.map((p) => (
            <SheetItem key={p.id} icon="musical-notes-outline" label={`${p.title}  ·  ${p.tracks.length}`} onPress={() => toPlaylist(p)} />
          ))}
        </ScrollView>
      </Sheet>
      <NamePrompt
        visible={naming}
        title={tr("New playlist")}
        onCancel={() => setNaming(false)}
        onConfirm={(name) => { setNaming(false); const p = createPlaylist(name); toPlaylist(p); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surfaceHigh, borderTopLeftRadius: 12, borderTopRightRadius: 12, paddingTop: 8, paddingBottom: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  count: { color: colors.text, fontWeight: '800', fontSize: 15 },
  actions: { gap: 6, paddingHorizontal: 10, paddingTop: 6 },
  action: { alignItems: 'center', gap: 2, paddingHorizontal: 12, paddingVertical: 4 },
  actionText: { color: colors.text, fontSize: 12, fontWeight: '700' },
});
