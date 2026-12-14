import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import { colors, THEMES, PRIMARY_SWATCHES, SECONDARY_SWATCHES, themeChoice } from '../theme';
import { saveThemeChoice, restartApp } from '../utils/themeStore';
import { useSettings, TRANSITION_OPTIONS, SPEED_OPTIONS, CROSSFADE_OPTIONS } from '../context/SettingsContext';
import EqualizerSheet from '../components/EqualizerSheet';
import { EQ_AVAILABLE, DATA_SAVER_AVAILABLE, LEVEL_AVAILABLE } from '../utils/playerExtras';
import { DEVICES_SUPPORTED } from '../../modules/audio-editor';
import { presetName } from '../utils/eqPresets';
import { useLocalMusic, LOCAL_SUPPORTED, MIN_LENGTH_OPTIONS } from '../context/LocalMusicContext';
import { createBackup, pickBackup, getAutoBackup, setAutoBackup, shareBackup, SHARE_BACKUP_SUPPORTED,
  accountBackupState, setAccountBackupState, backupToAccount, accountBackups, restoreFromAccount, deviceKindLabel } from '../utils/backup';
import { useAuth } from '../context/AuthContext';
import { FOLDERS_SUPPORTED, folderName } from '../utils/textFile';
import { LOCK_SUPPORTED, canLock, unlock } from '../utils/appLock';
import { toast, confirmAction } from '../utils/platform';
import { VISUALIZER_SUPPORTED, allowVisualizer } from '../components/Visualizer';
import { STILLNESS_SUPPORTED, wallpaperColors } from '../../modules/audio-editor';
import { STILL_MINUTES } from '../components/SleepDetector';
import { ALARM_SUPPORTED, scheduleAlarm, openAlarmSettings, alarmLabel } from '../utils/wakeAlarm';
import { useLibrary } from '../context/LibraryContext';
import { appVersionLong } from '../utils/appVersion';
import { crashReportsOn, setCrashReports } from '../utils/crashReports';
import { tr, LANGUAGES, language, setLanguage } from '../i18n';

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Chips({ options, value, label, onChange }) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Pressable key={o} onPress={() => onChange(o)} style={[styles.chip, value === o && styles.chipOn]}>
          <Text style={[styles.chipText, value === o && { color: colors.onAccent }]}>{label(o)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Link({ icon, title, sub, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={22} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
    </Pressable>
  );
}

// Settings → Crash reports (utils/crashReports.js): on unless turned off here.
function CrashReportsSwitch() {
  const [on, setOn] = useState(crashReportsOn);
  return (
    <SwitchRow title={tr("Send crash reports")}
      sub={tr("When something breaks, the error, app version and phone model are sent so it can be fixed. Nothing personal is sent.")}
      value={on} onChange={(v) => { setOn(v); setCrashReports(v); }} />
  );
}

function SwitchRow({ title, sub, value, onChange, style }) {
  return (
    <View style={[styles.switchRow, style]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
        thumbColor={value ? colors.accent : colors.textMuted} />
    </View>
  );
}

// Wake up to music: time, what to play, on/off. The alarm itself: utils/wakeAlarm.js.
function WakeUp() {
  const { alarm, set } = useSettings();
  const { playlists } = useLibrary();
  const a = alarm || { on: false, h: 7, m: 0, source: 'liked' };
  const change = (patch) => {
    const next = { ...a, ...patch };
    set({ alarm: next });
    if (!next.on) return;
    const r = scheduleAlarm(next);
    if (r === 'not-allowed') {
      toast(tr('Allow VibeRoom to set alarms, then switch it on again.'));
      set({ alarm: { ...next, on: false } });
      openAlarmSettings();
    } else if (r === 'set' && patch.on) toast(tr('Alarm set for {x}', { x: alarmLabel(next.h, next.m) }));
  };
  const step = (mins) => {
    const total = (((a.h * 60 + a.m + mins) % 1440) + 1440) % 1440;
    change({ h: Math.floor(total / 60), m: total % 60 });
  };
  const sources = [['liked', tr('Liked songs')], ['shuffle', tr('Shuffle all')], ...playlists.slice(0, 8).map((p) => [p.id, p.title])];
  return (
    <>
      <SwitchRow title={tr("Wake up to music")} sub={tr("Every day at this time, your music starts quietly and gets louder over 3 minutes.")}
        value={!!a.on} onChange={(v) => change({ on: v })} />
      <Text style={styles.time}>{alarmLabel(a.h, a.m)}</Text>
      <View style={styles.timeRow}>
        {[[-60, '−1 h'], [-5, '−5 m'], [5, '+5 m'], [60, '+1 h']].map(([d, l]) => (
          <Pressable key={l} onPress={() => step(d)} style={[styles.chip, styles.timeStep]} accessibilityRole="button">
            <Text style={styles.chipText}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <Chips options={sources.map((x) => x[0])} value={a.source} label={(k) => sources.find((x) => x[0] === k)?.[1] || k}
        onChange={(k) => change({ source: k })} />
    </>
  );
}

// Your account: a backup kept online, made every day by itself (components/AccountBackup.js).
function AccountBackupRow() {
  const { session } = useAuth();
  const [info, setInfo] = useState(null); // { backup, previous }
  const [state, setState] = useState(null); // { auto, last }
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!session) return;
    accountBackupState().then(setState);
    accountBackups(session).then(setInfo).catch(() => setInfo({ offline: true }));
  }, [session]);
  if (!session) {
    return <Text style={[styles.rowSub, { marginBottom: 14 }]}>{tr('Sign in to keep a backup in your account and get everything back on a new phone.')}</Text>;
  }
  const when = (x) => new Date(x).toLocaleDateString();
  const backUp = async () => {
    setBusy(true);
    try {
      await backupToAccount(session);
      setInfo(await accountBackups(session));
      setState(await accountBackupState());
      toast(tr('Backed up to your account'));
    } catch (e) {
      toast(e.message || tr('Couldn\'t make the backup. Try again.'));
    } finally { setBusy(false); }
  };
  const restore = (which) => {
    const b = which === 'previous' ? info?.previous : info?.backup;
    if (!b) return;
    confirmAction(tr('Restore this backup?'), tr('It was made on {when}. Your likes, playlists, stats and settings on this phone are replaced by the ones in it, and the app restarts.', { when: when(b.at) }), 'Restore', () => {
      restoreFromAccount(session, which).catch((e) => toast(e.message || tr('Couldn\'t restore the backup.')));
    });
  };
  const b = info?.backup;
  return (
    <View style={{ marginBottom: 18 }}>
      <SwitchRow title={tr('Back up to your account every day')}
        sub={info?.offline ? tr('No connection right now.')
          : b ? tr('Last backup {date} from {device}.', { date: when(b.at), device: deviceKindLabel(b.label) })
            : tr('Nothing backed up yet. On a new phone, sign in and VibeRoom offers to bring it all back.')}
        value={state?.auto !== false} onChange={async (v) => setState(await setAccountBackupState({ auto: v }))} />
      <View style={styles.backupRow}>
        <Pressable onPress={backUp} disabled={busy} style={[styles.backupBtn, busy && { opacity: 0.5 }]} accessibilityRole="button">
          <Ionicons name="cloud-upload-outline" size={18} color={colors.onAccent} />
          <Text style={styles.backupText}>{tr('Back up now')}</Text>
        </Pressable>
        <Pressable onPress={() => restore()} disabled={!b} style={[styles.backupBtn, styles.backupGhost, !b && { opacity: 0.4 }]} accessibilityRole="button">
          <Ionicons name="cloud-download-outline" size={18} color={colors.text} />
          <Text style={[styles.backupText, { color: colors.text }]}>{tr('Restore')}</Text>
        </Pressable>
      </View>
      {!!info?.previous && (
        <Pressable onPress={() => restore('previous')} hitSlop={8} accessibilityRole="button" style={{ marginTop: 10 }}>
          <Text style={[styles.rowSub, { color: colors.accent }]}>{tr('Restore the one before ({date}, {device})', { date: when(info.previous.at), device: deviceKindLabel(info.previous.label) })}</Text>
        </Pressable>
      )}
      <Text style={[styles.rowTitle, { marginTop: 18 }]}>{tr('Backup file')}</Text>
    </View>
  );
}

// Backup: save likes, playlists, stats, hidden songs and settings to a file; restore from one.
function BackupButtons() {
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(null); // { uri, last, error } when weekly backups are on
  useEffect(() => { getAutoBackup().then(setAuto); }, []);
  const toggleAuto = async (on) => {
    setBusy(true);
    try {
      const next = await setAutoBackup(on);
      setAuto(next);
      if (on && next?.last) toast(tr('Backed up to {x}', { x: folderName(next.uri) }));
      else if (on && !next) toast(tr('Pick a folder to turn on weekly backups'));
    } finally { setBusy(false); }
  };
  const backUp = async () => {
    setBusy(true);
    try {
      const done = await createBackup();
      if (done) toast(tr('Saved {done}', { done: done.name }));
    } catch (e) {
      toast(tr('Couldn\'t save the backup. Try another folder.'));
    } finally { setBusy(false); }
  };
  const toDrive = async () => {
    setBusy(true);
    try {
      await shareBackup();
    } catch (e) {
      toast(tr('Couldn\'t make the backup. Try again.'));
    } finally { setBusy(false); }
  };
  const restore = async () => {
    try {
      const b = await pickBackup();
      if (!b) return;
      const when = b.createdAt ? new Date(b.createdAt).toLocaleString() : 'an earlier date';
      confirmAction(tr('Restore this backup?'), tr('It was made on {when}. Your likes, playlists, stats and settings on this phone are replaced by the ones in it, and the app restarts.', { when }), 'Restore', () => {
        b.apply().catch(() => toast(tr('Couldn\'t restore the backup.')));
      });
    } catch (e) {
      toast(e.message || tr('Couldn\'t read that file.'));
    }
  };
  return (
    <>
      <AccountBackupRow />
      <Text style={styles.rowSub}>{tr('Likes, playlists, recently played, stats, hidden songs, fixed song details and settings, in one file. Keep it safe to move to a new phone. Songs and videos aren\'t in it.')}</Text>
      <View style={styles.backupRow}>
        <Pressable onPress={backUp} disabled={busy} style={[styles.backupBtn, busy && { opacity: 0.5 }]} accessibilityRole="button">
          <Ionicons name="cloud-download-outline" size={18} color={colors.onAccent} />
          <Text style={styles.backupText}>{tr("Back up now")}</Text>
        </Pressable>
        <Pressable onPress={restore} style={[styles.backupBtn, styles.backupGhost]} accessibilityRole="button">
          <Ionicons name="refresh" size={18} color={colors.text} />
          <Text style={[styles.backupText, { color: colors.text }]}>{tr("Restore")}</Text>
        </Pressable>
      </View>
      {SHARE_BACKUP_SUPPORTED && (
        <>
          <Pressable onPress={toDrive} disabled={busy} style={[styles.backupBtn, styles.backupGhost, { marginTop: 10, flex: 0 }, busy && { opacity: 0.5 }]} accessibilityRole="button">
            <Ionicons name="logo-google" size={18} color={colors.text} />
            <Text style={[styles.backupText, { color: colors.text }]}>{tr("Save to Google Drive")}</Text>
          </Pressable>
          <Text style={[styles.rowSub, { marginTop: 6 }]}>{tr("Pick Drive in the share menu. To restore it on a new phone, tap Restore and choose Drive in the file picker.")}</Text>
        </>
      )}
      {FOLDERS_SUPPORTED && (
        <View style={[styles.switchRow, { marginTop: 14 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{tr("Back up every week")}</Text>
            <Text style={styles.rowSub}>
              {!auto ? tr('Saves the backup by itself once a week, in a folder you pick (replacing last week\'s).')
                : auto.error ? tr('Couldn\'t save the last backup in {x}. Turn this off and on to pick the folder again.', { x: folderName(auto.uri) })
                  : `${tr('In {folder}', { folder: folderName(auto.uri) })}${auto.last ? ` · ${tr('last backup {date}', { date: new Date(auto.last).toLocaleDateString() })}` : ''}`}
            </Text>
          </View>
          <Switch
            value={!!auto}
            disabled={busy}
            onValueChange={toggleAuto}
            trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
            thumbColor={auto ? colors.accent : colors.textMuted}
          />
        </View>
      )}
    </>
  );
}

// App lock: off, the whole app, or only the hidden songs list. Changing it asks for the lock first.
const LOCK_OPTIONS = ['off', 'app', 'hidden'];
const LOCK_LABELS = { off: tr('Off'), app: tr('Whole app'), hidden: tr('Hidden songs only') };
function LockChoice() {
  const { lock, set } = useSettings();
  const choose = async (next) => {
    if (next === lock) return;
    if (next !== 'off' && !(await canLock())) {
      toast(tr('Set up a fingerprint, face or screen lock PIN on your phone first.'));
      return;
    }
    if (await unlock(next === 'off' ? tr('Turn off the app lock') : tr('Confirm it\'s you'))) set({ lock: next });
  };
  return (
    <>
      <Text style={styles.rowTitle}>{tr("App lock")}</Text>
      <Text style={styles.rowSub}>{tr("Uses your phone's fingerprint, face or screen-lock PIN. \"Whole app\" asks when VibeRoom opens or comes back after a minute away.")}</Text>
      <Chips options={LOCK_OPTIONS} value={lock} label={(v) => LOCK_LABELS[v]} onChange={choose} />
    </>
  );
}

// With the lock on "Hidden songs only" (or "Whole app"), the hidden list shows after unlocking.
function HiddenGate() {
  const { lock } = useSettings();
  const [open, setOpen] = useState(false);
  if (!LOCK_SUPPORTED || lock === 'off' || open) return <HiddenList />;
  return (
    <Pressable onPress={async () => { if (await unlock(tr('Show hidden songs'))) setOpen(true); }} style={[styles.backupBtn, styles.backupGhost, { alignSelf: 'flex-start' }]} accessibilityRole="button">
      <Ionicons name="lock-closed-outline" size={18} color={colors.text} />
      <Text style={[styles.backupText, { color: colors.text }]}>{tr("Unlock to see hidden songs")}</Text>
    </Pressable>
  );
}

// Songs: leave out files shorter than a length (notification sounds, short clips).
function ShortFiles() {
  const { minLength, setMinLength } = useLocalMusic();
  return (
    <>
      <Text style={styles.rowTitle}>{tr("Ignore files shorter than")}</Text>
      <Text style={styles.rowSub}>{tr("Keeps notification sounds and short clips out of your songs. WhatsApp audio and recordings aren't affected.")}</Text>
      <Chips options={MIN_LENGTH_OPTIONS} value={minLength} label={(s) => (s ? `${s / 60} min` : '30 s')} onChange={setMinLength} />
    </>
  );
}

// Songs and folders hidden from Audio (and from Shuffle), with a button to show each again.
function HiddenList() {
  const { hiddenSongs, hiddenFolders, unhideSong, unhideFolder } = useLocalMusic();
  if (!hiddenSongs.length && !hiddenFolders.length) {
    return <Text style={styles.rowSub}>{tr("Nothing hidden. Hide a song from its ••• menu, or a folder by long-pressing it in Audio → Folders.")}</Text>;
  }
  const row = (key, icon, title, onShow) => (
    <View key={key} style={styles.hiddenRow}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text numberOfLines={1} style={[styles.rowTitle, { flex: 1, fontWeight: '600' }]}>{title}</Text>
      <Pressable onPress={onShow} hitSlop={8} style={styles.showBtn}><Text style={styles.showText}>{tr("Show")}</Text></Pressable>
    </View>
  );
  return (
    <>
      {hiddenFolders.map((f) => row(`f-${f}`, 'folder-outline', f, () => unhideFolder(f)))}
      {hiddenSongs.map((t) => row(t.id, 'musical-note-outline', `${t.title} · ${t.artist}`, () => unhideSong(t.id)))}
    </>
  );
}

// Theme: a ready-made pair, or any primary with any secondary. Applying restarts the app, since
// every screen's colors are set when it starts.
function ThemePicker() {
  const [pick, setPick] = useState(themeChoice);
  const changed = pick.primary !== themeChoice.primary || pick.secondary !== themeChoice.secondary || pick.mode !== themeChoice.mode;
  const preset = THEMES.find((t) => t.primary === pick.primary && t.secondary === pick.secondary);
  // Android 12+: the colours of the wallpaper, kept in step with it each time the app starts.
  const [wall] = useState(() => wallpaperColors());
  const wallOn = pick.id === 'wallpaper';
  const changed2 = changed || (wallOn !== (themeChoice.id === 'wallpaper'));
  const apply = () => {
    const id = wallOn ? 'wallpaper' : preset?.id || 'custom';
    saveThemeChoice({ id, primary: pick.primary, secondary: pick.secondary, mode: pick.mode });
    restartApp();
  };
  const swatchRow = (list, value, onPick, check) => (
    <View style={styles.swatches}>
      {list.map((c) => (
        <Pressable key={c} onPress={() => onPick(c)} accessibilityLabel={c} accessibilityState={{ selected: value === c }}
          style={[styles.swatch, { backgroundColor: c }, value === c && styles.swatchOn]}>
          {value === c && <Ionicons name="checkmark" size={16} color={check} />}
        </Pressable>
      ))}
    </View>
  );
  return (
    <>
      <Text style={styles.rowTitle}>{tr("Appearance")}</Text>
      <Chips options={['dark', 'light']} value={pick.mode} label={(m) => (m === 'dark' ? tr('🌙 Dark') : tr('☀️ Light'))}
        onChange={(m) => setPick((p) => ({ ...p, mode: m, ...(p.id === 'wallpaper' && wall ? { primary: m === 'light' ? wall.light : wall.primary } : null) }))} />
      <Text style={[styles.rowTitle, { marginTop: 16, marginBottom: 10 }]}>{tr("Colors")}</Text>
      <View style={styles.themes}>
        {!!wall && (
          <Pressable onPress={() => setPick((p) => ({ ...p, id: 'wallpaper', primary: p.mode === 'light' ? wall.light : wall.primary, secondary: wall.secondary }))}
            style={[styles.theme, wallOn && { borderColor: wall.primary }]} accessibilityState={{ selected: wallOn }}>
            <View style={styles.themeDots}>
              <View style={[styles.themeDot, { backgroundColor: wall.primary }]} />
              <View style={[styles.themeDot, { backgroundColor: wall.secondary, marginLeft: -8 }]} />
            </View>
            <Text style={[styles.themeName, wallOn && { color: wall.primary }]}>{tr("Wallpaper")}</Text>
          </Pressable>
        )}
        {THEMES.map((t) => {
          const on = !wallOn && preset?.id === t.id;
          return (
            <Pressable key={t.id} onPress={() => setPick((p) => ({ ...p, id: t.id, primary: t.primary, secondary: t.secondary }))}
              style={[styles.theme, on && { borderColor: t.primary }]} accessibilityState={{ selected: on }}>
              <View style={styles.themeDots}>
                <View style={[styles.themeDot, { backgroundColor: t.primary }]} />
                <View style={[styles.themeDot, { backgroundColor: t.secondary, marginLeft: -8 }]} />
              </View>
              <Text style={[styles.themeName, on && { color: t.primary }]}>{t.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.rowTitle, { marginTop: 16 }]}>{tr("Primary color")}</Text>
      <Text style={styles.rowSub}>{tr("Buttons, highlights, the play button.")}</Text>
      {swatchRow(PRIMARY_SWATCHES, pick.primary, (c) => setPick((p) => ({ ...p, id: 'custom', primary: c })), '#000')}
      <Text style={[styles.rowTitle, { marginTop: 14 }]}>{tr("Secondary color")}</Text>
      <Text style={styles.rowSub}>{tr("The mini player, switches, backgrounds.")}</Text>
      {swatchRow(SECONDARY_SWATCHES, pick.secondary, (c) => setPick((p) => ({ ...p, id: 'custom', secondary: c })), '#fff')}

      <View style={[styles.preview, { backgroundColor: pick.mode === 'light' ? '#F6F6F8' : '#0E0E10', borderWidth: 2, borderColor: pick.secondary }]}>
        <View style={[styles.previewPlay, { backgroundColor: pick.primary }]}>
          <Ionicons name="play" size={18} color="#000" style={{ marginLeft: 2 }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.previewTitle, { color: pick.mode === 'light' ? '#111114' : '#fff' }]}>{tr("Preview")}</Text>
          <Text style={[styles.previewSub, { color: pick.primary }]}>{preset ? preset.name : 'Custom'}</Text>
        </View>
      </View>
      {changed2 && (
        <Pressable onPress={apply} style={[styles.applyBtn, { backgroundColor: pick.primary }]} accessibilityRole="button">
          <Text style={styles.applyText}>{tr("Apply theme")}</Text>
        </Pressable>
      )}
      {changed2 && <Text style={[styles.rowSub, { textAlign: 'center' }]}>{tr("The app restarts to change its colors.")}</Text>}
    </>
  );
}

export default function SettingsScreen({ navigation }) {
  const { transitions, dataSaver, speed, eqOn, eqBands, crossfade, resumeLong, levelOn, levelSongs, skipSilence, resumeOnConnect, visualizer, sleepDetect, lockLyrics, findCovers, set } = useSettings();
  const [eqMenu, setEqMenu] = useState(false);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={28} color={colors.text} />
        </Pressable>
        <Text style={styles.h1}>{tr("Settings")}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Section title={tr('Language')}>
          <View style={styles.chips}>
            {LANGUAGES.map((l) => (
              <Pressable key={l.id} onPress={() => l.id !== language && setLanguage(l.id)}
                style={[styles.chip, language === l.id && styles.chipOn]} accessibilityRole="button"
                accessibilityState={{ selected: language === l.id }} accessibilityLabel={l.english || l.label}>
                <Text style={[styles.chipText, language === l.id && { color: colors.onAccent }]}>{l.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.rowSub, { marginTop: 8 }]}>{tr('The app restarts in the new language.')}</Text>
        </Section>

        <Section title={tr("Playback")}>
          <Text style={styles.rowTitle}>{tr("Crossfade")}</Text>
          <Text style={styles.rowSub}>{tr("The end of a song blends into the start of the next one, with no silence between them.")}</Text>
          <Chips options={CROSSFADE_OPTIONS} value={crossfade} label={(s) => (s ? `${s} s` : tr('Off'))} onChange={(s) => set({ crossfade: s })} />

          {!crossfade && (
            <>
              <Text style={[styles.rowTitle, { marginTop: 18 }]}>{tr("Smooth transitions")}</Text>
              <Text style={styles.rowSub}>{tr("Each song fades out at the end and the next one fades in.")}</Text>
              <Chips options={TRANSITION_OPTIONS} value={transitions} label={(s) => (s ? `${s} s` : tr('Off'))} onChange={(s) => set({ transitions: s })} />
            </>
          )}

          <SwitchRow style={{ marginTop: 18 }} title={tr('Same volume for every song')}
            sub={tr("Loud songs are turned down to match the rest, so you don't keep reaching for the volume. Each song is measured once, the first time it plays.")}
            value={levelSongs !== false} onChange={(v) => set({ levelSongs: v })} />
          <SwitchRow style={{ marginTop: 18 }} title={tr('Skip silence')}
            sub={tr('Silent starts and endings of songs are skipped, and the crossfade begins where the music really ends.')}
            value={skipSilence !== false} onChange={(v) => set({ skipSilence: v })} />

          {DEVICES_SUPPORTED && (
            <View style={[styles.switchRow, { marginTop: 18 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("Play when headphones connect")}</Text>
                <Text style={styles.rowSub}>{tr("Carries on playing when headphones, a Bluetooth speaker or your car connect. Unplugging always pauses.")}</Text>
              </View>
              <Switch
                value={resumeOnConnect}
                onValueChange={(v) => set({ resumeOnConnect: v })}
                trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
                thumbColor={resumeOnConnect ? colors.accent : colors.textMuted}
              />
            </View>
          )}

          {LEVEL_AVAILABLE && (
            <View style={[styles.switchRow, { marginTop: 18 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr('Even out loud and quiet parts')}</Text>
                <Text style={styles.rowSub}>{tr('Also evens out loud and quiet moments inside a song while it plays, good for noisy places. Needs Android 9 or newer.')}</Text>
              </View>
              <Switch
                value={levelOn}
                onValueChange={(v) => set({ levelOn: v })}
                trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
                thumbColor={levelOn ? colors.accent : colors.textMuted}
              />
            </View>
          )}

          <View style={[styles.switchRow, { marginTop: 18 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{tr("Continue long files")}</Text>
              <Text style={styles.rowSub}>{tr("Recordings, audiobooks and other files over 10 minutes carry on where you stopped.")}</Text>
            </View>
            <Switch
              value={resumeLong}
              onValueChange={(v) => set({ resumeLong: v })}
              trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
              thumbColor={resumeLong ? colors.accent : colors.textMuted}
            />
          </View>

          {Platform.OS !== 'web' && (
            <SwitchRow style={{ marginTop: 18 }} title={tr("Lyrics on the lock screen")}
              sub={tr("For songs with timed lyrics, the line being sung shows on the lock screen, in the notification and in the car.")}
              value={!!lockLyrics} onChange={(v) => set({ lockLyrics: v })} />
          )}

          {VISUALIZER_SUPPORTED && (
            <SwitchRow style={{ marginTop: 18 }} title={tr("Music visualizer")}
              sub={tr("Bars that move with the music over the cover. Android asks for the microphone, but nothing is recorded.")}
              value={!!visualizer}
              onChange={async (v) => {
                if (v && !(await allowVisualizer())) { toast(tr('The visualizer needs that permission.')); return; }
                set({ visualizer: v });
              }} />
          )}

          <Text style={[styles.rowTitle, { marginTop: 18 }]}>{tr("Playback speed")}</Text>
          <Text style={styles.rowSub}>{tr("Also in the player (the speed button).")}</Text>
          <Chips options={SPEED_OPTIONS} value={speed} label={(s) => `${s}×`} onChange={(s) => set({ speed: s })} />

          {EQ_AVAILABLE && (
            <View style={{ marginTop: 10 }}>
              <Link icon="options-outline" title={tr("Equalizer")} sub={eqOn ? tr('On · {x}', { x: presetName(eqBands) }) : tr('Off · bass, treble and presets')} onPress={() => setEqMenu(true)} />
            </View>
          )}
        </Section>

        {(ALARM_SUPPORTED || STILLNESS_SUPPORTED) && (
          <Section title={tr("Night & morning")}>
            {STILLNESS_SUPPORTED && (
              <SwitchRow title={tr("Sleep detection")}
                sub={tr('From 10 PM to 6 AM, if your phone lies still for {STILL_MINUTES} minutes while music plays, it fades out and stops.', { STILL_MINUTES })}
                value={!!sleepDetect} onChange={(v) => set({ sleepDetect: v })} style={{ marginBottom: 18 }} />
            )}
            {ALARM_SUPPORTED && <WakeUp />}
          </Section>
        )}

        {DATA_SAVER_AVAILABLE && (
          <Section title={tr("Data")}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("Data saver")}</Text>
                <Text style={styles.rowSub}>
                  {tr('On mobile data, load only a little ahead instead of the whole song and the next one. Uses less data; songs may pause on a weak signal. Wi-Fi is not affected.')}
                </Text>
              </View>
              <Switch
                value={dataSaver}
                onValueChange={(v) => set({ dataSaver: v })}
                trackColor={{ true: colors.accentDark, false: colors.surfaceHigh }}
                thumbColor={dataSaver ? colors.accent : colors.textMuted}
              />
            </View>
          </Section>
        )}

        <Section title={tr("Backup")}>
          <BackupButtons />
        </Section>

        {LOCAL_SUPPORTED && (
          <Section title={tr("Covers")}>
            <SwitchRow title={tr("Find missing covers")}
              sub={tr("Songs without a picture get their real cover from Apple's music catalogue. Only the song's title and artist are sent.")}
              value={findCovers !== false} onChange={(v) => set({ findCovers: v })} />
          </Section>
        )}

        {LOCAL_SUPPORTED && (
          <Section title={tr("Short files")}>
            <ShortFiles />
          </Section>
        )}

        {LOCK_SUPPORTED && (
          <Section title={tr("Privacy")}>
            <LockChoice />
          </Section>
        )}

        <Section title={tr("Crash reports")}>
          <CrashReportsSwitch />
        </Section>

        <Section title={tr("Hidden songs & folders")}>
          <HiddenGate />
        </Section>

        <Section title={tr("Theme")}>
          <ThemePicker />
        </Section>

        <Section title={tr("More")}>
          <Link icon="stats-chart" title={tr("Your VibeRoom")} sub={tr("Your top songs, artists and listening time")} onPress={() => navigation.navigate('Stats')} />
        </Section>

        <Text style={styles.version} selectable>
          {`VibeRoom ${appVersionLong}`}{Updates.runtimeVersion ? ` · runtime ${Updates.runtimeVersion.slice(0, 7)}` : ''}
        </Text>
      </ScrollView>
      {EQ_AVAILABLE && <EqualizerSheet visible={eqMenu} onClose={() => setEqMenu(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '800' },
  body: { padding: 16, paddingBottom: 40, gap: 16 },
  section: { backgroundColor: colors.surface, borderRadius: 12, padding: 16 },
  sectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 12 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  rowSub: { color: colors.textMuted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  timeRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  timeStep: { minWidth: 52, minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' },
  time: { color: colors.text, fontSize: 26, fontWeight: '800', textAlign: 'center', marginTop: 12, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.textDim, paddingHorizontal: 14, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  backupRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  backupBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 22, paddingVertical: 11, backgroundColor: colors.accent },
  backupGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.textDim },
  backupText: { color: colors.onAccent, fontWeight: '800', fontSize: 14 },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  showBtn: { borderRadius: 14, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 4 },
  showText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  theme: { width: '23%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.surfaceHigh },
  themeDots: { flexDirection: 'row' },
  themeDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.surfaceHigh },
  themeName: { color: colors.text, fontSize: 12, fontWeight: '700' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.15)' },
  swatchOn: { borderColor: colors.text },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, padding: 12, borderRadius: 10 },
  previewPlay: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  previewTitle: { color: '#fff', fontSize: 14, fontWeight: '800' },
  previewSub: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  applyBtn: { marginTop: 14, borderRadius: 22, paddingVertical: 12, alignItems: 'center' },
  applyText: { color: '#000', fontWeight: '800', fontSize: 15 },
  version: { color: colors.textDim, fontSize: 12, textAlign: 'center' },
});
