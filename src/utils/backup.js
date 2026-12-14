// Backup and restore: everything the app keeps on the phone (likes, playlists, recently played,
// stats, hidden songs, fixed song details, settings, video positions, theme) in one .json file.
// Restoring copies it all back and restarts the app. Songs and videos themselves aren't in it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { readTextFile, saveTextFile, pickFolder, writeToFolder } from './textFile';
import { loadThemeChoice, saveThemeChoice, restartApp } from './themeStore';
import { tr } from '../i18n';
import { saveAccountBackup, accountBackupInfo, getAccountBackup } from '../api/auth';
import { getDeviceId } from './device';

const KIND = 'viberoom-backup';
// Caches the app can build again: left out to keep the file small.
const SKIP = /localTags|catalog|popular|lockscreen|autoBackup/i;
const AUTO_KEY = 'viberoom:autoBackup:v1'; // { uri, last } : the folder for weekly backups, and when the last one was made
const WEEK = 7 * 24 * 60 * 60 * 1000;
const AUTO_NAME = 'viberoom-weekly-backup.json';

async function backupData(skip = SKIP) {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => !skip.test(k));
  const pairs = await AsyncStorage.multiGet(keys);
  const storage = Object.fromEntries(pairs.filter(([, v]) => v != null));
  return { data: { kind: KIND, version: 1, createdAt: new Date().toISOString(), storage, theme: loadThemeChoice() }, items: keys.length };
}
async function backupText() {
  const { data, items } = await backupData();
  return { text: JSON.stringify(data), items };
}

export async function createBackup() {
  const { text, items } = await backupText();
  const day = new Date().toISOString().slice(0, 10);
  const saved = await saveTextFile(`viberoom-backup-${day}.json`, text);
  return saved ? { name: saved, items } : null;
}

// ---- send a backup to Google Drive (or any app) with Android's share sheet ----
export const SHARE_BACKUP_SUPPORTED = Platform.OS === 'android';

/** Opens the share sheet with a fresh backup; pick "Save to Drive" there. Resolves { items }. */
export async function shareBackup() {
  const { text, items } = await backupText();
  const day = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `viberoom-backup-${day}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: tr('Save the backup to Google Drive') });
  return { items };
}

// ---- weekly backups, by themselves ----
/** { uri, last } when weekly backups are on, else null. */
export async function getAutoBackup() {
  try { return JSON.parse((await AsyncStorage.getItem(AUTO_KEY)) || 'null'); } catch (e) { return null; }
}

/** Turn weekly backups on (asks for a folder and makes the first one now) or off. Returns the new state. */
export async function setAutoBackup(on) {
  if (!on) { await AsyncStorage.removeItem(AUTO_KEY); return null; }
  const uri = await pickFolder();
  if (!uri) return getAutoBackup();
  const state = { uri, last: 0 };
  await AsyncStorage.setItem(AUTO_KEY, JSON.stringify(state));
  return (await autoBackupIfDue(true)) || state;
}

/** Make the weekly backup if a week has passed (or `force`). Quietly does nothing if it can't. */
export async function autoBackupIfDue(force = false) {
  const state = await getAutoBackup();
  if (!state?.uri || (!force && Date.now() - (state.last || 0) < WEEK)) return state;
  try {
    const { text } = await backupText();
    writeToFolder(state.uri, AUTO_NAME, text);
    const next = { ...state, last: Date.now(), error: false };
    await AsyncStorage.setItem(AUTO_KEY, JSON.stringify(next));
    return next;
  } catch (e) {
    const next = { ...state, error: true };
    await AsyncStorage.setItem(AUTO_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  }
}

/** Pick a backup file and read it: { createdAt, apply() } or null if cancelled. Throws if it isn't one. */
export async function pickBackup() {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  let data;
  try { data = JSON.parse(await readTextFile(res.assets[0])); } catch (e) { data = null; }
  if (data?.kind !== KIND || !data.storage) throw new Error(tr('That file isn\'t a VibeRoom backup.'));
  return {
    createdAt: data.createdAt,
    apply: async () => {
      await AsyncStorage.multiSet(Object.entries(data.storage).filter(([, v]) => typeof v === 'string'));
      if (data.theme) saveThemeChoice(data.theme);
      await restartApp();
    },
  };
}

// ---- a backup in your account (signed in): made every day by itself, offered on a new phone ----
// Not in it: sign-in, this phone's own ids and file links, caches (components/AccountBackup.js).
const ACCOUNT_SKIP = /localTags|catalog|popular|lockscreen|autoBackup|accountBackup|session|google|viberoom:user|tunely:device|adminKey|downloads|tunely:player|tunely:cache|loudness|onlineCovers|newVersion/i;
const ACCOUNT_KEY = 'viberoom:accountBackup:v1'; // { auto, last, asked }
const DAY = 24 * 60 * 60 * 1000;
const DEVICE_KIND = Platform.OS; // 'android' | 'web' | 'ios'

/** { auto (default true), last: when this device last backed up, asked: offered a restore already } */
export async function accountBackupState() {
  try { return { auto: true, ...JSON.parse((await AsyncStorage.getItem(ACCOUNT_KEY)) || '{}') }; } catch (e) { return { auto: true }; }
}
export async function setAccountBackupState(changes) {
  const next = { ...(await accountBackupState()), ...changes };
  await AsyncStorage.setItem(ACCOUNT_KEY, JSON.stringify(next));
  return next;
}

/** Back up to the account now. Resolves { at, items }. */
export async function backupToAccount(session) {
  const { data, items } = await backupData(ACCOUNT_SKIP);
  const res = await saveAccountBackup(session, { ...data, device: await getDeviceId(), deviceLabel: DEVICE_KIND });
  await setAccountBackupState({ last: Date.now() });
  return { at: res.at, items };
}

/** Once a day (when it's on). Quietly does nothing when offline. */
export async function accountBackupIfDue(session) {
  const st = await accountBackupState();
  if (st.auto === false || Date.now() - (st.last || 0) < DAY) return;
  try { await backupToAccount(session); } catch (e) { /* try again next time */ }
}

/** { backup: { at, device, label }, previous: { at, label } } (either may be null). */
export const accountBackups = (session) => accountBackupInfo(session);

/** Put the account's backup (or the one before) on this device, then restart the app. */
export async function restoreFromAccount(session, which) {
  const { backup } = await getAccountBackup(session, which);
  if (backup?.kind !== KIND || !backup.storage) throw new Error(tr('That backup couldn\'t be read.'));
  await setAccountBackupState({ asked: true });
  await AsyncStorage.multiSet(Object.entries(backup.storage).filter(([k, v]) => typeof v === 'string' && !ACCOUNT_SKIP.test(k)));
  if (backup.theme) saveThemeChoice(backup.theme);
  await restartApp();
}

/** "Android phone", "a browser", ... for where a backup came from. */
export function deviceKindLabel(kind) {
  return { android: tr('Android phone'), web: tr('a browser'), ios: tr('iPhone') }[kind] || tr('another device');
}
