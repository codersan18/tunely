import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { lastWeek, onStatsChange } from '../utils/stats';
import { tr } from '../i18n';

// Home, Monday to Wednesday: "Your week in music": last week's minutes, days and top song.
// Tap it for Your VibeRoom (Stats).
export default function WeekCard() {
  const navigation = useNavigation();
  const [week, setWeek] = useState(null);
  const early = new Date().getDay() >= 1 && new Date().getDay() <= 3;

  useEffect(() => {
    if (!early) return undefined;
    let alive = true;
    const load = () => lastWeek().then((w) => { if (alive) setWeek(w); }).catch(() => {});
    load();
    const off = onStatsChange(load);
    return () => { alive = false; off(); };
  }, [early]);

  if (!early || !week) return null;
  return (
    <Pressable onPress={() => navigation.navigate('Stats')} style={({ pressed }) => [{ marginTop: 12 }, pressed && { opacity: 0.8 }]}
      accessibilityRole="button" accessibilityLabel={tr('Your week in music')}>
      <LinearGradient colors={['#0F5C4A', '#2B4A8B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <Ionicons name="calendar" size={24} color="#fff" />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr('Your week in music')}</Text>
          <Text style={styles.sub} numberOfLines={2}>
            {tr(week.days === 1 ? '{m} min on {n} day' : '{m} min on {n} days', { m: week.minutes, n: week.days })}
            {week.top ? ` · ${tr('top song: {title}', { title: week.top.title })}` : ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#fff" />
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 },
  title: { color: '#fff', fontSize: 16, fontWeight: '900' },
  sub: { color: 'rgba(255,255,255,0.88)', fontSize: 13, marginTop: 2 },
});
