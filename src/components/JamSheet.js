import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Share, ActivityIndicator } from 'react-native';
import { colors } from '../theme';
import Sheet from './Sheet';
import { useJam } from '../context/JamContext';
import { tr } from '../i18n';

// Player → 👥: start Listen together (friends type the code) or join a friend's.
export default function JamSheet({ visible, onClose }) {
  const { jam, start, join, leave } = useJam();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = (fn) => async () => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e.message || tr('Something went wrong.')); }
    setBusy(false);
  };
  const share = (c) => Share.share({
    message: tr('Listen with me on VibeRoom! Open the player, tap 👥 Listen together and type the code {c}', { c }),
  }).catch(() => {});

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.box}>
        <Text style={styles.title}>{tr('Listen together')}</Text>
        {!jam && (
          <>
            <Text style={styles.text}>
              {tr('Friends hear the same song at the same time on their own phones, if they have that song saved too.')}
            </Text>
            <Pressable onPress={run(async () => share(await start()))} disabled={busy} style={[styles.btn, styles.primary]}>
              <Text style={styles.primaryText}>{tr('Start and invite friends')}</Text>
            </Pressable>
            <Text style={styles.or}>{tr('or join a friend')}</Text>
            <View style={styles.joinRow}>
              <TextInput value={code} onChangeText={(t) => setCode(t.toUpperCase())} placeholder={tr('CODE')} maxLength={6}
                autoCapitalize="characters" autoCorrect={false} placeholderTextColor={colors.textDim}
                style={styles.input} selectionColor={colors.accent} />
              <Pressable onPress={run(() => join(code))} disabled={busy || code.length !== 6}
                style={[styles.btn, styles.ghost, code.length !== 6 && { opacity: 0.5 }]}>
                <Text style={styles.ghostText}>{tr('Join')}</Text>
              </Pressable>
            </View>
          </>
        )}
        {jam?.role === 'host' && (
          <>
            <Text style={styles.text}>{tr('Friends join with this code. Whatever you play, they hear.')}</Text>
            <Text style={styles.code}>{jam.code}</Text>
            <Pressable onPress={() => share(jam.code)} style={[styles.btn, styles.primary]}>
              <Text style={styles.primaryText}>{tr('Invite friends')}</Text>
            </Pressable>
          </>
        )}
        {jam?.role === 'guest' && (
          <>
            <Text style={styles.text}>{tr('You\'re listening along with session {code}.', { code: jam.code })}</Text>
            {jam.missing && <Text style={styles.warn}>{tr('They\'re playing a song that isn\'t on your phone. Waiting for the next one…')}</Text>}
          </>
        )}
        {!!jam && (
          <Pressable onPress={() => { leave(); onClose(); }} style={[styles.btn, styles.ghost]}>
            <Text style={styles.ghostText}>{jam.role === 'host' ? tr('End for everyone') : tr('Leave')}</Text>
          </Pressable>
        )}
        {busy && <ActivityIndicator color={colors.accent} />}
        {!!error && <Text style={styles.warn}>{error}</Text>}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { padding: 18, gap: 12 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  text: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  or: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 },
  code: { color: colors.accent, fontSize: 36, fontWeight: '900', letterSpacing: 6, textAlign: 'center' },
  warn: { color: colors.danger, fontSize: 13, textAlign: 'center' },
  joinRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: 4, borderBottomWidth: 1, borderBottomColor: colors.textMuted, paddingVertical: 6, textAlign: 'center' },
  btn: { borderRadius: 24, paddingHorizontal: 22, paddingVertical: 11, alignItems: 'center' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontWeight: '800' },
  ghost: { borderWidth: 1, borderColor: colors.textMuted },
  ghostText: { color: colors.text, fontWeight: '700' },
});
