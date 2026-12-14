import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveSong, restore, removeSaved, deleteLocal } from '../utils/offline';
import { scoped, removeAllScopes } from '../utils/profileScope';
import { tr } from '../i18n';

// Everything the user owns: liked songs, their playlists and offline downloads.
// Saved to the phone with AsyncStorage so it survives app restarts, and synced with the account
// (components/LibrarySync.js): likes, playlists and recently played carry a time (`at` /
// `updatedAt`) and deletions are remembered in `removed`, so the newest change wins on every
// device. Downloads, and songs that are files on this device, stay on this device.
// Offline song files are handled by utils/offline.js (phone) / offline.web.js (browser).
// Each profile (context/ProfilesContext.js) has its own library on the device (utils/profileScope.js);
// downloads are files on this device, so they're shared by every profile.

const STORAGE_KEY = 'tunely:library:v2'; // per profile
const DOWNLOADS_KEY = 'tunely:downloads:v1'; // this device's downloads, for every profile
const OLD_STORAGE_KEY = 'tunely:library:v1';
const NO_REMOVED = { likes: {}, playlists: {} };
const isDeviceOnly = (t) => !!t?.local; // songs on this phone / computer and saved edits

// Downloads used to be saved inside the (main profile's) library: move them to their own key once.
async function loadDownloads() {
  const raw = await AsyncStorage.getItem(DOWNLOADS_KEY);
  if (raw) return JSON.parse(raw);
  const main = await AsyncStorage.getItem(STORAGE_KEY);
  const found = (main && JSON.parse(main).downloads) || {};
  await AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(found));
  return found;
}

/** Signing out: forget every profile's library on this device (downloads stay). */
export async function clearLibraryForSignOut() {
  try { await loadDownloads(); } catch (e) { /* nothing saved */ }
  await removeAllScopes([STORAGE_KEY]);
}

/** A profile was deleted: forget its library on this device. */
export const clearProfileLibrary = (profileId) => removeAllScopes([STORAGE_KEY], profileId);
const LibraryContext = createContext(null);

