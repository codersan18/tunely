// Browser version of themeStore.js: the chosen colors are kept in this browser.
const KEY = 'viberoom.theme.v1';

export function loadThemeChoice() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

export function saveThemeChoice(choice) {
  try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch (e) { /* not saved */ }
}

export async function restartApp() {
  window.location.reload();
}

export function loadPref(key) {
  try { return localStorage.getItem(`viberoom.${key}`); } catch (e) { return null; }
}
export function savePref(key, value) {
  try { localStorage.setItem(`viberoom.${key}`, value); } catch (e) { /* not saved */ }
}
