import { Alert, AppState } from 'react-native';
import AudioEditor, { EDITOR_SUPPORTED } from '../../modules/audio-editor';
import { toast } from './platform';
import { tr } from '../i18n';

// What the editor's Save button offers, and the note under it.
export const SAVE_NOTE = tr('Saved on this phone as an .m4a file in the "VibeRoom" folder, inside Ringtones, Alarms, Notifications or Music.');
export const SOUND_KINDS = {
  ringtone: { label: tr('Ringtone'), set: tr('Set as ringtone'), icon: 'call-outline', done: tr('Ringtone set') },
  alarm: { label: tr('Alarm'), set: tr('Set as alarm sound'), icon: 'alarm-outline', done: tr('Alarm sound set') },
  notification: { label: tr('Notification'), set: tr('Set as notification / SMS sound'), icon: 'chatbubble-ellipses-outline', done: tr('Notification and SMS sound set') },
};
export const SAVE_OPTIONS = [
  ...Object.entries(SOUND_KINDS).map(([kind, o]) => ({ kind, ...o })),
  { kind: 'music', set: tr('Just save it'), icon: 'save-outline' },
];

// Android lets an app change the phone's sounds only after the person turns on "Modify system
// settings" for it. If that's off, explain, open the setting, and finish the job when they come back.
let waiting = null; // { uri, kind, onDone }
if (EDITOR_SUPPORTED) {
  AppState.addEventListener('change', (s) => {
    if (s !== 'active' || !waiting) return;
    const job = waiting;
    waiting = null;
    if (!AudioEditor.canWriteSettings()) {
      toast(tr('Not allowed, so nothing changed. Your sound is saved: set it any time from Ringtones & edits.'));
      return;
    }
    apply(job);
  });
}

async function apply({ uri, kind, onDone }) {
  try {
    await AudioEditor.setAsDefault(uri, kind);
    toast(SOUND_KINDS[kind].done);
    onDone?.();
  } catch (e) {
    toast(tr('Couldn\'t set it: {message}', { message: e.message }));
  }
}

/** Makes `uri` the phone's ringtone / alarm / notification sound. (`name` is used on the web.) */
export function setPhoneSound(uri, kind, onDone, name) { // eslint-disable-line no-unused-vars
  if (!EDITOR_SUPPORTED) return;
  if (AudioEditor.canWriteSettings()) { apply({ uri, kind, onDone }); return; }
  Alert.alert(
    tr('One more step'),
    tr('To change your {x} sound, Android needs you to allow VibeRoom to "modify system settings".\n\nTurn it on in the next screen, then come back.', { x: SOUND_KINDS[kind].label.toLowerCase() }),
    [
      { text: tr('Not now'), style: 'cancel' },
      {
        text: tr('Open settings'),
        onPress: () => {
          waiting = { uri, kind, onDone };
          try { AudioEditor.openWriteSettings(); } catch (e) { waiting = null; toast(tr('Couldn\'t open settings')); }
        },
      },
    ],
  );
}
