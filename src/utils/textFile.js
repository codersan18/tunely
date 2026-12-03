// Reads a picked file (expo-document-picker asset) as text. textFile.web.js is the browser version.
import { File } from 'expo-file-system';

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
