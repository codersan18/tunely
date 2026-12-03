// Reads a picked file (expo-document-picker asset) as text. textFile.web.js is the browser version.
import { File } from 'expo-file-system';

export function readTextFile(asset) {
  return new File(asset.uri).text();
}
