import React, { useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, PanResponder, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Cover from '../components/Cover';
import NamePrompt from '../components/NamePrompt';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { vibeLabel } from '../utils/smartShuffle';
import { toast } from '../utils/platform';
import EmptyState from '../components/EmptyState';
import { tr } from '../i18n';

// The queue: what's playing and what comes next. Drag a song by its ≡ handle to move it, swipe a
// song sideways to take it out, and "Save" keeps the whole queue as a playlist.

const ROW_H = 64; // every row is this tall (48 cover + 2 × 8 padding), so a drag maps to a position
const SWIPE_OUT = 110;

function Row({ track, onPress, right, active }) {
  const vibe = track.smart ? vibeLabel(track) : '';
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <Cover uri={track.artwork} seed={track.title} style={styles.art} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={[styles.title, active && { color: colors.accent }]}>{track.title}</Text>
        <Text numberOfLines={1} style={styles.artist}>
          {track.smart && <Ionicons name="sparkles" size={12} color={colors.accent} />}
          {track.smart ? ' ' : ''}{track.artist}{vibe ? ` · ${vibe}` : ''}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

// A row of "Next up": swipe sideways to remove it, drag the handle up or down to move it.
function QueueRow({ track, index, count, onPress, onRemove, onDrag, onDrop, canMove }) {
  const swipe = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);
  const cb = useRef({}); cb.current = { onRemove, onDrag, onDrop, index, count };

  const swipePan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (e, g) => swipe.setValue(g.dx),
    onPanResponderRelease: (e, g) => {
      if (Math.abs(g.dx) > SWIPE_OUT) {
        Animated.timing(swipe, { toValue: g.dx > 0 ? 500 : -500, duration: 150, useNativeDriver: true })
          .start(() => { cb.current.onRemove(); swipe.setValue(0); });
      } else {
        Animated.spring(swipe, { toValue: 0, useNativeDriver: true }).start();
      }
    },
    onPanResponderTerminate: () => Animated.spring(swipe, { toValue: 0, useNativeDriver: true }).start(),
  }), [swipe]);

  const target = (dy) => Math.max(0, Math.min(cb.current.count - 1, cb.current.index + Math.round(dy / ROW_H)));
  const dragPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { setDragging(true); cb.current.onDrag(cb.current.index); },
    onPanResponderMove: (e, g) => { lift.setValue(g.dy); cb.current.onDrag(target(g.dy)); },
    onPanResponderRelease: (e, g) => { setDragging(false); lift.setValue(0); cb.current.onDrop(target(g.dy)); },
    onPanResponderTerminate: () => { setDragging(false); lift.setValue(0); cb.current.onDrop(null); },
  }), [lift]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Animated.View {...swipePan.panHandlers}
      style={[{ transform: [{ translateX: swipe }, { translateY: lift }] }, dragging && styles.lifted]}>
      <Row
        track={track}
        onPress={onPress}
        right={(
          <View style={styles.rowTools}>
            <Pressable onPress={onRemove} hitSlop={10} accessibilityLabel={tr('Remove {title}', { title: track.title })}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
            {canMove && (
              <View {...dragPan.panHandlers} hitSlop={10} style={styles.handle} accessibilityLabel={tr('Move {title}', { title: track.title })}>
                <Ionicons name="reorder-three" size={26} color={colors.textMuted} />
              </View>
            )}
          </View>
        )}
      />
    </Animated.View>
  );
}

