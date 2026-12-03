// Backup and restore: everything the app keeps on the phone (likes, playlists, recently played,
// stats, hidden songs, fixed song details, settings, video positions, theme) in one .json file.
// Restoring copies it all back and restarts the app. Songs and videos themselves aren't in it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { readTextFile, saveTextFile } from './textFile';
import { loadThemeChoice, saveThemeChoice, restartApp } from './themeStore';

const KIND = 'viberoom-backup';
// Caches the app can build again: left out to keep the file small.
const SKIP = /localTags|catalog|popular|lockscreen/i;

export async function createBackup() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => !SKIP.test(k));
  const pairs = await AsyncStorage.multiGet(keys);
  const storage = Object.fromEntries(pairs.filter(([, v]) => v != null));
  const text = JSON.stringify({ kind: KIND, version: 1, createdAt: new Date().toISOString(), storage, theme: loadThemeChoice() });
  const day = new Date().toISOString().slice(0, 10);
  const saved = await saveTextFile(`viberoom-backup-${day}.json`, text);
  return saved ? { name: saved, items: keys.length } : null;
}

/** Pick a backup file and read it: { createdAt, apply() } or null if cancelled. Throws if it isn't one. */
export async function pickBackup() {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  let data;
  try { data = JSON.parse(await readTextFile(res.assets[0])); } catch (e) { data = null; }
  if (data?.kind !== KIND || !data.storage) throw new Error("That file isn't a VibeRoom backup.");
  return {
    createdAt: data.createdAt,
    apply: async () => {
      await AsyncStorage.multiSet(Object.entries(data.storage).filter(([, v]) => typeof v === 'string'));
      if (data.theme) saveThemeChoice(data.theme);
      await restartApp();
    },
  };
}
