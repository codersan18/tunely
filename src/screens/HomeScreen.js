import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import VideosHome from '../components/VideosHome';
import LocalSongs from '../components/LocalSongs';
import OnThisDay from '../components/OnThisDay';
import WeekCard from '../components/WeekCard';
import DjCard from '../components/DjCard';
import ContinueListening from '../components/ContinueListening';
import { useProfiles } from '../context/ProfilesContext';
import { greeting } from '../utils/greeting';
import { isWrappedSeason, wrappedYears, onStatsChange } from '../utils/stats';

// Home: Audio (the songs saved on the phone: tap one, or Play / Shuffle) and Videos.
const MODE_KEY = 'viberoom:home-mode:v2';
const MODES = [['audio', 'Audio', 'musical-notes'], ['videos', 'Videos', 'film']];

export default function HomeScreen({ navigation }) {
  const name = useProfiles().profile?.name || '';
  // Audio | Videos (remembered on this device).
  const [mode, setMode] = useState('audio');
  useEffect(() => { AsyncStorage.getItem(MODE_KEY).then((m) => { if (m === 'videos') setMode('videos'); }).catch(() => {}); }, []);
  const switchTo = (m) => { setMode(m); AsyncStorage.setItem(MODE_KEY, m).catch(() => {}); };
  // December: "Your <year> Wrapped" at the top, once this year has some listening.
  const year = new Date().getFullYear();
  const [wrapped, setWrapped] = useState(false);
  useEffect(() => {
    if (!isWrappedSeason()) return undefined;
    const check = () => wrappedYears().then((ys) => setWrapped(ys.includes(year))).catch(() => {});
    check();
    return onStatsChange(check); // the first song of the year (or another profile) shows it
  }, [year]);

  const header = (
    <View style={styles.header}>
      <Text style={styles.h1} numberOfLines={2}>
        {greeting()}{name ? ' ' : ''}{!!name && <Text style={styles.name}>{name}</Text>}
      </Text>
      <View style={styles.toggle} accessibilityRole="tablist">
        {MODES.map(([m, label, icon]) => (
          <Pressable key={m} onPress={() => switchTo(m)} style={[styles.toggleItem, mode === m && styles.toggleOn]}
            accessibilityRole="tab" accessibilityState={{ selected: mode === m }}>
            <Ionicons name={icon} size={16} color={mode === m ? colors.onAccent : colors.textMuted} />
            <Text style={[styles.toggleText, mode === m && { color: colors.onAccent }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {wrapped && (
        <Pressable onPress={() => navigation.navigate('Wrapped', { year })} accessibilityRole="button" accessibilityLabel={`Your ${year} Wrapped`}
          style={({ pressed }) => [{ marginTop: 12 }, pressed && { opacity: 0.8 }]}>
          <LinearGradient colors={['#4B2BD6', '#B23A8F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.wrapped}>
            <Ionicons name="sparkles" size={26} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.wrappedTitle}>Your {year} Wrapped</Text>
              <Text style={styles.wrappedSub}>Top songs, artists and minutes of your year</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </LinearGradient>
        </Pressable>
      )}
      {mode === 'audio' && <DjCard />}
      {mode === 'audio' && <WeekCard />}
      {mode === 'audio' && <ContinueListening />}
      {mode === 'audio' && <OnThisDay />}
    </View>
  );

  return (
    <LinearGradient colors={[colors.tint, colors.bg]} locations={[0, 0.35]} style={{ flex: 1 }}>
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1 }}>
        {mode === 'videos' ? (
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
            {header}
            <VideosHome navigation={navigation} />
          </ScrollView>
        ) : (
          <LocalSongs navigation={navigation} header={header} />
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  h1: { color: colors.text, fontSize: 26, fontWeight: '800' },
  name: { color: colors.accent },
  toggle: { flexDirection: 'row', marginTop: 14, backgroundColor: colors.surfaceHigh, borderRadius: 16, padding: 4, gap: 4 },
  toggleItem: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6,
    minHeight: 44, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 12 },
  toggleOn: { backgroundColor: colors.accent },
  wrapped: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 },
  wrappedTitle: { color: '#fff', fontSize: 17, fontWeight: '900' },
  wrappedSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
  toggleText: { color: colors.text, fontWeight: '800', fontSize: 14 },
});
