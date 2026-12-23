import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePreventRemove } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Asset } from 'expo-media-library';
import AudioEditor from '../../modules/audio-editor';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useVideos } from '../context/VideosContext';
import { tr } from '../i18n';
import { colors } from '../theme';
import { holdMeasuring } from '../utils/loudness';
import { parseLyricsFile, saveImportedLyrics } from '../utils/lyrics';
import { hasMediaHeader, parseDirectMediaLink } from '../utils/directMedia';

const LYRICS_LIMIT = 256 * 1024;
const FORMATS = [
  { key: 'both', label: 'Video and audio', detail: 'MP4 + M4A' },
  { key: 'video', label: 'Video only', detail: 'MP4' },
  { key: 'audio', label: 'Audio only', detail: 'M4A' },
];

function removeTemp(entry) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Android can reclaim files left in the cache.
  }
}

async function savePickedVideo(source, title) {
  const dir = new Directory(Paths.cache, `media-import-${Date.now()}`);
  dir.create();
  try {
    const output = new File(dir, `${title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 80).trim() || 'Video'}.mp4`);
    await new File(source).copy(output);
    await Asset.create(output.uri);
  } finally {
    removeTemp(dir);
  }
}

async function isDownloadedMedia(file, extension) {
  const handle = file.open();
  try {
    return hasMediaHeader(await handle.readBytes(12), extension);
  } finally {
    handle.close();
  }
}

async function saveAudio(source, title) {
  holdMeasuring(true);
  try {
    const { durationMs } = await AudioEditor.analyze(source);
    return await AudioEditor.exportEdit(source, {
      startMs: 0, endMs: Math.max(500, Math.ceil(durationMs)), name: title, kind: 'music',
    });
  } finally {
    holdMeasuring(false);
  }
}

function FileButton({ icon, title, detail, disabled, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.fileButton, disabled && styles.disabled]}>
      <Ionicons name={icon} size={23} color={colors.accent} />
      <View style={styles.fileText}>
        <Text style={styles.label}>{title}</Text>
        <Text numberOfLines={2} style={styles.secondary}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

