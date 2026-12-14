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

const KIND = 'viberoom-backup';
// Caches the app can build again: left out to keep the file small.
const SKIP = /localTags|catalog|popular|lockscreen|autoBackup/i;
const AUTO_KEY = 'viberoom:autoBackup:v1'; // { uri, last } : the folder for weekly backups, and when the last one was made
const WEEK = 7 * 24 * 60 * 60 * 1000;
const AUTO_NAME = 'viberoom-weekly-backup.json';

async function backupText() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => !SKIP.test(k));
  const pairs = await AsyncStorage.multiGet(keys);
  const storage = Object.fromEntries(pairs.filter(([, v]) => v != null));
  return { text: JSON.stringify({ kind: KIND, version: 1, createdAt: new Date().toISOString(), storage, theme: loadThemeChoice() }), items: keys.length };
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
