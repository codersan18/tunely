import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLibrary } from '../context/LibraryContext';
import { useLocalMusic, LOCAL_SUPPORTED, PLACE } from '../context/LocalMusicContext';
import { EDITOR_SUPPORTED, VIDEO_TOOLS_SUPPORTED } from '../../modules/audio-editor';
import NamePrompt from '../components/NamePrompt';
import Cover from '../components/Cover';
import { SMART_LISTS } from '../utils/smartLists';
import { findDuplicates } from '../utils/duplicates';
import { importM3u, matchList } from '../utils/m3u';
import PasteListPrompt from '../components/PasteListPrompt';
import { DRIVE_FOLDERS_ENABLED } from '../api/drive';
import { toast } from '../utils/platform';
import { tr } from '../i18n';


function GradientArt({ icon, from, to }) {
  return (
    <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.art}>
      <Ionicons name={icon} size={26} color="#fff" />
    </LinearGradient>
  );
}

function Item({ art, title, sub, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
      {art}
      <View style={styles.meta}>
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.sub}>{sub}</Text>
      </View>
    </Pressable>
  );
}

export default function LibraryScreen({ navigation }) {
  const { liked, playlists, createPlaylist, addToPlaylist } = useLibrary();
  const local = useLocalMusic();
  const [naming, setNaming] = useState(false);
  const [pasting, setPasting] = useState(false);
  const open = (playlistId) => navigation.navigate('Playlist', { playlistId });
  const dupes = useMemo(() => (local.status === 'ready' ? findDuplicates(local.tracks).length : 0), [local.status, local.tracks]);

  const pinned = (
    <View>
      <Item
        art={<GradientArt icon="heart" from="#4B2BD6" to={colors.accentLight} />}
        title={tr("Liked Songs")}
        sub={tr('Playlist · {n} songs', { n: liked.length })}
        onPress={() => open('liked')}
      />
      {LOCAL_SUPPORTED && (
        <Item
          art={<GradientArt icon="musical-notes" from={colors.accentDark} to={colors.accent} />}
          title={PLACE.title}
          sub={local.status === 'ready' ? tr(`{n} songs ${PLACE.where}`, { n: local.tracks.length }) : tr(`Play songs saved ${PLACE.where}`)}
          onPress={() => navigation.navigate('LocalMusic')}
        />
      )}
      {DRIVE_FOLDERS_ENABLED && (
        <Item
          art={<GradientArt icon="logo-google" from="#1A4C8B" to="#6BB6FF" />}
          title={tr("Google Drive")}
          sub={tr("Play songs from a shared Drive folder")}
          onPress={() => navigation.navigate('Drive')}
        />
      )}
      {LOCAL_SUPPORTED && local.status === 'ready' && (
        <>
          <Text style={styles.group}>{tr("Made for you")}</Text>
          {SMART_LISTS.map((l) => (
            <Item key={l.key}
              art={<GradientArt icon={l.icon} from={l.color} to={colors.accentLight} />}
              title={l.title}
              sub={l.description}
              onPress={() => open(`device:smart:${l.key}`)}
            />
          ))}
          <Text style={styles.group}>{tr("More")}</Text>
          <Item
            art={<GradientArt icon="copy" from="#5C3A10" to="#FFB86B" />}
            title={tr("Duplicate songs")}
            sub={dupes ? tr(dupes === 1 ? '{n} song is saved more than once' : '{n} songs are saved more than once', { n: dupes }) : tr('No duplicates found')}
            onPress={() => navigation.navigate('Duplicates')}
          />
          <Item
            art={<GradientArt icon="download" from="#1F4D3A" to="#6BFFC0" />}
            title={tr("Import a playlist")}
            sub={tr("From an .m3u file made by another music player")}
            onPress={async () => {
              try {
                const got = await importM3u(local.tracks);
                if (!got) return;
                if (!got.tracks.length) { toast(tr('None of its songs are on this phone.')); return; }
                const p = createPlaylist(got.name);
                got.tracks.forEach((t) => addToPlaylist(p.id, t));
                toast(tr('Imported {n} of {total} songs', { n: got.tracks.length, total: got.total }));
                open(p.id);
              } catch (e) {
                toast(e.message || tr('Couldn\'t read that file.'));
              }
            }}
          />
          <Item
            art={<GradientArt icon="clipboard" from="#2A3F6B" to="#8FB1FF" />}
            title={tr("Paste a list of songs")}
            sub={tr("Make a playlist from a list copied from anywhere")}
            onPress={() => setPasting(true)}
          />
          <PasteListPrompt
            visible={pasting}
            onCancel={() => setPasting(false)}
            onConfirm={(name, text) => {
              setPasting(false);
              const got = matchList(text, local.tracks);
              if (!got.tracks.length) { toast(tr('None of those songs are on this phone.')); return; }
              const p = createPlaylist(name.trim() || tr('Pasted playlist'));
              got.tracks.forEach((t) => addToPlaylist(p.id, t));
              toast(tr('Found {n} of {total} songs', { n: got.tracks.length, total: got.total }));
              open(p.id);
            }}
          />
        </>
      )}
      {EDITOR_SUPPORTED && (
        <Item
          art={<GradientArt icon="cut" from="#6B1F4A" to="#FF8FB1" />}
          title={tr("Ringtones & edits")}
          sub={tr("Cut songs, change their sound, set ringtones")}
          onPress={() => navigation.navigate('Edits')}
        />
      )}
      {EDITOR_SUPPORTED && Platform.OS === 'android' && Platform.Version >= 29 && (
        <Item
          art={<GradientArt icon="download" from="#174838" to="#49C8A5" />}
          title={tr("Import audio or video")}
          sub={tr("Paste an MP4 or MP3 link, or choose a file")}
          onPress={() => navigation.navigate('MediaImport')}
        />
      )}
      {VIDEO_TOOLS_SUPPORTED && (
        <Item
          art={<GradientArt icon="film" from="#123A5C" to="#6BC6FF" />}
          title={tr("Video editor")}
          sub={tr("Trim, cut a part out, remove the sound, rotate")}
          onPress={() => navigation.navigate('PickVideo')}
        />
      )}
    </View>
  );

  const content = (
    <FlatList
      data={playlists}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={pinned}
      ListFooterComponent={!playlists.length && (
        <Pressable onPress={() => setNaming(true)} style={styles.createRow}>
          <View style={[styles.art, styles.placeholder]}><Ionicons name="add" size={30} color={colors.text} /></View>
          <Text style={styles.title}>{tr("Create a playlist")}</Text>
        </Pressable>
      )}
      contentContainerStyle={styles.list}
      renderItem={({ item: p }) => (
        <Item
          art={<Cover uri={p.tracks[0]?.artwork} seed={p.title} icon="list" style={styles.art} />}
          title={p.title}
          sub={tr('Playlist · {n} songs', { n: p.tracks.length })}
          onPress={() => open(p.id)}
        />
      )}
    />
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View style={styles.top}>
        <Text style={styles.h1} accessibilityRole="header">{tr("Your Library")}</Text>
        <View style={styles.topIcons}>
          <Pressable onPress={() => navigation.navigate('Stats')} style={styles.topButton} accessibilityRole="button" accessibilityLabel={tr('Your VibeRoom')}>
            <Ionicons name="stats-chart-outline" size={21} color={colors.textMuted} />
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Settings')} style={styles.topButton} accessibilityRole="button" accessibilityLabel={tr('Settings')}>
            <Ionicons name="settings-outline" size={22} color={colors.textMuted} />
          </Pressable>
          <Pressable onPress={() => setNaming(true)} style={styles.topButton} accessibilityRole="button" accessibilityLabel={tr('Create playlist')}>
            <Ionicons name="add" size={30} color={colors.text} />
          </Pressable>
        </View>
      </View>
      {content}
      <NamePrompt
        visible={naming}
        title={tr("Give your playlist a name")}
        onCancel={() => setNaming(false)}
        onConfirm={(name) => {
          const p = createPlaylist(name);
          setNaming(false);
          open(p.id);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  topIcons: { flexDirection: 'row', alignItems: 'center' },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  h1: { flex: 1, minWidth: 0, color: colors.text, fontSize: 26, fontWeight: '800' },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  group: { color: colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginTop: 14, marginBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceHigh },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  meta: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
});
