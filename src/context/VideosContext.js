import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  VIDEOS_SUPPORTED, checkAccess, requestAccess, changeFolder, listVideos, deleteFile,
} from '../utils/videoSource';
import { tr } from '../i18n';

// The Videos side of the app (Home → Videos): the videos on this phone (or the computer's chosen
// folder), grouped into folders like MX Player, and where each one was stopped (to resume).
// Loaded the first time Videos is opened.

const POSITIONS_KEY = 'viberoom:video-positions:v1'; // { [videoId]: seconds }
const MAX_POSITIONS = 300;
const LATER_KEY = 'viberoom:video-later:v1'; // [videoId, ...] "Watch later", newest first
const VideosContext = createContext(null);

export function VideosProvider({ children }) {
  const [access, setAccess] = useState('unknown'); // unknown | granted | needs-permission | denied
  const [videos, setVideos] = useState(null); // null until loaded
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const positions = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setVideos(await listVideos());
    } catch (e) {
      setError(e.message || tr('Couldn\'t read the videos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Called when Videos is shown: check access, then list (once; refresh() lists again).
  const start = useCallback(async () => {
    if (!VIDEOS_SUPPORTED) return;
    const a = await checkAccess().catch(() => 'needs-permission');
    setAccess(a);
    if (a === 'granted' && videos === null) await load();
  }, [videos, load]);

  const allow = useCallback(async () => {
    const a = await requestAccess(access).catch(() => 'needs-permission');
    setAccess(a);
    if (a === 'granted') await load();
  }, [access, load]);

  const pickFolder = useCallback(async () => {
    if (!changeFolder) return;
    const a = await changeFolder();
    setAccess(a);
    if (a === 'granted') await load();
  }, [load]);

  // Delete a video's file from the phone and take it off the list. Throws if it couldn't.
  const deleteVideo = useMemo(() => (deleteFile
    ? async (video) => { await deleteFile(video.id); setVideos((list) => (list || []).filter((v) => v.id !== video.id)); }
    : null), []);

  // Folders, biggest first: [{ name, videos: [...] }]
  const folders = useMemo(() => {
    const map = new Map();
    for (const v of videos || []) {
      if (!map.has(v.folder)) map.set(v.folder, []);
      map.get(v.folder).push(v);
    }
    return [...map.entries()].map(([name, list]) => ({ name, videos: list }))
      .sort((a, b) => b.videos.length - a.videos.length || a.name.localeCompare(b.name));
  }, [videos]);

  const loadPositions = useCallback(async () => {
    if (positions.current) return positions.current;
    try { positions.current = JSON.parse((await AsyncStorage.getItem(POSITIONS_KEY)) || '{}'); } catch (e) { positions.current = {}; }
    return positions.current;
  }, []);

  /** Where `id` was stopped (seconds), or 0. */
  const positionOf = useCallback(async (id) => ((await loadPositions())[id] || 0), [loadPositions]);

  /** Remember where `id` was stopped; 0 forgets it (watched to the end). */
  const savePosition = useCallback(async (id, seconds) => {
    const map = await loadPositions();
    delete map[id];
    if (seconds > 0) map[id] = Math.round(seconds);
    const keys = Object.keys(map);
    if (keys.length > MAX_POSITIONS) keys.slice(0, keys.length - MAX_POSITIONS).forEach((k) => delete map[k]);
    AsyncStorage.setItem(POSITIONS_KEY, JSON.stringify(map)).catch(() => {});
  }, [loadPositions]);

  /** Videos stopped part-way, most recently watched first: [{ video, position }]. */
  const continueWatching = useCallback(async () => {
    const map = await loadPositions();
    const byId = new Map((videos || []).map((v) => [v.id, v]));
    return Object.keys(map).reverse() // saved last = watched last
      .map((id) => ({ video: byId.get(id), position: map[id] }))
      .filter(({ video, position }) => video && position > 5 && (!video.duration || position < video.duration - 5))
      .slice(0, 15);
  }, [videos, loadPositions]);

  // Watch later: ids of videos saved for later, newest first.
  const [later, setLater] = useState([]);
  useEffect(() => {
    AsyncStorage.getItem(LATER_KEY).then((raw) => { if (raw) setLater(JSON.parse(raw)); }).catch(() => {});
  }, []);
  const toggleLater = useCallback((id) => {
    setLater((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, 200);
      AsyncStorage.setItem(LATER_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const isLater = useCallback((id) => later.includes(id), [later]);
  // The saved videos that are still on the phone.
  const watchLater = useMemo(() => {
    const byId = new Map((videos || []).map((v) => [v.id, v]));
    return later.map((id) => byId.get(id)).filter(Boolean);
  }, [later, videos]);

  const value = useMemo(() => ({
    supported: VIDEOS_SUPPORTED, access, videos, folders, loading, error,
    start, allow, refresh: load, pickFolder: changeFolder ? pickFolder : null,
    positionOf, savePosition, continueWatching, deleteVideo, watchLater, isLater, toggleLater,
  }), [access, videos, folders, loading, error, start, allow, load, pickFolder, positionOf, savePosition, continueWatching, deleteVideo,
    watchLater, isLater, toggleLater]);

  return <VideosContext.Provider value={value}>{children}</VideosContext.Provider>;
}

export function useVideos() {
  const ctx = useContext(VideosContext);
  if (!ctx) throw new Error('useVideos must be used inside <VideosProvider>');
  return ctx;
}