export function LibraryProvider({ children }) {
  // This provider is remounted for each profile (App.js), so the key is fixed for its lifetime.
  const storageKey = useMemo(() => scoped(STORAGE_KEY), []);
  const [ready, setReady] = useState(false);
  const [liked, setLiked] = useState([]);          // [track]
  const [playlists, setPlaylists] = useState([]);  // [{ id, title, createdAt, tracks: [track] }]
  const [downloads, setDownloads] = useState({});  // { [trackId]: { track, uri, size } }
  const [downloading, setDownloading] = useState({}); // { [trackId]: true }
  const [recent, setRecent] = useState([]);        // [track], most recent first
  const [removed, setRemoved] = useState(NO_REMOVED); // { likes: { id: time }, playlists: { id: time } }

  // ---- load once on startup ----
  useEffect(() => {
    (async () => {
      // One-time cleanup of data from the old online-catalogue version of the app.
      try {
        const old = await AsyncStorage.getItem(OLD_STORAGE_KEY);
        if (old) {
          Object.values(JSON.parse(old).downloads || {}).forEach((d) => {
            [d.uri, d.track?.artwork].forEach(deleteLocal);
          });
          await AsyncStorage.removeItem(OLD_STORAGE_KEY);
        }
        const keys = await AsyncStorage.getAllKeys();
        const stale = keys.filter((k) => k.startsWith('tunely:cache:v1:'));
        if (stale.length) await AsyncStorage.multiRemove(stale);
      } catch (e) { /* ignore */ }

      try {
        const raw = await AsyncStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw);
          setLiked(saved.liked || []);
          setPlaylists(saved.playlists || []);
          setRecent(saved.recent || []);
          setRemoved(saved.removed || NO_REMOVED);
        }
        // Drop download entries whose file has gone missing.
        const ok = {};
        await Promise.all(Object.entries(await loadDownloads()).map(async ([id, d]) => {
          const entry = await restore(d);
          if (entry) ok[id] = entry;
        }));
        setDownloads(ok);
      } catch (e) {
        console.warn('Could not load library', e);
      } finally {
        setReady(true);
      }
    })();
  }, [storageKey]);

  // ---- save whenever something changes (after the first load) ----
  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(storageKey, JSON.stringify({ liked, playlists, recent, removed })).catch(() => {});
  }, [ready, storageKey, liked, playlists, recent, removed]);
  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(DOWNLOADS_KEY, JSON.stringify(downloads)).catch(() => {});
  }, [ready, downloads]);


  // ---- recently played ----
  const addRecent = useCallback((track) => {
    const { qid, ...clean } = track; // queue key isn't part of the song
    setRecent((prev) => [{ ...clean, at: Date.now() }, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
  }, []);

  // ---- liked songs ----
  const likedIds = useMemo(() => new Set(liked.map((t) => t.id)), [liked]);
  const isLiked = useCallback((id) => likedIds.has(id), [likedIds]);
  const toggleLike = useCallback((track) => {
    const { qid, ...clean } = track;
    const now = Date.now();
    setLiked((prev) => {
      if (prev.some((t) => t.id === track.id)) {
        setRemoved((r) => ({ ...r, likes: { ...r.likes, [track.id]: now } }));
        return prev.filter((t) => t.id !== track.id);
      }
      return [{ ...clean, at: now }, ...prev];
    });
  }, []);

  // ---- playlists ----
  const createPlaylist = useCallback((title, firstTrack) => {
    const playlist = {
      id: `u-${Date.now()}`,
      title: title.trim() || tr('My Playlist #{x}', { x: Date.now() % 1000 }),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tracks: firstTrack ? [firstTrack] : [],
    };
    setPlaylists((prev) => [playlist, ...prev]);
    return playlist;
  }, []);

  const deletePlaylist = useCallback((id) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    setRemoved((r) => ({ ...r, playlists: { ...r.playlists, [id]: Date.now() } }));
  }, []);

  const renamePlaylist = useCallback((id, title) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, title, updatedAt: Date.now() } : p)));
  }, []);

  const addToPlaylist = useCallback((playlistId, track) => {
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId && !p.tracks.some((t) => t.id === track.id)
      ? { ...p, tracks: [...p.tracks, track], updatedAt: Date.now() }
      : p)));
  }, []);

  const removeFromPlaylist = useCallback((playlistId, trackId) => {
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId
      ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId), updatedAt: Date.now() }
      : p)));
  }, []);

  // ---- offline downloads ----
  const downloadsRef = useRef(downloads);
  downloadsRef.current = downloads;

  const isDownloaded = useCallback((id) => !!downloads[id], [downloads]);
  const isDownloading = useCallback((id) => !!downloading[id], [downloading]);

  const download = useCallback(async (track) => {
    if (downloadsRef.current[track.id] || downloading[track.id]) return;
    if (typeof track.url !== 'string' || track.local) return; // bundled files and songs on the phone are already offline
    setDownloading((d) => ({ ...d, [track.id]: true }));
    try {
      const entry = await saveSong(track);
      setDownloads((d) => ({ ...d, [track.id]: entry }));
    } catch (e) {
      console.warn('Download failed', track.title, e);
      throw e;
    } finally {
      setDownloading((d) => {
        const n = { ...d };
        delete n[track.id];
        return n;
      });
    }
  }, [downloading]);

  const downloadMany = useCallback(async (list) => {
    // One at a time, so we don't flood the network.
    for (const t of list) {
      try { await download(t); } catch (e) { /* keep going */ }
    }
  }, [download]);

  const removeDownload = useCallback((id) => {
    const entry = downloadsRef.current[id];
    if (entry) removeSaved(entry);
    setDownloads((d) => {
      const n = { ...d };
      delete n[id];
      return n;
    });
  }, []);

  // Playback uses the local file when a song is downloaded.
  const playableSource = useCallback((track) => {
    const local = downloadsRef.current[track.id];
    if (local) return { uri: local.uri };
    return typeof track.url === 'string' ? { uri: track.url } : track.url;
  }, []);

  // ---- account sync (components/LibrarySync.js) ----
  // What this device sends: everything except songs that only exist on this device.
  const syncState = useMemo(() => ({
    liked: liked.filter((t) => !isDeviceOnly(t)).map((t) => ({ ...t, at: t.at || 1 })),
    playlists: playlists.map((p) => ({ ...p, updatedAt: p.updatedAt || p.createdAt || 1 })),
    recent: recent.filter((t) => !isDeviceOnly(t)).map((t) => ({ ...t, at: t.at || 1 })),
    removed,
  }), [liked, playlists, recent, removed]);

  // The merged library from the account, plus this device's own songs.
  const applySync = useCallback((remote) => {
    const keepLocal = (mine, theirs, gone = {}) => [...theirs, ...mine.filter((t) => isDeviceOnly(t) && !(gone[t.id] >= (t.at || 0)))]
      .sort((a, b) => (b.at || 0) - (a.at || 0));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const nextRemoved = remote.removed || NO_REMOVED;
    setRemoved((cur) => (same(cur, nextRemoved) ? cur : nextRemoved));
    setLiked((cur) => { const next = keepLocal(cur, remote.liked || [], nextRemoved.likes); return same(cur, next) ? cur : next; });
    setPlaylists((cur) => (same(cur, remote.playlists || []) ? cur : remote.playlists || []));
    setRecent((cur) => { const next = keepLocal(cur, remote.recent || []).slice(0, 30); return same(cur, next) ? cur : next; });
  }, []);

  const downloadedTracks = useMemo(() => Object.values(downloads).map((d) => d.track), [downloads]);
  const downloadedBytes = useMemo(() => Object.values(downloads).reduce((s, d) => s + (d.size || 0), 0), [downloads]);

  // Only songs that can still play are shown: songs on the phone, and downloaded copies of songs
  // from the old online library (the rest stay saved, and in sync, but out of sight).
  const playsHere = useCallback((t) => t.local || isDeviceOnly(t) || isDownloaded(t.id), [isDownloaded]);
  const likedShown = useMemo(() => liked.filter(playsHere), [liked, playsHere]);
  const recentShown = useMemo(() => recent.filter(playsHere), [recent, playsHere]);
  const playlistsShown = useMemo(() => playlists.map((p) => ({ ...p, tracks: p.tracks.filter(playsHere) })), [playlists, playsHere]);

  const value = useMemo(() => ({
    ready,
    recent: recentShown, addRecent,
    liked: likedShown, isLiked, toggleLike,
    playlists: playlistsShown, createPlaylist, deletePlaylist, renamePlaylist, addToPlaylist, removeFromPlaylist,
    downloadedTracks, downloadedBytes, isDownloaded, isDownloading, download, downloadMany, removeDownload, playableSource, syncState, applySync,
  }), [ready, recentShown, addRecent, likedShown, isLiked, toggleLike, playlistsShown, createPlaylist, deletePlaylist, renamePlaylist, addToPlaylist,
    removeFromPlaylist, downloadedTracks, downloadedBytes, isDownloaded, isDownloading, download, downloadMany,
    removeDownload, playableSource, syncState, applySync]);

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}
