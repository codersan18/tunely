import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { accountBackupState, setAccountBackupState, accountBackupIfDue, accountBackups, restoreFromAccount, deviceKindLabel } from '../utils/backup';
import { getDeviceId } from '../utils/device';
import { confirmAction, toast } from '../utils/platform';
import { tr } from '../i18n';

const START_DELAY_MS = 15000; // after the app has settled

// Signed in: keeps a backup of the whole app in the account, made once a day by itself
// (utils/backup.js). The first time an account is used on a new phone (or browser), it offers
// the backup another device made, so a new phone starts with your settings, hidden songs and
// fixed song details. This device backs up only after that question, so it can't replace the
// backup with an empty one first (and the server keeps the one before anyway).
export default function AccountBackup() {
  const { session } = useAuth();
  useEffect(() => {
    if (!session) return undefined;
    let alive = true;
    let busy = false;
    const run = async () => {
      if (busy || !alive) return;
      busy = true;
      try {
        const st = await accountBackupState();
        if (!st.asked) {
          const info = await accountBackups(session).catch(() => null);
          if (!info || !alive) return; // offline: ask next time
          await setAccountBackupState({ asked: true });
          const b = info.backup;
          if (b && b.device !== (await getDeviceId())) {
            const date = new Date(b.at).toLocaleDateString();
            confirmAction(tr('Restore your VibeRoom?'),
              tr('Your account has a backup from {date} ({device}) with your settings, hidden songs, fixed song details and more. Put it on this device too? The app restarts.', { date, device: deviceKindLabel(b.label) }),
              tr('Restore'),
              () => restoreFromAccount(session).catch(() => toast(tr('Couldn\'t restore the backup.'))));
            return;
          }
        }
        await accountBackupIfDue(session);
      } finally {
        busy = false;
      }
    };
    const timer = setTimeout(run, START_DELAY_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => { alive = false; clearTimeout(timer); sub.remove(); };
  }, [session]);
  return null;
}
