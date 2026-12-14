// App lock: the phone's own fingerprint, face or screen-lock PIN guards VibeRoom (Settings → Privacy).
// Nothing is stored here: the phone checks it and only says yes or no.
import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { tr } from '../i18n';

export const LOCK_SUPPORTED = Platform.OS !== 'web';

/** Whether the phone has a fingerprint, face or screen lock set up, so it can guard the app. */
export async function canLock() {
  if (!LOCK_SUPPORTED) return false;
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch (e) {
    return false;
  }
}

let asking = false;
/** True while the phone's unlock prompt is up (it can send the app to the background). */
export const isAsking = () => asking;

/** Ask for the fingerprint / face / PIN. True if it was given. */
export async function unlock(promptMessage = tr('Unlock VibeRoom')) {
  if (!LOCK_SUPPORTED) return true;
  asking = true;
  try {
    const res = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: tr('Cancel'), disableDeviceFallback: false });
    return !!res.success;
  } catch (e) {
    return false;
  } finally {
    // The app comes back to the front just after the prompt closes.
    setTimeout(() => { asking = false; }, 1500);
  }
}
