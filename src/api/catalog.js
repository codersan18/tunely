// Tunely's own song library, served by the Neon Function in /backend.
// Everyone who installs the app sees the same songs; only the admin can add or remove them.

import { uploadFile } from '../utils/files';

export const API_URL = 'https://br-polished-mud-azcthrf7-api.compute.c-3.ap-southeast-1.aws.neon.tech';

// Server song -> the track shape the player and UI use.
export function toTrack(s) {
  return {
    id: `song-${s.id}`,
    songId: s.id,
    title: s.title,
    artist: s.artist || 'Unknown artist',
    album: s.album || '',
    genre: s.genre || '',
    language: s.language || '',
    mood: s.mood || '',
    artwork: s.artwork || null,
    url: s.url,
    duration: s.duration,
    hash: s.hash,
    createdAt: s.createdAt,
  };
}

async function request(path, { method = 'GET', body, adminKey, signal } = {}) {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (adminKey) headers['x-admin-key'] = adminKey;
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: body && JSON.stringify(body), signal });
  let data = null;
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function fetchSongs(signal) {
  const { songs } = await request('/songs', { signal });
  return songs.map(toTrack);
}

// ---- plays, popular songs and song requests (anyone) ----

// Count one play of a library song. `device` is this install's random ID (utils/device.js);
// the server counts a song once per device per 10 minutes.
export function reportPlay(songId, device) {
  return request('/plays', { method: 'POST', body: { songId, device } });
}

// Count one play of a song saved on the phone, by its scrambled title + artist code
// (utils/songKey.js): the name itself never leaves the phone. Same 10-minute rule.
export function reportKeyPlay(songKey, device) {
  return request('/plays', { method: 'POST', body: { songKey, device } });
}

// Listeners of phone songs, by code (up to 500 at a time): { [songKey]: listeners }.
// days (1-90): count only plays from the last that many days.
export async function fetchKeyListeners(keys, signal, days) {
  const { keys: counts } = await request('/listeners', { method: 'POST', body: days ? { keys, days } : { keys }, signal });
  return counts || {};
}

// Most played library songs lately: [{ id: '<server song id>', plays }].
export async function fetchPopular(signal) {
  const { songs } = await request('/popular?days=7&limit=20', { signal });
  return songs;
}

// Listeners per library song (different devices that ever played it): [{ id: '<server song id>', listeners }].
export async function fetchListeners(signal) {
  const { songs } = await request('/listeners', { signal });
  return songs;
}

export function sendSongRequest(device, { title, artist, note }) {
  return request('/requests', { method: 'POST', body: { device, title, artist, note } });
}

// ---- admin ----

export async function listRequests(adminKey) {
  const { requests } = await request('/admin/requests', { adminKey });
  return requests;
}

export function setRequestDone(adminKey, id, done) {
  return request(`/admin/requests/${id}`, { method: 'PATCH', adminKey, body: { done } });
}

export function deleteRequest(adminKey, id) {
  return request(`/admin/requests/${id}`, { method: 'DELETE', adminKey });
}

export async function verifyAdmin(adminKey) {
  try {
    await request('/admin/verify', { method: 'POST', adminKey });
    return true;
  } catch (e) {
    if (e.status === 401) return false;
    throw e;
  }
}

export function deleteSong(adminKey, songId) {
  return request(`/admin/songs/${songId}`, { method: 'DELETE', adminKey });
}

// How full song storage is: { used, limit, percent, full }. Uploads are blocked when full (90%).
export function getStorage(adminKey) {
  return request('/admin/storage', { adminKey });
}

// Change a song's details. Only the fields given are changed.
export async function updateSong(adminKey, songId, fields) {
  const { song } = await request(`/admin/songs/${songId}`, { method: 'PATCH', adminKey, body: fields });
  return toTrack(song);
}

const extOf = (name = '') => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

// Uploads one song. Throws an error with .duplicate = true if it already exists.
// item: { uri, file?, name, mimeType, size, hash, title, artist, album, genre, cover?: { uri, file?, name, mimeType } }
// (file is the browser File object, only on the web)
export async function uploadSong(adminKey, item, onStage = () => {}) {
  onStage('Checking');
  const prep = await request('/admin/prepare', {
    method: 'POST',
    adminKey,
    body: {
      hash: item.hash,
      title: item.title,
      artist: item.artist,
      ext: extOf(item.name),
      size: item.size,
      artworkExt: item.cover ? extOf(item.cover.name) || 'jpg' : undefined,
    },
  }).catch((e) => {
    if (e.status === 409) e.duplicate = true;
    throw e;
  });

  onStage('Uploading');
  const audio = await uploadFile(item, prep.audioUploadUrl, item.mimeType || 'audio/mpeg');
  if (audio >= 300) throw new Error(`Upload failed (${audio})`);

  if (item.cover && prep.artworkUploadUrl) {
    onStage('Uploading cover');
    const art = await uploadFile(item.cover, prep.artworkUploadUrl, item.cover.mimeType || 'image/jpeg');
    if (art >= 300) throw new Error(`Cover upload failed (${art})`);
  }

  onStage('Saving');
  const { song } = await request('/admin/songs', {
    method: 'POST',
    adminKey,
    body: {
      hash: item.hash,
      title: item.title,
      artist: item.artist,
      album: item.album,
      genre: item.genre,
      language: item.language,
      mood: item.mood,
      size: item.size,
      audioKey: prep.audioKey,
      artworkKey: item.cover ? prep.artworkKey : undefined,
    },
  }).catch((e) => {
    if (e.status === 409) e.duplicate = true;
    throw e;
  });
  return toTrack(song);
}
