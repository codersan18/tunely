import * as Haptics from 'expo-haptics';

// Small taps you feel on buttons (play, skip, like, selecting songs). Quietly does nothing where
// the phone can't vibrate, on the web, or in APKs from before haptics.
export function tap() {
  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); } catch (e) { /* no haptics */ }
}
export function press() {
  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); } catch (e) { /* no haptics */ }
}
export function select() {
  try { Haptics.selectionAsync().catch(() => {}); } catch (e) { /* no haptics */ }
}
