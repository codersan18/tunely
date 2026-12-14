// "New version available": tells people when a new APK is out, because changes to the app's native
// code (see README → Shipping changes) can't arrive over the air.
//
// Every build has a runtime version (a fingerprint of its native code). The latest GitHub release
// says which runtime its APK has, in a hidden line of its notes: <!-- runtime: <hash> -->
// (scripts/release-apk.mjs adds it). If that's not the runtime of this app and the release is
// newer than this app, a newer APK is out. Profile → App updates checks on demand (UpdatesSheet.js).

import { Alert, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { tr } from '../i18n';

const LATEST_RELEASE = 'https://api.github.com/repos/codersan18/tunely/releases/latest';
export const APK_URL = 'https://github.com/codersan18/tunely/releases/latest/download/VibeRoom.apk';
const LATER_KEY = 'tunely:newVersion:later';
const ASK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000; // after "Later", ask again in 3 days

async function latestRelease() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(LATEST_RELEASE, { headers: { Accept: 'application/vnd.github+json' }, signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } finally {
    clearTimeout(timer);
  }
}

// When this app was built, or got its latest over-the-air update: a release published before that
// is older than what's installed, even if its build differs (e.g. after installing a test APK).
const builtAt = () => {
  const d = Updates.createdAt ? new Date(Updates.createdAt) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/**
 * The newest GitHub release, if it's a different build and newer than this app:
 * { tag, publishedAt: Date, notes } — otherwise null. Throws if GitHub can't be reached.
 */
export async function newerRelease() {
  if (Platform.OS !== 'android' || !Updates.isEnabled || !Updates.runtimeVersion) return null;
  const release = await latestRelease();
  if (!release) throw new Error(tr('Couldn\'t reach GitHub.'));
  const runtime = release.body?.match(/<!--\s*runtime:\s*([0-9a-f]+)\s*-->/i)?.[1];
  if (!runtime || runtime === Updates.runtimeVersion) return null;
  const publishedAt = new Date(release.published_at || release.created_at || 0);
  const built = builtAt();
  if (built && publishedAt <= built) return null; // an older release than this app
  const notes = String(release.body || '').replace(/<!--[\s\S]*?-->/g, '').trim();
  return { tag: release.tag_name, publishedAt, notes };
}

/** About this app: { builtAt: Date | null, fromUpdate: bool (running an over-the-air update) }. */
export function thisVersion() {
  return { builtAt: builtAt(), fromUpdate: Updates.isEnabled && !Updates.isEmbeddedLaunch };
}

/**
 * Looks for an over-the-air update and, if there is one, downloads it and restarts into it.
 * → 'none' | 'restarting' (doesn't return in that case) | 'unsupported'. Throws if offline.
 */
export async function installUpdateNow() {
  if (__DEV__ || !Updates.isEnabled) return 'unsupported';
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) return 'none';
  const fetched = await Updates.fetchUpdateAsync();
  if (!fetched.isNew) return 'none';
  await Updates.reloadAsync();
  return 'restarting';
}

export function downloadNewApk() {
  Linking.openURL(APK_URL).catch(() => {});
}

export async function checkForNewVersion() {
  // Only installed APKs: not the website, not development, not builds without updates.
  if (Platform.OS !== 'android' || __DEV__ || !Updates.isEnabled || !Updates.runtimeVersion) return;
  try {
    const release = await newerRelease();
    if (!release) return;

    const later = JSON.parse((await AsyncStorage.getItem(LATER_KEY)) || 'null');
    if (later?.tag === release.tag && Date.now() < later.until) return;

    Alert.alert(
      tr('New version available'),
      tr('A new version of VibeRoom is ready. Download it, then open the file to install. Your liked songs, playlists and downloads stay. (Also in Profile → App updates.)'),
      [
        {
          text: tr('Later'),
          style: 'cancel',
          onPress: () => AsyncStorage.setItem(LATER_KEY, JSON.stringify({ tag: release.tag, until: Date.now() + ASK_AGAIN_MS })).catch(() => {}),
        },
        { text: tr('Download'), onPress: downloadNewApk },
      ],
    );
  } catch (e) {
    // Offline or GitHub unreachable: check again next time the app opens.
  }
}
