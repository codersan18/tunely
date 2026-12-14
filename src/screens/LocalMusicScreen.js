import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useLocalMusic, PLACE } from '../context/LocalMusicContext';
import LocalSongs from '../components/LocalSongs';
import { tr } from '../i18n';

// "On this phone": songs saved on the phone (the list itself is components/LocalSongs.js, which
// Home → Phone shows too). Everything plays straight from the phone.
export default function LocalMusicScreen({ navigation }) {
  const local = useLocalMusic();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={[styles.h1, { flex: 1 }]}>{PLACE.title}</Text>
        {!!local.changeFolder && local.status === 'ready' && (
          <Pressable onPress={local.changeFolder} hitSlop={8} style={styles.folderBtn}>
            <Ionicons name="folder-open-outline" size={16} color={colors.text} />
            <Text style={styles.folderText}>{tr('Change folder')}</Text>
          </Pressable>
        )}
      </View>
      <LocalSongs navigation={navigation} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  folderBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 12, paddingVertical: 6 },
  folderText: { color: colors.text, fontSize: 13, fontWeight: '600' },
});
