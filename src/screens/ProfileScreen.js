import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useAuth } from '../context/AuthContext';
import { useLibrary } from '../context/LibraryContext';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useProfiles } from '../context/ProfilesContext';
import ProfileAvatar from '../components/ProfileAvatar';
import ProfileEditor from '../components/ProfileEditor';
import { confirmAction } from '../utils/platform';
import UpdatesSheet from '../components/UpdatesSheet';
import { newerRelease } from '../utils/newVersion';
import { appVersion } from '../utils/appVersion';
import { tr } from '../i18n';

// The Profile tab: the profile that's listening (picture, name: Home greets with it), Edit and
// Switch profile, what this profile holds, the account, and Log out.
function Count({ value, label }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countValue}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function Link({ icon, title, sub, onPress, badge }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={styles.linkTitle}>{title}{badge ? '  •' : ''}</Text>
        {!!sub && <Text style={styles.linkSub}>{sub}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
    </Pressable>
  );
}

export default function ProfileScreen({ navigation }) {
  const { user, signOut } = useAuth();
  const { profile, profiles, switchProfile } = useProfiles();
  const { liked, playlists } = useLibrary();
  const { tracks: phoneSongs } = useLocalMusic();
  const [editing, setEditing] = useState(false);
  const [updates, setUpdates] = useState(false);
  // A dot on "App updates" when a newer APK is out.
  const [hasNew, setHasNew] = useState(false);
  useEffect(() => { newerRelease().then((r) => setHasNew(!!r)).catch(() => {}); }, []);

  const logOut = () => confirmAction(
    tr('Log out?'),
    tr('Every profile\'s likes, playlists and stats stay in your account; sign in again to get them back. Downloads stay on this device.'),
    tr('Log out'),
    signOut,
  );

  return (
    <LinearGradient colors={[colors.tint, colors.bg]} locations={[0, 0.45]} style={{ flex: 1 }}>
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.h1} accessibilityRole="header">{tr("Profile")}</Text>

          <View style={styles.card}>
            <ProfileAvatar avatar={profile?.avatar} size={96} photo={user?.image} name={profile?.name || ''} />
            <Text numberOfLines={1} style={styles.name}>{profile?.name}</Text>
            <View style={styles.actions}>
              <Pressable onPress={() => setEditing(true)} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                <Ionicons name="create-outline" size={17} color={colors.text} />
                <Text style={styles.actionText}>{tr("Edit profile")}</Text>
              </Pressable>
              <Pressable onPress={switchProfile} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                <Ionicons name="people" size={16} color={colors.text} />
                <Text style={styles.actionText}>{profiles?.length > 1 ? tr('Switch profile') : tr('Add profile')}</Text>
              </Pressable>
            </View>
            <View style={styles.counts}>
              <Count value={liked.length} label={tr("Liked")} />
              <Count value={playlists.length} label={playlists.length === 1 ? tr('Playlist') : tr('Playlists')} />
              <Count value={phoneSongs.length} label={tr("Songs")} />
            </View>
          </View>

          <Text style={styles.note}>
            {user
              ? tr('Likes, playlists, recently played and stats belong to this profile and show up wherever you sign in.')
              : tr('Likes, playlists and stats are kept on this phone. Sign in to keep them in sync on your other devices.')}
          </Text>

          <View style={styles.links}>
            <Link icon="stats-chart" title={tr("Your VibeRoom")} sub={tr("Top songs, artists and listening time")} onPress={() => navigation.navigate('Stats')} />
            <Link icon="settings-outline" title={tr("Settings")} sub={tr("Playback, equalizer and data")} onPress={() => navigation.navigate('Settings')} />
            <Link icon="cloud-download-outline" title={tr("App updates")} badge={hasNew}
              sub={tr(hasNew ? tr('Version {v} · a new version is ready') : tr('Version {v} · check for the latest'), { v: appVersion })}
              onPress={() => setUpdates(true)} />
          </View>

          {user ? (
            <>
              <View style={styles.account}>
                <Ionicons name="mail-outline" size={18} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountLabel}>{tr("Account")}</Text>
                  <Text numberOfLines={1} style={styles.accountEmail}>{user.email}</Text>
                </View>
              </View>
              <Pressable onPress={logOut} style={({ pressed }) => [styles.logOut, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                <Ionicons name="log-out-outline" size={20} color={colors.danger} />
                <Text style={styles.logOutText}>{tr("Log out")}</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => navigation.navigate('SignIn')} style={({ pressed }) => [styles.signIn, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <Ionicons name="log-in-outline" size={20} color={colors.accent} />
              <Text style={styles.signInText}>{tr("Sign in to sync (optional)")}</Text>
            </Pressable>
          )}
        </ScrollView>
      </SafeAreaView>
      <ProfileEditor visible={editing} profile={profile} onClose={() => setEditing(false)} />
      <UpdatesSheet visible={updates} onClose={() => setUpdates(false)} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 24, gap: 16 },
  h1: { color: colors.text, fontSize: 26, fontWeight: '800', marginTop: -4 },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 20, alignItems: 'center' },
  name: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 12, maxWidth: '100%' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.surfaceHigh },
  actionText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  counts: { flexDirection: 'row', marginTop: 18, alignSelf: 'stretch' },
  count: { flex: 1, alignItems: 'center' },
  countValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
  countLabel: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 19, paddingHorizontal: 4 },
  links: { backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  linkTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  linkSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  accountLabel: { color: colors.textMuted, fontSize: 12 },
  accountEmail: { color: colors.text, fontSize: 14, fontWeight: '600', marginTop: 2 },
  logOut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 26, paddingVertical: 14, borderWidth: 1, borderColor: colors.danger },
  signIn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 26, paddingVertical: 14, borderWidth: 1, borderColor: colors.accent },
  signInText: { color: colors.accent, fontSize: 16, fontWeight: '800' },
  logOutText: { color: colors.danger, fontSize: 16, fontWeight: '800' },
});
