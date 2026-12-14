import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Updates from 'expo-updates';
import { colors } from '../theme';
import { reportCrash } from '../utils/crashReports';
import { tr } from '../i18n';

// If a screen breaks while drawing, show this instead of a blank screen: the error is reported
// (utils/crashReports.js) and "Open VibeRoom again" restarts the app.
export default class CrashScreen extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (info?.componentStack && error && typeof error === 'object') {
      try { error.stack = `${error.stack || ''}\nComponents:${info.componentStack.slice(0, 1200)}`; } catch (e) { /* read-only */ }
    }
    reportCrash(error, { fatal: true });
  }

  restart = () => {
    if (typeof window !== 'undefined' && window.location?.reload) { window.location.reload(); return; }
    Updates.reloadAsync().catch(() => this.setState({ error: null }));
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={styles.box}>
        <Text style={styles.emoji}>🎧</Text>
        <Text style={styles.title}>{tr("Something went wrong")}</Text>
        <Text style={styles.text}>{tr("Sorry about that. We've been told about it and will fix it. Your songs, likes and playlists are safe.")}</Text>
        <Pressable onPress={this.restart} style={styles.btn} accessibilityRole="button">
          <Text style={styles.btnText}>{tr("Open VibeRoom again")}</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emoji: { fontSize: 48 },
  title: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  text: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  btn: { marginTop: 12, backgroundColor: colors.accent, borderRadius: 26, paddingVertical: 14, paddingHorizontal: 32 },
  btnText: { color: colors.onAccent, fontSize: 16, fontWeight: '800' },
});
