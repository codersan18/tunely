// Reads a picked file (expo-document-picker asset) as text. textFile.web.js is the browser version.
import { Directory, File } from 'expo-file-system';

export function readTextFile(asset) {
  return new File(asset.uri).text();
}

/** The text of the file next to `uri` with another extension (e.g. song.mp3 → song.lrc), or null. */
export async function readSiblingText(uri, ext) {
  try {
    if (typeof uri !== 'string' || !uri.startsWith('file://')) return null;
    const file = new File(uri.replace(/\.[^./]+$/, `.${ext}`));
    return file.exists ? await file.text() : null;
  } catch (e) {
    return null; // not allowed to read it, or not there
  }
}

/** Save text as a new file in a folder the person picks. Returns the file's name, or null if cancelled. */
export async function saveTextFile(name, text, mimeType = 'application/json') {
  let dir;
  try { dir = await Directory.pickDirectoryAsync(); } catch (e) { return null; } // cancelled
  if (!dir) return null;
  const file = dir.createFile(name, mimeType);
  file.write(text);
  return name;
}

// ---- a folder kept for later (automatic backups) ----
export const FOLDERS_SUPPORTED = true;

/** Pick a folder the app may write to from now on (Android keeps the permission). Its address, or null. */
export async function pickFolder() {
  try { const dir = await Directory.pickDirectoryAsync(); return dir?.uri || null; } catch (e) { return null; }
}

/** Write `text` as `name` in the folder `uri` (from pickFolder), replacing an older file of that name. */
export function writeToFolder(uri, name, text, mimeType = 'application/json') {
  const dir = new Directory(uri);
  try {
    dir.list().filter((f) => f instanceof File && f.name === name).forEach((f) => f.delete());
  } catch (e) { /* couldn't list it: a second copy is fine */ }
  dir.createFile(name, mimeType).write(text);
}

/** A short name for the folder `uri`, to show. */
export function folderName(uri) {
  try { return decodeURIComponent(uri).split(/[/:]/).filter(Boolean).pop() || 'your folder'; } catch (e) { return 'your folder'; }
}

