import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useSettings } from '../context/SettingsContext';
import { LOCK_SUPPORTED, unlock, isAsking } from '../utils/appLock';
import { tr } from '../i18n';

// Settings → Privacy → App lock "Whole app": covers the app when it opens, and when it comes back
// after more than a minute away, until the phone's fingerprint / face / PIN is given.
const AWAY_MS = 60 * 1000;

export default function AppLock() {
  const { lock, ready } = useSettings();
  const on = LOCK_SUPPORTED && lock === 'app';
  const [locked, setLocked] = useState(true); // until the settings say otherwise
  const started = useRef(false);
  const leftAt = useRef(0);

  const tryUnlock = useCallback(async () => {
    if (await unlock()) setLocked(false);
  }, []);

  // When the settings are read: lock if it's on, then ask straight away.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    if (on) tryUnlock(); else setLocked(false);
  }, [ready, on, tryUnlock]);

  // Turned off in Settings: open up.
  useEffect(() => { if (ready && !on) setLocked(false); }, [ready, on]);

  useEffect(() => {
    if (!on) return undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (isAsking()) return; // the unlock prompt itself
      if (s === 'background') leftAt.current = Date.now();
      else if (s === 'active' && leftAt.current && Date.now() - leftAt.current > AWAY_MS) {
        leftAt.current = 0;
        setLocked(true);
        tryUnlock();
      }
    });
    return () => sub.remove();
  }, [on, tryUnlock]);

  if (!ready) return <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} />;
  if (!on || !locked) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.screen]} accessibilityViewIsModal>
      <Ionicons name="lock-closed" size={56} color={colors.accent} />
      <Text style={styles.title}>{tr('VibeRoom is locked')}</Text>
      <Text style={styles.sub}>{tr('Use your fingerprint, face or phone PIN to open it.')}</Text>
      <Pressable onPress={tryUnlock} style={styles.button} accessibilityRole="button">
        <Ionicons name="finger-print" size={20} color={colors.onAccent} />
        <Text style={styles.buttonText}>{tr('Unlock')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, zIndex: 1000, elevation: 1000 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 8 },
  sub: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accent, borderRadius: 24, paddingHorizontal: 26, paddingVertical: 12, marginTop: 16 },
  buttonText: { color: colors.onAccent, fontWeight: '800', fontSize: 15 },
});
