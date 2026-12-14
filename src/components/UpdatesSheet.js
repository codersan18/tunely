import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import Sheet from './Sheet';
import { newerRelease, thisVersion, installUpdateNow, downloadNewApk } from '../utils/newVersion';
import { appVersion, appCommit } from '../utils/appVersion';
import { tr } from '../i18n';

const day = (d) => (d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'unknown');

// Profile → App updates: which version this is, a button to get the latest small update now,
// and a newer APK to download and install when there is one.
export default function UpdatesSheet({ visible, onClose }) {
  const [release, setRelease] = useState(undefined); // undefined: checking · null: none · 'error' · { tag, publishedAt, notes }
  const [ota, setOta] = useState(null); // null | 'checking' | 'none' | 'restarting' | 'unsupported' | 'error'
  const me = thisVersion();
  const android = Platform.OS === 'android';

  const look = useCallback(() => {
    if (!android) { setRelease(null); return; }
    setRelease(undefined);
    newerRelease().then(setRelease).catch(() => setRelease('error'));
  }, [android]);
  useEffect(() => { if (visible) { setOta(null); look(); } }, [visible, look]);

  const checkOta = async () => {
    setOta('checking');
    try { setOta(await installUpdateNow()); } catch (e) { setOta('error'); }
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView contentContainerStyle={styles.box}>
        <Text style={styles.title}>{tr("App updates")}</Text>
        <View style={styles.versionBox} accessibilityLabel={tr('Version {appVersion}', { appVersion })}>
          <Text style={styles.versionLabel}>{tr("VERSION")}</Text>
          <Text style={styles.version} selectable>{appVersion}</Text>
          {!!appCommit && <Text style={styles.small} selectable>{tr('Build {appCommit}', { appCommit })}</Text>}
        </View>
        {!android ? (
          <Text style={styles.text}>{tr("This is the website: it's always the newest version. Reload the page to get the latest changes.")}</Text>
        ) : (
          <Text style={styles.small}>
            {tr('Updated {x}{x2}', { x: day(me.builtAt), x2: me.fromUpdate ? tr(' · with the latest small update') : '' })}
          </Text>
        )}

        {android && (<View style={styles.card}>
          <Text style={styles.h2}>{tr("Small updates")}</Text>
          <Text style={styles.text}>{tr("New features and fixes arrive by themselves when VibeRoom opens. Get one right now:")}</Text>
          <Pressable onPress={checkOta} disabled={ota === 'checking' || ota === 'restarting'} style={[styles.btn, styles.ghost]} accessibilityRole="button">
            {ota === 'checking' ? <ActivityIndicator color={colors.accent} /> : <Text style={styles.ghostText}>{tr("Check for updates")}</Text>}
          </Pressable>
          {ota === 'none' && <Text style={styles.ok}>{tr('✓ You have the latest small update.')}</Text>}
          {ota === 'restarting' && <Text style={styles.ok}>{tr("Installing… VibeRoom restarts in a moment.")}</Text>}
          {ota === 'unsupported' && <Text style={styles.text}>{tr("Updates aren't available in this version (website or development).")}</Text>}
          {ota === 'error' && <Text style={styles.warn}>{tr("Couldn't check. Check your internet and try again.")}</Text>}
        </View>)}

        {android && (
          <View style={styles.card}>
            <Text style={styles.h2}>{tr("New app version")}</Text>
            {release === undefined && <ActivityIndicator color={colors.accent} />}
            {release === 'error' && (
              <>
                <Text style={styles.warn}>{tr("Couldn't reach GitHub to check.")}</Text>
                <Pressable onPress={look} style={[styles.btn, styles.ghost]}><Text style={styles.ghostText}>{tr("Try again")}</Text></Pressable>
              </>
            )}
            {release === null && <Text style={styles.ok}>{tr('✓ You have the newest app version.')}</Text>}
            {release && typeof release === 'object' && (
              <>
                <View style={styles.newRow}>
                  <Ionicons name="sparkles" size={18} color={colors.accent} />
                  <Text style={styles.newText}>{tr('A new version is out ({x})', { x: day(release.publishedAt) })}</Text>
                </View>
                {!!release.notes && <Text style={styles.text} numberOfLines={6}>{release.notes}</Text>}
                <Pressable onPress={downloadNewApk} style={[styles.btn, styles.primary]} accessibilityRole="button">
                  <Text style={styles.primaryText}>{tr("Download and install")}</Text>
                </Pressable>
                <Text style={styles.small}>{tr("Open the downloaded file to install it. Your liked songs, playlists and downloads stay.")}</Text>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { padding: 18, gap: 12 },
  title: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  small: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  versionBox: { alignItems: 'center', gap: 2 },
  versionLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  version: { color: colors.accent, fontSize: 28, fontWeight: '900' },
  card: { backgroundColor: colors.surfaceHigh, borderRadius: 12, padding: 14, gap: 10 },
  h2: { color: colors.text, fontSize: 15, fontWeight: '800' },
  text: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  ok: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  warn: { color: colors.danger, fontSize: 13 },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  newText: { color: colors.text, fontWeight: '800', fontSize: 14, flex: 1 },
  btn: { borderRadius: 24, paddingVertical: 11, alignItems: 'center' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontWeight: '800' },
  ghost: { borderWidth: 1, borderColor: colors.textMuted },
  ghostText: { color: colors.text, fontWeight: '700' },
});
