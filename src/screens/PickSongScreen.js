import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, formatTime } from '../theme';
import { useLocalMusic, CATEGORIES, PLACE } from '../context/LocalMusicContext';
import { useCatalog } from '../context/CatalogContext';
import { useLibrary } from '../context/LibraryContext';
import Cover from '../components/Cover';
import { tr } from '../i18n';

// "New edit": choose the song to cut, from the songs on the phone.
// Only the phone's songs now (the online library is gone); the tab bar shows with more than one.
const TABS = [
  { key: 'phone', title: PLACE.title, icon: PLACE.icon },
];

export default function PickSongScreen({ navigation }) {
  const local = useLocalMusic();
  const { songs } = useCatalog();
  const { playableSource } = useLibrary();
  const [tab, setTab] = useState('phone');
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('songs'); // On this phone: songs | whatsapp | others

  const list = useMemo(() => {
    const all = tab === 'phone' ? (local.groups.byCategory[section] || []) : songs;
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((t) => `${t.title} ${t.artist} ${t.album || ''}`.toLowerCase().includes(q));
  }, [tab, section, local.groups, songs, query]);

  const open = (t) => {
    const uri = t.local ? t.url : playableSource(t)?.uri;
    if (!uri) return;
    navigation.replace('Editor', { source: { uri, title: t.title, artist: t.artist } });
  };

  let empty;
  if (tab === 'phone' && local.status !== 'ready') {
    const asking = local.status === 'needs-permission' || local.status === 'denied';
    empty = asking ? (
      <View style={styles.center}>
        <Text style={styles.emptyText}>{PLACE.intro}</Text>
        <Pressable onPress={local.requestAccess} style={styles.allow}>
          <Text style={styles.allowText}>{local.status === 'denied' ? tr('Open settings') : PLACE.allow}</Text>
        </Pressable>
      </View>
    ) : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />;
  } else {
    empty = <Text style={styles.emptyText}>{query ? tr('No songs match your search.') : tr('No songs here yet.')}</Text>;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityLabel={tr('Close')}>
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.h1}>{tr('Pick a song to edit')}</Text>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tr('Search songs or artists')}
          placeholderTextColor={colors.textDim}
          style={styles.input}
          returnKeyType="search"
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      {TABS.length > 1 && <View style={styles.tabs}>
        {TABS.map((t) => {
          const on = tab === t.key;
          const count = t.key === 'phone' ? local.tracks.length : songs.length;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, on && styles.tabOn]}>
              <Ionicons name={t.icon} size={15} color={on ? colors.onAccent : colors.text} />
              <Text style={[styles.tabText, on && { color: colors.onAccent }]}>{t.title}{count ? ` · ${count}` : ''}</Text>
            </Pressable>
          );
        })}
      </View>}

      {tab === 'phone' && local.status === 'ready' && (
        <View style={styles.sections}>
          {CATEGORIES.map((c) => {
            const on = section === c.key;
            const count = local.groups.byCategory[c.key]?.length || 0;
            return (
              <Pressable key={c.key} onPress={() => setSection(c.key)} style={[styles.section, on && styles.sectionOn]}>
                <Ionicons name={c.icon} size={14} color={on ? colors.accent : colors.textMuted} />
                <Text style={[styles.sectionText, on && { color: colors.accent }]}>{c.title} · {count}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <FlatList
        data={tab === 'phone' && local.status !== 'ready' ? [] : list}
        keyExtractor={(t) => t.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={15}
        windowSize={7}
        ListEmptyComponent={empty}
        renderItem={({ item: t }) => (
          <Pressable onPress={() => open(t)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
            <Cover uri={t.artwork} seed={t.title} style={styles.art} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.title}>{t.title}</Text>
              <Text numberOfLines={1} style={styles.sub}>
                {[t.artist, t.duration ? formatTime(t.duration) : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Ionicons name="cut-outline" size={20} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 20, fontWeight: '800' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, backgroundColor: colors.surfaceHigh, borderRadius: 8, paddingHorizontal: 12 },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 12, paddingVertical: 6 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  sections: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: 'transparent' },
  sectionOn: { borderColor: colors.accent },
  sectionText: { color: colors.textMuted, fontWeight: '600', fontSize: 12 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  art: { width: 48, height: 48, borderRadius: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  center: { alignItems: 'center', marginTop: 40, gap: 14, paddingHorizontal: 24 },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: 32, paddingHorizontal: 24 },
  allow: { backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 22, paddingVertical: 10 },
  allowText: { color: colors.onAccent, fontWeight: '800' },
});
