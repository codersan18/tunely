// Google Drive folders shared as "Anyone with the link": the backend lists them (it holds the
// Google API key, see backend/index.mjs → /drive/folder) and the songs stream straight from Drive.
// The folders someone added are remembered on this device.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from './catalog';

const SAVED_KEY = 'viberoom:driveFolders:v1'; // [{ id, rk, name, added }]

// Library → Google Drive is hidden for now (a shared folder shows every file in it, not just the
// songs). Set to true to show it again; everything else stays in place.
export const DRIVE_FOLDERS_ENABLED = false;

/** { id, rk } from a Drive folder link (or a bare folder id), or null if it isn't one. */
export function parseFolderLink(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  const rk = s.match(/[?&]resourcekey=([A-Za-z0-9_-]+)/i)?.[1] || '';
  const id = s.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1]
    || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/)?.[1]
    || (/^[A-Za-z0-9_-]{10,}$/.test(s) ? s : null);
  return id ? { id, rk } : null;
}

/** The folder's name, subfolders and songs. Throws with a message to show. */
export async function fetchFolder({ id, rk }, signal) {
  const qs = `id=${encodeURIComponent(id)}${rk ? `&rk=${encodeURIComponent(rk)}` : ''}`;
  let res;
  try {
    res = await fetch(`${API_URL}/drive/folder?${qs}`, { signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error('No internet connection. Try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || "Couldn't open that folder. Try again.");
  return data;
}

// "Artist - Title.mp3" -> { artist, title }; otherwise the file name is the title.
function fromName(name) {
  const base = (name || 'Song').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  return m ? { artist: m[1], title: m[2] } : { artist: '', title: base };
}

/** A file from fetchFolder -> the track shape the player uses. Streams from Drive. */
export function toDriveTrack(f, folderName) {
  const { artist, title } = fromName(f.name);
  const rk = f.rk ? `&resourcekey=${encodeURIComponent(f.rk)}` : '';
  return {
    id: `drive:${f.id}`,
    title,
    artist: artist || 'Unknown artist',
    album: folderName || '',
    artwork: null,
    // confirm=t skips Drive's "can't scan this file for viruses" page on big files.
    url: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(f.id)}&export=download&confirm=t${rk}`,
    drive: true,
  };
}

export async function savedFolders() {
  try { return JSON.parse((await AsyncStorage.getItem(SAVED_KEY)) || '[]'); } catch (e) { return []; }
}

async function writeFolders(list) {
  await AsyncStorage.setItem(SAVED_KEY, JSON.stringify(list)).catch(() => {});
  return list;
}

export async function saveFolder(folder) {
  const list = (await savedFolders()).filter((f) => f.id !== folder.id);
  return writeFolders([{ id: folder.id, rk: folder.rk || '', name: folder.name, added: Date.now() }, ...list]);
}

export async function removeFolder(id) {
  return writeFolders((await savedFolders()).filter((f) => f.id !== id));
}
