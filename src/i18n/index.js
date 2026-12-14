import { Platform } from 'react-native';
import { loadPref, savePref, restartApp } from '../utils/themeStore';
import ta from './ta';
import taMore from './ta-more';
import hi from './hi';
import hiMore from './hi-more';

// The app's language: English, Tamil or Hindi. The first time, it follows the phone's language;
// Settings → Language (or the welcome tour) changes it, and the app restarts to redraw every screen.
// Texts are written in English in the code and wrapped in tr('…'); ta.js / ta-more.js and
// hi.js / hi-more.js hold the translations. Anything not translated yet simply shows in English.

export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'ta', label: 'தமிழ்', english: 'Tamil' },
  { id: 'hi', label: 'हिन्दी', english: 'Hindi' },
];
const DICTS = { ta: { ...taMore, ...ta }, hi: { ...hiMore, ...hi } };

function phoneLanguage() {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale || '';
    const code = locale.slice(0, 2).toLowerCase();
    return DICTS[code] ? code : 'en';
  } catch (e) {
    return 'en';
  }
}

const saved = loadPref('lang');
export const language = saved && (saved === 'en' || DICTS[saved]) ? saved : phoneLanguage();
const dict = DICTS[language] || {};

if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = language;

/** The text in the app's language. vars fill {name} parts: tr('Found {n} songs', { n: 12 }). */
export function tr(text, vars) {
  let out = dict[text] || text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  return out;
}

/** Change the language and restart the app so every screen uses it. */
export function setLanguage(id, { restart = true } = {}) {
  savePref('lang', id);
  if (restart) restartApp();
}
