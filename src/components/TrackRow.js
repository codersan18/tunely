import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from './Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import TrackOptions from './TrackOptions';
import { useListeners, listenersLabel } from '../utils/listeners';
import { useSelection } from '../context/SelectionContext';
import { tap, select } from '../utils/haptics';
import { tr } from '../i18n';

export default function TrackRow({ track, list, index, playlistId }) {
  const { playTrack, currentTrack, isPlaying } = usePlayer();
  const { isLiked, toggleLike, isDownloaded } = useLibrary();
  const [menu, setMenu] = useState(false);
  const active = currentTrack?.id === track.id;
  const liked = isLiked(track.id);
  const listeners = listenersLabel(useListeners(track)); // "1.2K listeners", library songs only
  // Long-press selects the song (then taps add or remove songs); the ⋮ button opens its menu.
  const { selecting, isPicked, toggle } = useSelection();
  const picked = isPicked(track.id);

  return (
    <>
      <Pressable
        onPress={() => { if (selecting) { select(); toggle(track); } else playTrack(track, list); }}
        onLongPress={() => { tap(); toggle(track); }}
        accessibilityRole="button"
        accessibilityLabel={tr('{title} by {artist}{x}', { title: track.title, artist: track.artist, x: active ? tr(', playing') : '' })}
        accessibilityHint={selecting ? tr('Tap to select or unselect') : tr('Plays the song. Long-press to select several')}
        style={({ pressed }) => [styles.row, picked && styles.picked, pressed && { opacity: 0.6 }]}
        accessibilityState={selecting ? { selected: picked } : undefined}
      >
        {selecting && (
          <Ionicons name={picked ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={picked ? colors.accent : colors.textMuted} />
        )}
        {typeof index === 'number' && (
          <View style={styles.indexBox}>
            {active && isPlaying ? (
              <Ionicons name="stats-chart" size={14} color={colors.accent} />
            ) : (
              <Text style={[styles.index, active && { color: colors.accent }]}>{index + 1}</Text>
            )}
          </View>
        )}
        <Cover uri={track.artwork} seed={track.title} style={styles.art} />
        <View style={styles.meta}>
          <Text numberOfLines={1} style={[styles.title, active && { color: colors.accent }]}>{track.title}</Text>
          <View style={styles.sub}>
            {isDownloaded(track.id) && <Ionicons name="arrow-down-circle" size={13} color={colors.accent} />}
            <Text numberOfLines={1} style={styles.artist}>{track.artist}{listeners ? ` · ${listeners}` : ''}</Text>
          </View>
        </View>
        <Pressable hitSlop={10} onPress={() => { tap(); toggleLike(track); }} accessibilityRole="button"
          accessibilityLabel={tr(liked ? 'Unlike {title}' : 'Like {title}', { title: track.title })}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={22} color={liked ? colors.accent : colors.textMuted} />
        </Pressable>
        <Pressable hitSlop={10} onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={tr('More for {title}', { title: track.title })}>
          <Ionicons name="ellipsis-vertical" size={20} color={colors.textMuted} />
        </Pressable>
      </Pressable>
      {menu && <TrackOptions track={track} visible={menu} onClose={() => setMenu(false)} playlistId={playlistId} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  picked: { backgroundColor: colors.surfaceHigh, borderRadius: 8 },
  indexBox: { width: 20, alignItems: 'center' },
  index: { color: colors.textMuted, fontSize: 14 },
  art: { width: 50, height: 50, borderRadius: 8, backgroundColor: colors.surfaceHigh },
  meta: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  artist: { color: colors.textMuted, fontSize: 13, flexShrink: 1 },
});
