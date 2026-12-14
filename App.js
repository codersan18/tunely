import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LibraryProvider } from './src/context/LibraryContext';
import { PlayerProvider } from './src/context/PlayerContext';
import { CatalogProvider } from './src/context/CatalogContext';
import { LocalMusicProvider } from './src/context/LocalMusicContext';
import { VideosProvider } from './src/context/VideosContext';
import { SettingsProvider } from './src/context/SettingsContext';
import { SelectionProvider } from './src/context/SelectionContext';
import { JamProvider } from './src/context/JamContext';
import AlarmHandler from './src/components/AlarmHandler';
import SleepDetector from './src/components/SleepDetector';
import CarVoice from './src/components/CarVoice';
import WelcomeTour from './src/components/WelcomeTour';
import LockScreenLyrics from './src/components/LockScreenLyrics';
import CoverFinder from './src/components/CoverFinder';
import { defaultOrientation } from './src/utils/orientation';

defaultOrientation(); // phones upright, tablets turn freely
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ProfilesProvider, useProfiles } from './src/context/ProfilesContext';
import ProfilePickerScreen from './src/screens/ProfilePickerScreen';
import AppNavigator from './src/navigation/AppNavigator';
import SignInScreen from './src/screens/SignInScreen';
import LibrarySync from './src/components/LibrarySync';
import AccountBackup from './src/components/AccountBackup';
import OpeningScreen from './src/components/OpeningScreen';
import WebFrame from './src/components/WebFrame';
import registerServiceWorker from './src/utils/serviceWorker';
import { checkForNewVersion } from './src/utils/newVersion';
import { autoBackupIfDue } from './src/utils/backup';
import * as SplashScreen from 'expo-splash-screen';
import { appReturnUrl, isGoogleReturn, googleReturnPending } from './src/utils/googleSignIn';
import LoadingScreen from './src/components/LoadingScreen';
import StartCurtain from './src/components/StartCurtain';
import AppLock from './src/components/AppLock';
import { colors, isLight } from './src/theme';
import { tr } from './src/i18n';

registerServiceWorker(); // web only; does nothing on the phone

// Signing in is optional. Everything below is keyed by the account (or 'guest'), so signing in
// or switching accounts starts everything fresh.
function Gate({ openingDone }) {
  const { status, user, googleBusy } = useAuth();
  if (status === 'forwarding') {
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>Signed in with Google. Go back to the VibeRoom app to continue.</Text>
        <Pressable onPress={() => { window.location.href = appReturnUrl(); }} accessibilityRole="button"
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.7 }]}>
          <Text style={styles.openText}>Open VibeRoom</Text>
        </Pressable>
      </View>
    );
  }
  if (status === 'loading') return <LoadingScreen message={isGoogleReturn() ? tr('Signing you in…') : ''} />;
  // Coming back from Google: finish signing in. Otherwise the app works without an account (all its
  // songs are on the phone); signing in (Profile → Sign in) only keeps likes and playlists in sync.
  if (status !== 'signed-in' && googleBusy) return <SignInScreen />;
  return (
    <ProfilesProvider key={user?.id || 'guest'}>
      <ProfileGate openingDone={openingDone} />
    </ProfilesProvider>
  );
}

// Like Netflix: "Who's listening?" first when the account has more than one profile. Everything
// below is keyed by the profile, so switching profiles starts its own library, stats and queue.
function ProfileGate({ openingDone }) {
  const { user, justSignedIn } = useAuth();
  const { profile, autoPicking } = useProfiles();
  if (!profile && autoPicking) return <LoadingScreen message={justSignedIn ? tr('Signing you in…') : ''} />; // one profile: going straight in
  if (!profile) return <ProfilePickerScreen />;
  return (
    // Library (likes, playlists, downloads) wraps the player, because the
    // player asks the library whether a song is saved offline.
    <LibraryProvider key={`${user?.id || 'me'}:${profile.id}`}>
      <LibrarySync />
      <AccountBackup />
      <CatalogProvider>
        <LocalMusicProvider>
          <VideosProvider>
          <SettingsProvider>
            <PlayerProvider>
              <SelectionProvider>
              <JamProvider>
              <AppNavigator />
              {/* Home appears whole: the loading screen until it has its songs and covers. */}
              <StartCurtain />
              <AppLock />
              <AlarmHandler />
              <SleepDetector />
              <CarVoice />
              <WelcomeTour ready={openingDone} />
              <LockScreenLyrics />
              <CoverFinder />
              </JamProvider>
              </SelectionProvider>
            </PlayerProvider>
          </SettingsProvider>
          </VideosProvider>
        </LocalMusicProvider>
      </CatalogProvider>
    </LibraryProvider>
  );
}

export default function App() {
  // No opening animation when coming back from Google (also when Android restarted the app while
  // the person was on Google): signing in carries straight on. null = still finding out (the
  // phone's start-up splash stays up meanwhile, so nothing flashes).
  const [opening, setOpening] = useState(() => (appReturnUrl() || isGoogleReturn() ? false : null));
  useEffect(() => {
    if (opening !== null) return;
    googleReturnPending().then(
      (returning) => { if (returning) { SplashScreen.hide(); setOpening(false); } else setOpening(true); },
      () => setOpening(true),
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Once the opening screen is gone, see whether a newer APK has been released.
  useEffect(() => { if (opening === false) checkForNewVersion(); }, [opening]);
  // The weekly backup (Settings → Backup), a little after start so opening stays quick.
  useEffect(() => {
    if (opening !== false) return undefined;
    const t = setTimeout(() => { autoBackupIfDue().catch(() => {}); }, 20000);
    return () => clearTimeout(t);
  }, [opening]);
  return (
    <SafeAreaProvider>
      <WebFrame>
        <AuthProvider>
          <Gate openingDone={opening === false} />
        </AuthProvider>
        <StatusBar style={isLight ? 'dark' : 'light'} />
        {/* The app loads underneath while the opening screen plays. */}
        {opening && <OpeningScreen onDone={() => setOpening(false)} />}
      </WebFrame>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32 },
  msg: { color: colors.text, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  open: { marginTop: 24, backgroundColor: colors.accent, borderRadius: 26, paddingVertical: 14, paddingHorizontal: 36 },
  openText: { color: colors.onAccent, fontSize: 16, fontWeight: '800' },
});
