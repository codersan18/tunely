// The chosen app colors, kept on the phone (themeStore.web.js is the browser version).
// Read synchronously: theme.js needs them before any screen's styles are made.
import { DevSettings } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';

const KEY = 'viberoom.theme.v1';

export function loadThemeChoice() {
  try { const raw = SecureStore.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

export function saveThemeChoice(choice) {
  try { SecureStore.setItem(KEY, JSON.stringify(choice)); } catch (e) { /* not saved */ }
}

// Every screen's styles are made once, when the app starts: new colors need a fresh start.
export async function restartApp() {
  try { await Updates.reloadAsync(); return; } catch (e) { /* dev build, or updates off */ }
  try { DevSettings.reload(); } catch (e) { /* nothing else to try */ }
}

// Other small choices needed before the first screen is drawn (e.g. the app language).
export function loadPref(key) {
  try { return SecureStore.getItem(`viberoom.${key}`); } catch (e) { return null; }
}
export function savePref(key, value) {
  try { SecureStore.setItem(`viberoom.${key}`, value); } catch (e) { /* not saved */ }
}
