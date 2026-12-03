import { loadThemeChoice } from './utils/themeStore';

// App colors. The primary (accent) and secondary (accentDark) colors come from the theme the
// listener picked in Settings → Theme; everything else stays the same dark look.

// Ready-made themes: a bright primary and a deep secondary that goes with it.
export const THEMES = [
  { id: 'mint', name: 'Mint', primary: '#2EE6A6', secondary: '#0B5C44' },
  { id: 'ocean', name: 'Ocean', primary: '#4FC3F7', secondary: '#0D4A6B' },
  { id: 'violet', name: 'Violet', primary: '#B388FF', secondary: '#3D2470' },
  { id: 'rose', name: 'Rose', primary: '#FF6FA8', secondary: '#6B1F45' },
  { id: 'sunset', name: 'Sunset', primary: '#FF9F45', secondary: '#6B3410' },
  { id: 'gold', name: 'Gold', primary: '#FFD54A', secondary: '#6B5410' },
  { id: 'crimson', name: 'Crimson', primary: '#FF6B6B', secondary: '#6B1A1A' },
  { id: 'lime', name: 'Lime', primary: '#B6F24A', secondary: '#3F5C10' },
];
// For "Custom": any primary with any secondary.
export const PRIMARY_SWATCHES = [...THEMES.map((t) => t.primary), '#FFFFFF', '#80DEEA', '#F48FB1', '#CE93D8'];
export const SECONDARY_SWATCHES = [...THEMES.map((t) => t.secondary), '#26262C', '#1A3A5C', '#4A1F5C', '#5C1F2E'];

const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (parts) => `#${parts.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `a` moved towards `b` by `t` (0..1). */
export const mix = (a, b, t) => { const x = rgb(a); const y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
/** The color with see-through `alpha`, as rgba(). */
export const alpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;

const saved = loadThemeChoice();
const primary = isHex(saved?.primary) ? saved.primary : THEMES[0].primary;
const secondary = isHex(saved?.secondary) ? saved.secondary : THEMES[0].secondary;
export const themeChoice = { id: saved?.id || 'mint', primary, secondary };

const bg = '#0E0E10';
export const colors = {
  bg,
  surface: '#1A1A1E',
  surfaceHigh: '#26262C',
  text: '#FFFFFF',
  textMuted: '#A7A7B0',
  textDim: '#6B6B75',
  accent: primary,
  accentDark: secondary,
  accentLight: mix(primary, '#FFFFFF', 0.45), // the light end of gradients
  accentSoft: alpha(primary, 0.12), // a faint wash behind accent text
  tint: mix(secondary, bg, 0.55), // the top of the Home background
  danger: '#FF5C7A',
};

export const formatTime = (seconds = 0) => {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};
