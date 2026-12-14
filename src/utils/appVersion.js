import app from '../../app.json';

// The version number shown in Profile and App updates, e.g. "1.0.84". GitHub stamps each build
// with the number of commits on main (EXPO_PUBLIC_BUILD) and the short commit (EXPO_PUBLIC_COMMIT),
// so the app update, the APK and the website built from one commit all show the same number.
// Builds made on a computer have no stamp and show "1.0.0 (dev)".
const BUILD = process.env.EXPO_PUBLIC_BUILD;
const COMMIT = process.env.EXPO_PUBLIC_COMMIT;
const BASE = (app.expo?.version || '1.0.0').split('.').slice(0, 2).join('.');

export const appVersion = BUILD ? `${BASE}.${BUILD}` : `${app.expo?.version || '1.0.0'} (dev)`;
export const appCommit = COMMIT || null;
/** "1.0.84 (3aa7f12)" */
export const appVersionLong = appCommit ? `${appVersion} (${appCommit})` : appVersion;
