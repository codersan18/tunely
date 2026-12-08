// Where "On this phone" finds songs: Android's media library (the browser version, localSource.web.js,
// reads a music folder the person picks). Used by LocalMusicContext.
import { Linking, Platform } from 'react-native';
import {
  Album, Asset, AssetField, MediaType, Query, getPermissionsAsync, requestPermissionsAsync,
} from 'expo-media-library';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

export const LOCAL_SUPPORTED = Platform.OS === 'android';
export const PLACE = {
  title: 'Audio',
  where: 'on your phone',
  icon: 'phone-portrait',
  intro: 'Play the songs saved on your phone: Music, Download, WhatsApp audio and more. They play from your phone; nothing is copied or uploaded.',
  denied: 'VibeRoom isn\'t allowed to see the music on your phone. Turn on "Music and audio" in Settings → Permissions.',
  allow: 'Allow access',
  canChangeFolder: false,
};

const PAGE = 200;
const MIN_SECONDS = 30; // shorter files are ringtones, notification sounds and voice notes

// Android's media store always gives milliseconds (the docs say seconds). Guessing the unit from
// the size let sub-36 s ringtones through the MIN_SECONDS filter with hours-long lengths.
const toSeconds = (d) => (d > 0 ? d / 1000 : 0);

const fromPermission = (p) => (p.granted ? 'granted' : p.canAskAgain ? 'needs-permission' : 'denied');

/** 'granted' | 'needs-permission' | 'denied' */
export async function checkAccess() {
  return fromPermission(await getPermissionsAsync(false, ['audio']));
}

export async function requestAccess(current) {
  if (current === 'denied') { Linking.openSettings().catch(() => {}); return 'denied'; }
  return fromPermission(await requestPermissionsAsync(false, ['audio']));
}

export const changeFolder = null;

/** Delete a file from the phone (Android may ask the person to allow it). */
export async function deleteFile(id) {
  await new Asset(id).delete();
}

// Add from Google Drive (or any app in Android's file picker): the picked songs are saved to
// Music/VibeRoom on the phone, so they show up with the other songs and play without internet.
export const IMPORT_FOLDER = 'VibeRoom';
const EXT_OF = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };

// The picked file's own name (the picker's copy has a random one), safe for a file name, with an extension.
function nameFor(asset) {
  let name = (asset.name || 'Song').replace(/[\\/:*?"<>|]/g, '_').trim() || 'Song';
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += `.${EXT_OF[asset.mimeType] || 'mp3'}`;
  return name;
}

/**
 * Opens the file picker (Google Drive shows up there) and saves the picked songs to the phone.
 * `has(name)` says a song of that file name was already added; `onProgress(done, total)` follows
 * along; `cancelled()` stops before the next song. Resolves null if nothing was picked, else
 * { added, skipped, failed, cancelled }. Throws on phones older than Android 11.
 */
export async function importFiles(has = () => false, { onProgress = () => {}, cancelled = () => false } = {}) {
  if (Platform.Version < 30) throw new Error('Adding songs from Drive needs Android 11 or newer.');
  const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const out = { added: 0, skipped: 0, failed: 0, cancelled: 0 };
  const total = res.assets.length;
  onProgress(0, total);
  for (const [i, asset] of res.assets.entries()) {
    const picked = new File(asset.uri);
    if (cancelled()) {
      out.cancelled += 1;
      try { if (picked.exists) picked.delete(); } catch (e) { /* ignore */ }
      continue;
    }
    const name = nameFor(asset);
    let dir = null;
    try {
      if (has(name)) { out.skipped += 1; continue; }
      // Give the copy its real name: Android names the saved song after the file.
      dir = new Directory(Paths.cache, 'drive-import', `${Date.now()}-${i}`);
      dir.create({ intermediates: true, idempotent: true });
      const named = new File(dir, name);
      picked.moveSync(named);
      await Album.create(IMPORT_FOLDER, [named.uri]); // adds to Music/VibeRoom (makes it the first time)
      out.added += 1;
    } catch (e) {
      console.warn('Could not add', name, e);
      out.failed += 1;
    } finally {
      try { if (picked.exists) picked.delete(); } catch (e) { /* ignore */ }
      try { if (dir?.exists) dir.delete(); } catch (e) { /* ignore */ }
      onProgress(i + 1, total);
    }
  }
  return out;
}

// Run `fn` over `items`, a few at a time.
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

/** The audio files: [{ id, uri, path, filename, duration (s), modified }], newest first. */
export async function listFiles() {
  const all = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.AUDIO)
      .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
      .limit(PAGE)
      .offset(offset)
      .exeForMetadata();
    all.push(...page);
    if (page.length < PAGE) break;
  }
  const metas = all.filter((m) => toSeconds(m.duration) >= MIN_SECONDS);
  return (await inBatches(metas, 25, async (m) => {
    try {
      const uri = await new Asset(m.id).getUri();
      return { id: m.id, uri, path: uri, filename: m.filename, duration: toSeconds(m.duration), modified: m.modificationTime };
    } catch (e) { return null; }
  })).filter(Boolean);
}
