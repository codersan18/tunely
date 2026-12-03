import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import VideosHome from '../components/VideosHome';
import LocalSongs from '../components/LocalSongs';
import { useProfiles } from '../context/ProfilesContext';
import { greeting } from '../utils/greeting';

// Home: Audio (the songs saved on the phone: tap one, or Play / Shuffle) and Videos.
const MODE_KEY = 'viberoom:home-mode:v2';
const MODES = [['audio', 'Audio', 'musical-notes'], ['videos', 'Videos', 'film']];

export default function HomeScreen({ navigation }) {
  const name = useProfiles().profile?.name || '';
  // Audio | Videos (remembered on this device).
  const [mode, setMode] = useState('audio');
  useEffect(() => { AsyncStorage.getItem(MODE_KEY).then((m) => { if (m === 'videos') setMode('videos'); }).catch(() => {}); }, []);
  const switchTo = (m) => { setMode(m); AsyncStorage.setItem(MODE_KEY, m).catch(() => {}); };

  const header = (
    <View style={styles.header}>
      <Text style={styles.h1} numberOfLines={2}>
        {greeting()}{name ? ' ' : ''}{!!name && <Text style={styles.name}>{name}</Text>}
      </Text>
      <View style={styles.toggle} accessibilityRole="tablist">
        {MODES.map(([m, label, icon]) => (
          <Pressable key={m} onPress={() => switchTo(m)} style={[styles.toggleItem, mode === m && styles.toggleOn]}
            accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
            <Ionicons name={icon} size={15} color={mode === m ? colors.onAccent : colors.text} />
            <Text style={[styles.toggleText, mode === m && { color: colors.onAccent }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <LinearGradient colors={[colors.tint, colors.bg]} locations={[0, 0.35]} style={{ flex: 1 }}>
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        {mode === 'videos' ? (
          <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
            {header}
            <VideosHome navigation={navigation} />
          </ScrollView>
        ) : (
          <LocalSongs navigation={navigation} header={header} contentStyle={{ paddingBottom: 140 }} />
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  h1: { color: colors.text, fontSize: 24, fontWeight: '800' },
  name: { color: colors.accent },
  toggle: { flexDirection: 'row', alignSelf: 'flex-start', marginTop: 12, backgroundColor: colors.surfaceHigh, borderRadius: 20, padding: 3 },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 17 },
  toggleOn: { backgroundColor: colors.accent },
  toggleText: { color: colors.text, fontWeight: '800', fontSize: 14 },
});
