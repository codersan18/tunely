import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { usePlayer } from '../context/PlayerContext';
import { useSettings, SLEEP_FADE_OPTIONS } from '../context/SettingsContext';
import Sheet, { SheetItem } from './Sheet';
import { tr } from '../i18n';

// Sleep timer: quick times, any number of minutes, or the end of this song; +10 min while it runs;
// and how slowly the music fades out before it stops.
const OPTIONS = [5, 15, 30, 45, 60, 90];
const fadeLabel = (s) => (s === 0 ? tr('No fade') : s < 60 ? `${s} s` : `${s / 60} min`);

export default function SleepTimerSheet({ visible, onClose }) {
  const { sleepAt, sleepAfterTrack, setSleepTimer } = usePlayer();
  const { sleepFade, set } = useSettings();
  const [custom, setCustom] = useState(20);
  const active = !!sleepAt || sleepAfterTrack;
  const minutesLeft = sleepAt ? Math.max(1, Math.round((sleepAt - Date.now()) / 60000)) : 0;
  const pick = (v) => { setSleepTimer(v); onClose(); };
  const step = (d) => setCustom((m) => Math.max(1, Math.min(600, m + d)));

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView>
        <Text style={styles.title}>{tr('Sleep timer')}</Text>
        {active && (
          <View style={styles.statusRow}>
            <Text style={styles.status}>
              {sleepAfterTrack ? tr('Music will stop at the end of this song') : tr('Music will stop in {minutesLeft} min', { minutesLeft })}
            </Text>
            {!!sleepAt && (
              <Pressable onPress={() => setSleepTimer(minutesLeft + 10)} style={styles.extend} accessibilityLabel={tr('Add 10 minutes')}>
                <Text style={styles.extendText}>+10 min</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.custom}>
          <Text style={styles.label}>{tr('Stop after')}</Text>
          <Pressable onPress={() => step(-5)} onLongPress={() => step(-30)} style={styles.stepBtn} accessibilityLabel={tr('5 minutes less')}>
            <Ionicons name="remove" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.customValue}>{tr('{custom} min', { custom })}</Text>
          <Pressable onPress={() => step(5)} onLongPress={() => step(30)} style={styles.stepBtn} accessibilityLabel={tr('5 minutes more')}>
            <Ionicons name="add" size={20} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => pick(custom)} style={styles.startBtn} accessibilityRole="button">
            <Text style={styles.startText}>{tr('Start')}</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>{tr('Tap − / + for 5 minutes, hold for 30.')}</Text>

        <View style={styles.quick}>
          {OPTIONS.map((m) => (
            <Pressable key={m} onPress={() => pick(m)} style={styles.chip}>
              <Text style={styles.chipText}>{m < 60 ? `${m} min` : `${m / 60} h`.replace('1.5 h', '1½ h')}</Text>
            </Pressable>
          ))}
        </View>
        <SheetItem icon="musical-note-outline" label={tr('End of this song')} onPress={() => pick('end')} />

        <Text style={[styles.label, { paddingHorizontal: 20, marginTop: 6 }]}>{tr('Fade out')}</Text>
        <Text style={styles.hint}>{tr('The music gets quieter slowly before it stops.')}</Text>
        <View style={styles.quick}>
          {SLEEP_FADE_OPTIONS.map((s) => (
            <Pressable key={s} onPress={() => set({ sleepFade: s })} style={[styles.chip, sleepFade === s && styles.chipOn]}>
              <Text style={[styles.chipText, sleepFade === s && { color: colors.onAccent }]}>{fadeLabel(s)}</Text>
            </Pressable>
          ))}
        </View>

        {active && <SheetItem icon="close-circle-outline" color={colors.danger} label={tr('Turn off timer')} onPress={() => pick(null)} />}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 17, fontWeight: '800', paddingHorizontal: 20, paddingBottom: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingBottom: 8 },
  status: { flex: 1, color: colors.accent },
  extend: { borderRadius: 14, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 4 },
  extendText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 12, paddingHorizontal: 20, paddingBottom: 6 },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  custom: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 8 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  customValue: { color: colors.text, fontSize: 16, fontWeight: '800', minWidth: 64, textAlign: 'center' },
  startBtn: { marginLeft: 'auto', backgroundColor: colors.accent, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 8 },
  startText: { color: colors.onAccent, fontWeight: '800' },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, paddingBottom: 10 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
});
