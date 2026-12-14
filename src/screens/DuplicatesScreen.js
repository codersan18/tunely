import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, formatTime } from '../theme';
import Cover from '../components/Cover';
import { useLocalMusic } from '../context/LocalMusicContext';
import { usePlayer } from '../context/PlayerContext';
import { findDuplicates } from '../utils/duplicates';
import { toast, confirmAction } from '../utils/platform';
import { tr } from '../i18n';

// Library → Duplicate songs: songs saved on the phone more than once. Play a copy to check it,
// then hide or delete the copies you don't need.

function Copy({ track, onPlay, onHide, onDelete }) {
  return (
    <View style={styles.copy}>
      <Pressable onPress={onPlay} style={styles.copyMain} accessibilityLabel={tr('Play {title} from {folder}', { title: track.title, folder: track.folder })}>
        <Cover uri={track.artwork} seed={track.title} style={styles.art} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.title}>{track.title}</Text>
          <Text numberOfLines={1} style={styles.sub}>{[track.folder, formatTime(track.duration), track.artist].filter(Boolean).join(' · ')}</Text>
        </View>
      </Pressable>
      <Pressable onPress={onHide} hitSlop={8} style={styles.tool} accessibilityLabel={tr('Hide this copy')}>
        <Ionicons name="eye-off-outline" size={21} color={colors.textMuted} />
      </Pressable>
      {!!onDelete && (
        <Pressable onPress={onDelete} hitSlop={8} style={styles.tool} accessibilityLabel={tr('Delete this copy')}>
          <Ionicons name="trash-outline" size={21} color={colors.danger} />
        </Pressable>
      )}
    </View>
  );
}

export default function DuplicatesScreen({ navigation }) {
  const { tracks, hideSong, deleteSong } = useLocalMusic();
  const { playTrack } = usePlayer();
  const groups = useMemo(() => findDuplicates(tracks), [tracks]);
  const extra = groups.reduce((n, g) => n + g.length - 1, 0);

  const remove = (t) => confirmAction(
    tr('Delete this copy?'),
    tr('"{title}" in {folder} will be deleted from your phone. This can\'t be undone.', { title: t.title, folder: t.folder }),
    tr('Delete'),
    () => deleteSong(t).then(() => toast('Deleted')).catch(() => toast(tr('Couldn\'t delete the song'))),
  );

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.h1}>{tr('Duplicate songs')}</Text>
      </View>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.map((t) => t.id).join('|')}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        ListHeaderComponent={!!groups.length && (
          <Text style={styles.intro}>
            {`${tr(groups.length === 1 ? '{n} song is saved more than once' : '{n} songs are saved more than once', { n: groups.length })} (${tr(extra === 1 ? '{n} extra copy' : '{n} extra copies', { n: extra })}). `}
            {tr('Tap a copy to play it. Hide')} <Ionicons name="eye-off-outline" size={13} color={colors.textMuted} /> {tr('keeps the file but takes it off your lists')}
            {deleteSong ? tr('; delete removes the file from your phone.') : '.'}
          </Text>
        )}
        ListEmptyComponent={(
          <View style={styles.emptyBox}>
            <Ionicons name="checkmark-circle-outline" size={48} color={colors.accent} />
            <Text style={styles.empty}>{tr('No duplicates. Every song is saved only once.')}</Text>
          </View>
        )}
        renderItem={({ item: group }) => (
          <View style={styles.group}>
            {group.map((t) => (
              <Copy
                key={t.id}
                track={t}
                onPlay={() => playTrack(t, group)}
                onHide={() => { hideSong(t.id); toast(tr('Hidden. Show it again in Settings → Hidden songs.')); }}
                onDelete={deleteSong ? () => remove(t) : null}
              />
            ))}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  intro: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  group: { backgroundColor: colors.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 10 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  copyMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 44, height: 44, borderRadius: 4, backgroundColor: colors.surfaceHigh },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  tool: { padding: 8 },
  emptyBox: { alignItems: 'center', marginTop: 60, gap: 12, paddingHorizontal: 24 },
  empty: { color: colors.textMuted, textAlign: 'center' },
});