export default function QueueScreen({ navigation }) {
  const { currentTrack, upNext, jumpTo, removeFromQueue, clearUpNext, moveInQueue, shuffle, smartShuffle } = usePlayer();
  const { createPlaylist, addToPlaylist } = useLibrary();
  const [drag, setDrag] = useState(null); // { from, to } while a song is being moved
  const [naming, setNaming] = useState(false);

  // Songs that are already playing or come earlier in Next up (smart shuffle picks are left alone).
  const repeats = useMemo(() => {
    const seen = new Set(currentTrack ? [currentTrack.id] : []);
    const out = [];
    for (const t of upNext) {
      if (t.smart) continue;
      if (seen.has(t.id)) out.push(t.qid); else seen.add(t.id);
    }
    return out;
  }, [currentTrack, upNext]);
  const removeRepeats = () => {
    repeats.forEach((qid) => removeFromQueue(qid));
    toast(tr(repeats.length === 1 ? 'Took out {n} repeat' : 'Took out {n} repeats', { n: repeats.length }));
  };

  const saveAsPlaylist = (name) => {
    setNaming(false);
    const songs = [currentTrack, ...upNext].filter(Boolean).map(({ qid, manual, smart, ...t }) => t);
    if (!songs.length) return;
    const p = createPlaylist(name);
    songs.forEach((t) => addToPlaylist(p.id, t));
    toast(tr('Saved {n} songs to "{title}"', { n: songs.length, title: p.title }));
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} style={styles.topAction} accessibilityRole="button" accessibilityLabel={tr('Close queue')}>
          <Ionicons name="chevron-down" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.heading}>{tr("Queue")}</Text>
        <Pressable onPress={() => setNaming(true)} style={styles.topAction} disabled={!currentTrack} accessibilityRole="button" accessibilityLabel={tr('Save the queue as a playlist')}>
          <Text style={[styles.save, !currentTrack && { opacity: 0.4 }]}>{tr("Save")}</Text>
        </Pressable>
      </View>

      <FlatList
        data={upNext}
        keyExtractor={(t) => t.qid}
        scrollEnabled={!drag}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            <Text style={styles.section}>{tr("Now playing")}</Text>
            {currentTrack ? <Row track={currentTrack} active /> : <Text style={styles.empty}>{tr("Nothing playing")}</Text>}
            <View style={styles.nextHead}>
              <Text style={styles.nextTitle}>{tr("Next up")}</Text>
              <View style={styles.nextActions}>
                {repeats.length > 0 && (
                  <Pressable onPress={removeRepeats} hitSlop={8} accessibilityLabel={tr('Remove songs that are in the queue twice')}>
                    <Text style={styles.clear}>{tr('Remove repeats ({n})', { n: repeats.length })}</Text>
                  </Pressable>
                )}
                {!!upNext.length && (
                  <Pressable onPress={clearUpNext} hitSlop={8}>
                    <Text style={styles.clear}>{tr("Clear")}</Text>
                  </Pressable>
                )}
              </View>
            </View>
            {smartShuffle ? (
              <Text style={styles.hint}>{tr("Smart shuffle picks songs like the one playing. Tap ✕ on a pick to get a different one.")}</Text>
            ) : shuffle ? (
              <Text style={styles.hint}>{tr("Shuffle is on, so songs play in a random order. Turn it off to play this list in order.")}</Text>
            ) : !!upNext.length && (
              <Text style={styles.hint}>{tr("Drag ≡ to move a song · swipe a song sideways to remove it")}</Text>
            )}
          </View>
        }
        ListEmptyComponent={(
          <EmptyState icon="list-outline" title={tr("Nothing up next")}
            text={tr('Long-press songs to select them, or use "Play next" / "Add to queue" from any song’s ••• menu.')}
            action={tr('Find songs')} onAction={() => { navigation.goBack(); navigation.navigate('Tabs', { screen: 'Search' }); }} />
        )}
        renderItem={({ item, index }) => (
          <View>
            {drag && drag.to === index && drag.from > index && <View style={styles.dropLine} />}
            <QueueRow
              track={item}
              index={index}
              count={upNext.length}
              canMove={!item.smart}
              onPress={() => jumpTo(item.qid)}
              onRemove={() => removeFromQueue(item.qid)}
              onDrag={(to) => setDrag((d) => ({ from: d?.from ?? index, to }))}
              onDrop={(to) => {
                setDrag(null);
                const target = to == null ? null : upNext[to];
                if (target && !target.smart) moveInQueue(item.qid, target.qid);
              }}
            />
            {drag && drag.to === index && drag.from < index && <View style={styles.dropLine} />}
          </View>
        )}
      />
      <NamePrompt
        visible={naming}
        title={tr("Save the queue as a playlist")}
        onCancel={() => setNaming(false)}
        onConfirm={saveAsPlaylist}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  topAction: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  heading: { color: colors.text, fontSize: 16, fontWeight: '800' },
  save: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 16, marginBottom: 8 },
  nextHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 12, marginTop: 12 },
  nextTitle: { color: colors.text, fontSize: 18, fontWeight: '800', paddingVertical: 8 },
  nextActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, alignItems: 'center' },
  clear: { color: colors.textMuted, fontWeight: '700', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, backgroundColor: colors.bg },
  rowTools: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  handle: { paddingHorizontal: 4, paddingVertical: 8 },
  lifted: { zIndex: 10, elevation: 6, opacity: 0.95 },
  dropLine: { height: 2, backgroundColor: colors.accent, borderRadius: 1 },
  art: { width: 48, height: 48, borderRadius: 4, backgroundColor: colors.surfaceHigh },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  artist: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  empty: { color: colors.textMuted, marginTop: 8 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginBottom: 8 },
});
