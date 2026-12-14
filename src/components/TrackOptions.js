import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';
import { shareSong } from '../utils/share';
import Cover from './Cover';
import { usePlayer } from '../context/PlayerContext';
import { useLibrary } from '../context/LibraryContext';
import { useCatalog } from '../context/CatalogContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { EDITOR_SUPPORTED } from '../../modules/audio-editor';
import Sheet, { SheetItem } from './Sheet';
import NamePrompt from './NamePrompt';
import SongDetailsEditor from './SongDetailsEditor';
import { SOUND_KINDS, setPhoneSound } from '../utils/phoneSounds';

import { toast, confirmAction } from '../utils/platform';
import { songPageId, openSongPage } from '../utils/songPages';
import { tr } from '../i18n';

// "..." menu for a song: like, add to playlist, play next, add to queue, cut / ringtone.
export default function TrackOptions({ track, visible, onClose, playlistId }) {
  const { playNext, addToQueue } = usePlayer();
  const {
    isLiked, toggleLike, playlists, addToPlaylist, createPlaylist, removeFromPlaylist, playableSource,
  } = useLibrary();
  const { songs } = useCatalog();
  const { hideSong, deleteSong } = useLocalMusic();
  const [mode, setMode] = useState('menu'); // menu | pick | sound
  const [naming, setNaming] = useState(false);
  const [editing, setEditing] = useState(false);
  const navigation = useNavigation();

  if (!track) return null;

  const close = () => { setMode('menu'); onClose(); };

  // Open the audio editor on this song: the downloaded copy if there is one, else the server's
  // current file (the editor reads it into memory; nothing but the finished edit is saved).
  const onEdit = () => {
    close();
    const current = songs.find((s) => s.id === track.id) || track;
    const src = playableSource(current);
    if (!src?.uri) { toast(tr('This song can\'t be edited')); return; }
    navigation.navigate('Editor', { source: { uri: src.uri, title: track.title, artist: track.artist } });
  };
  const liked = isLiked(track.id);
  const inUserPlaylist = playlistId && playlistId.startsWith('u-');

  return (
    <>
      <Sheet visible={visible && !naming && !editing} onClose={close}>
        <View style={styles.head}>
          <Cover uri={track.artwork} seed={track.title} style={styles.art} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.title}>{track.title}</Text>
            <Text numberOfLines={1} style={styles.artist}>{track.artist}</Text>
          </View>
        </View>

        {mode === 'menu' ? (
          <ScrollView>
            <SheetItem
              icon={liked ? 'heart' : 'heart-outline'}
              color={liked ? colors.accent : colors.text}
              label={liked ? tr('Remove from Liked Songs') : tr('Add to Liked Songs')}
              onPress={() => { toggleLike(track); close(); }}
            />
            <SheetItem icon="add-circle-outline" label={tr("Add to playlist")} onPress={() => setMode('pick')} />
            {inUserPlaylist && (
              <SheetItem icon="remove-circle-outline" label={tr("Remove from this playlist")}
                onPress={() => { removeFromPlaylist(playlistId, track.id); close(); }} />
            )}
            <SheetItem icon="play-forward-outline" label={tr("Play next")} onPress={() => { playNext(track); toast(tr('Playing next')); close(); }} />
            <SheetItem icon="list-outline" label={tr("Add to queue")} onPress={() => { addToQueue(track); toast(tr('Added to queue')); close(); }} />
            {!!songPageId(track, 'artist') && (
              <SheetItem icon="person-outline" label={tr("Go to artist")} onPress={() => { const t = track; close(); openSongPage(navigation, t, 'artist'); }} />
            )}
            {!!songPageId(track, 'album') && (
              <SheetItem icon="disc-outline" label={tr("Go to album")} onPress={() => { const t = track; close(); openSongPage(navigation, t, 'album'); }} />
            )}
            {EDITOR_SUPPORTED && (
              <SheetItem icon="cut-outline" label={tr("Cut / make ringtone")} onPress={onEdit} />
            )}
            {track.local && EDITOR_SUPPORTED && (
              <SheetItem icon="notifications-outline" label={tr("Set as ringtone or alarm")} onPress={() => setMode('sound')} />
            )}
            {track.local && (
              <SheetItem icon="create-outline" label={tr("Edit song details")} onPress={() => setEditing(true)} />
            )}
            {track.local && (
              <SheetItem icon="eye-off-outline" label={tr("Hide this song")} onPress={() => {
                hideSong(track.id); toast(tr('Hidden. Show it again in Settings → Hidden songs.')); close();
              }} />
            )}
            {track.local && !!deleteSong && (
              <SheetItem icon="trash-outline" color={colors.danger} label={tr("Delete from phone")} onPress={() => {
                const t = track;
                close();
                confirmAction(tr('Delete this song?'), tr('"{title}" will be deleted from your phone. This can\'t be undone.', { title: t.title }), tr('Delete'), () => {
                  deleteSong(t).then(() => toast('Deleted')).catch(() => toast(tr('Couldn\'t delete the song')));
                });
              }} />
            )}
            {!!track.songId && (
              <SheetItem icon="share-social-outline" label={tr("Share")} onPress={() => { close(); shareSong(track); }} />
            )}
          </ScrollView>
        ) : mode === 'sound' ? (
          <ScrollView>
            <Text style={styles.hint}>{tr("The whole song plays. To use just part of it, choose \"Cut / make ringtone\" instead.")}</Text>
            {Object.entries(SOUND_KINDS).map(([kind, o]) => (
              <SheetItem key={kind} icon={o.icon} label={o.set} onPress={() => {
                const uri = String(track.id).replace(/^local:/, '');
                close();
                setPhoneSound(uri, kind);
              }} />
            ))}
          </ScrollView>
        ) : (
          <ScrollView>
            <SheetItem icon="add" label={tr("New playlist")} onPress={() => setNaming(true)} />
            {playlists.map((p) => {
              const has = p.tracks.some((t) => t.id === track.id);
              return (
                <SheetItem
                  key={p.id}
                  icon={has ? 'checkmark-circle' : 'musical-notes-outline'}
                  color={has ? colors.accent : colors.text}
                  label={`${p.title}  ·  ${p.tracks.length}`}
                  onPress={() => {
                    if (!has) { addToPlaylist(p.id, track); toast(tr('Added to {title}', { title: p.title })); }
                    close();
                  }}
                />
              );
            })}
            {!playlists.length && <Text style={styles.hint}>{tr("You haven't made any playlists yet.")}</Text>}
          </ScrollView>
        )}
      </Sheet>

      <NamePrompt
        visible={naming}
        title={tr("Give your playlist a name")}
        onCancel={() => setNaming(false)}
        onConfirm={(name) => {
          const p = createPlaylist(name, track);
          setNaming(false);
          toast(tr('Added to {title}', { title: p.title }));
          close();
        }}
      />
      {track.local && <SongDetailsEditor track={track} visible={visible && editing} onClose={() => { setEditing(false); close(); }} />}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.surfaceHigh, marginBottom: 4 },
  art: { width: 48, height: 48, borderRadius: 4 },
  title: { color: colors.text, fontWeight: '700', fontSize: 15 },
  artist: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  hint: { color: colors.textMuted, paddingHorizontal: 20, paddingVertical: 8 },
});