export default function MediaImportScreen({ navigation }) {
  const local = useLocalMusic();
  const videos = useVideos();
  const pending = useRef(false);
  const downloadController = useRef(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null);
  const [linkText, setLinkText] = useState('');
  const [download, setDownload] = useState(null);
  const [format, setFormat] = useState('both');
  const [lyrics, setLyrics] = useState(null);
  const [saved, setSaved] = useState({});
  const [error, setError] = useState('');

  usePreventRemove(busy, () => {});
  const sourceUri = picked?.uri;
  useEffect(() => () => {
    if (sourceUri) removeTemp(new File(sourceUri));
  }, [sourceUri]);

  const hasLink = !!linkText.trim();
  const link = hasLink ? parseDirectMediaLink(linkText) : null;
  const source = hasLink ? link : picked;
  const mp3 = link?.extension === 'mp3';
  const wantsAudio = mp3 || format !== 'video';
  const needsVideo = !mp3 && format !== 'audio' && !saved.video;
  const needsAudio = wantsAudio && !saved.audio;
  const needsLyrics = wantsAudio && !!lyrics && saved.lyrics !== lyrics;
  const canSave = !!source && (needsVideo || needsAudio || needsLyrics);

  const resetOutputs = () => {
    setLyrics(null);
    setSaved({});
    setError('');
  };

  const changeLink = (text) => {
    setLinkText(text);
    if (text.trim()) setPicked(null);
    resetOutputs();
  };

  const run = async (work, failure) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch {
      setError(tr(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const pickVideo = () => run(async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!/\.mp4$/i.test(asset.name)) {
      removeTemp(new File(asset.uri));
      setError(tr('Choose an MP4 video.'));
      return;
    }
    setLinkText('');
    setPicked(asset);
    resetOutputs();
  }, 'Could not open the video.');

  const pickLyrics = () => run(async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    const file = new File(asset.uri);
    try {
      if (asset.size > LYRICS_LIMIT || file.size > LYRICS_LIMIT) {
        setError(tr('Choose a lyrics file smaller than 256 KB.'));
        return;
      }
      const parsed = parseLyricsFile(asset.name, await file.text());
      if (!parsed?.lines.some((line) => line.text.trim())) {
        setError(tr('Choose a readable LRC, TXT, SRT, or VTT file.'));
        return;
      }
      setLyrics({ name: asset.name, parsed });
    } finally {
      removeTemp(file);
    }
  }, 'Could not open the lyrics file.');

  const importOutputs = async (uri) => {
    const title = link?.title || picked?.name.replace(/\.mp4$/i, '').trim() || tr('Imported video');
    const errors = [];
    let audio = saved.audio;
    if (needsVideo) {
      try {
        if (link) await Asset.create(uri);
        else await savePickedVideo(uri, title);
        setSaved((current) => ({ ...current, video: true }));
        if (videos.access === 'granted') void videos.refresh();
      } catch {
        errors.push(tr('Could not save the MP4 video.'));
      }
    }
    if (needsAudio) {
      try {
        if (mp3) {
          const asset = await Asset.create(uri);
          audio = { uri: asset.id };
        } else {
          audio = await saveAudio(uri, title);
        }
        setSaved((current) => ({ ...current, audio }));
      } catch {
        errors.push(mp3 ? tr('Could not save the MP3 audio.') : tr('Could not extract audio. Check that the video has a readable audio track.'));
      }
    }
    if (needsLyrics && audio) {
      try {
        await saveImportedLyrics(audio.uri, lyrics.parsed);
        setSaved((current) => ({ ...current, lyrics }));
      } catch {
        errors.push(tr('The audio was saved, but its lyrics could not be attached. Try saving again.'));
      }
    }
    if (needsAudio && audio && local.status === 'ready') void local.rescan().catch(() => {});
    if (errors.length) setError(errors.join('\n'));
  };

  const save = () => run(async () => {
    if (!canSave) return;
    Keyboard.dismiss();
    if (!link || (!needsAudio && !needsVideo)) {
      await importOutputs(picked?.uri);
      return;
    }
    const dir = new Directory(Paths.cache, `media-link-${Date.now()}`);
    const controller = new AbortController();
    dir.create();
    try {
      downloadController.current = controller;
      setDownload({ percent: null });
      let file;
      try {
        file = await File.downloadFileAsync(link.url, new File(dir, link.name), {
          signal: controller.signal,
          onProgress: ({ bytesWritten, totalBytes }) => {
            if (totalBytes > 0) {
              const percent = Math.min(100, Math.floor(100 * bytesWritten / totalBytes));
              setDownload((current) => current?.percent === percent ? current : { percent });
            }
          },
        });
        if (controller.signal.aborted) return;
        if (!(await isDownloadedMedia(file, link.extension))) {
          setError(tr('This link did not return a readable MP4 or MP3 file.'));
          return;
        }
      } catch {
        if (!controller.signal.aborted) setError(tr('Could not download the file. Check the link and your connection, then try again.'));
        return;
      } finally {
        downloadController.current = null;
        setDownload(null);
      }
      if (!controller.signal.aborted) await importOutputs(file.uri);
    } finally {
      removeTemp(dir);
    }
  }, 'Could not save this import.');

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} disabled={busy} onPress={navigation.goBack} style={styles.close}>
          <Ionicons name="close" size={26} color={busy ? colors.textDim : colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>{tr('Import audio or video')}</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.label}>{tr('Paste a file link')}</Text>
        <TextInput accessibilityLabel={tr('Direct MP4 or MP3 link')} value={linkText} onChangeText={changeLink}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy}
          placeholder="https://…" placeholderTextColor={colors.textDim} style={styles.input} />
        {hasLink && !link && <Text style={styles.secondary}>{tr('Enter a direct HTTPS link ending in .mp4 or .mp3.')}</Text>}
        {!!link && <Text numberOfLines={2} style={styles.secondary}>{link.name}</Text>}
        <FileButton icon="film-outline" title={tr('Choose MP4 from phone')} detail={picked?.name || tr('Pick a video file')} disabled={busy} onPress={pickVideo} />
        <Text accessibilityRole="header" style={styles.section}>{tr('Save as')}</Text>
        <View accessibilityRole="radiogroup" style={styles.options}>
          {(mp3 ? [{ key: 'audio', label: 'Audio only', detail: 'MP3' }] : FORMATS).map(({ key, label, detail }) => {
            const checked = mp3 || key === format;
            return (
              <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked, disabled: busy }} disabled={busy}
                onPress={() => { setFormat(key); setError(''); }} style={styles.option}>
                <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={21} color={checked ? colors.accent : colors.textMuted} />
                <Text style={[styles.label, styles.fileText]}>{tr(label)}</Text>
                <Text style={styles.secondary}>{detail}</Text>
              </Pressable>
            );
          })}
        </View>
        {wantsAudio && (
          <>
            <FileButton icon="document-text-outline" title={tr('Attach lyrics (optional)')}
              detail={lyrics?.name || tr('LRC, TXT, SRT, or VTT')}
              disabled={busy || !source} onPress={pickLyrics} />
            {needsLyrics && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => setLyrics(saved.lyrics || null)} style={styles.link}>
                <Text style={styles.linkText}>{tr('Clear selected lyrics file')}</Text>
              </Pressable>
            )}
          </>
        )}
        <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy || !canSave }} disabled={busy || !canSave} onPress={save}
          style={[styles.save, (busy || !canSave) && styles.disabled]}>
          {busy && <ActivityIndicator color={colors.onAccent} />}
          <Text style={styles.saveText}>{busy ? tr('Working…') : link && (needsVideo || needsAudio) ? tr('Download to phone') : tr('Save to phone')}</Text>
        </Pressable>
        {download && (
          <View style={styles.download}>
            <Text style={styles.secondary}>{download.percent == null ? tr('Downloading…') : tr('Downloading… {n}%', { n: download.percent })}</Text>
            <Pressable accessibilityRole="button" onPress={() => downloadController.current?.abort()} style={styles.link}>
              <Text style={styles.linkText}>{tr('Cancel download')}</Text>
            </Pressable>
          </View>
        )}
        <View accessibilityLiveRegion="polite" style={styles.status}>
          {!!error && <Text style={styles.label}>{error}</Text>}
          {saved.video && <Text style={styles.secondary}>{tr('MP4 saved to your video library.')}</Text>}
          {!!saved.audio && <Text style={styles.secondary}>{mp3 ? tr('MP3 saved to your music library.') : tr('M4A saved to {folder}. You can also find it in Ringtones & edits.', { folder: saved.audio.folder })}</Text>}
          {!!saved.lyrics && <Text style={styles.secondary}>{tr('Lyrics are available offline in the song player.')}</Text>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  secondary: { color: colors.textMuted, fontSize: 14 },
  input: { backgroundColor: colors.surface, borderRadius: 16, minHeight: 52, paddingHorizontal: 14, color: colors.text, fontSize: 16 },
  download: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  section: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 6 },
  link: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  linkText: { color: colors.accent, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  fileButton: { backgroundColor: colors.surface, borderRadius: 16, gap: 12, padding: 14, flexDirection: 'row', alignItems: 'center' },
  fileText: { flex: 1, gap: 3 },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  options: { backgroundColor: colors.surface, borderRadius: 16, paddingVertical: 4 },
  option: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, gap: 10, flexDirection: 'row', alignItems: 'center' },
  save: { backgroundColor: colors.accent, borderRadius: 16, minHeight: 52, padding: 12, gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  saveText: { color: colors.onAccent, fontSize: 16, fontWeight: '800' },
  status: { gap: 5 },
});
