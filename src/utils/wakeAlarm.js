import AudioEditor, { ALARM_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

// Wake up to music (modules/audio-editor WakeAlarm.kt): one alarm, every day at the chosen time.
export { ALARM_SUPPORTED };
export const WAKE_FADE_MS = 3 * 60 * 1000; // the music gets louder over 3 minutes

/** The next time h:m comes round (milliseconds since 1970). */
export function nextAlarm(h, m, now = new Date()) {
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  if (at.getTime() <= now.getTime() + 30 * 1000) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** Sets (or, if off, cancels) the alarm. → 'set' | 'off' | 'not-allowed' | 'unsupported' */
export function scheduleAlarm(alarm) {
  if (!ALARM_SUPPORTED) return 'unsupported';
  try {
    if (!alarm?.on) { AudioEditor.cancelWakeAlarm(); return 'off'; }
    return AudioEditor.setWakeAlarm(nextAlarm(alarm.h, alarm.m)) ? 'set' : 'not-allowed';
  } catch (e) {
    return 'unsupported';
  }
}

export function openAlarmSettings() {
  try { AudioEditor.openAlarmSettings(); } catch (e) { /* older app build */ }
}

/** "7:05 AM" */
export function alarmLabel(h, m) {
  const am = h < 12;
  const hh = h % 12 || 12;
  return `${hh}:${String(m).padStart(2, '0')} ${am ? tr('AM') : tr('PM')}`;
}
