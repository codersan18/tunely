import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../api/catalog';
import { getDeviceId } from './device';
import { appVersionLong } from './appVersion';

// Crash reports: when something breaks in the app, the error (what went wrong and where in the
// code) is sent to the backend, and GitHub opens an issue for each new kind of error
// (.github/workflows/crash-alert.yml). Nothing personal is sent: no name, account, songs or
// files — just the error, the app version, Android version and phone model.
// Settings → Crash reports can turn it off (stored here so it works before the app has loaded).

const OFF_KEY = 'viberoom:crashReports:off';
let off = false;
AsyncStorage.getItem(OFF_KEY).then((v) => { off = v === '1'; }).catch(() => {});

export function setCrashReports(on) {
  off = !on;
  AsyncStorage.setItem(OFF_KEY, on ? '0' : '1').catch(() => {});
}
export const crashReportsOn = () => !off;

const sent = new Set(); // the same error once per app start
const NOISE = /Network request failed|AbortError|aborted|Load failed|Failed to fetch/i;

/** Report an error. Never throws. */
export async function reportCrash(error, { fatal = false } = {}) {
  try {
    if (off || __DEV__) return;
    const message = String(error?.message || error || 'Unknown error').slice(0, 300);
    if (NOISE.test(message) || sent.has(message)) return;
    sent.add(message);
    const device = await getDeviceId();
    await fetch(`${API_URL}/crashes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        device,
        message: `${error?.name && error.name !== 'Error' ? `${error.name}: ` : ''}${message}`,
        stack: String(error?.stack || '').slice(0, 4000),
        version: appVersionLong,
        platform: Platform.OS,
        os: String(Platform.Version || ''),
        model: Platform.constants?.Model || '',
        fatal,
      }),
    });
  } catch (e) {
    // Offline: let it go.
  }
}

// Catch errors nothing else caught (they would close the app) and report them first.
let installed = false;
export function installCrashReporter() {
  if (installed) return;
  installed = true;
  const EU = global.ErrorUtils;
  if (EU?.setGlobalHandler) {
    const previous = EU.getGlobalHandler?.();
    EU.setGlobalHandler((error, isFatal) => {
      reportCrash(error, { fatal: !!isFatal });
      previous?.(error, isFatal);
    });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('error', (e) => reportCrash(e.error || e.message));
  }
}
