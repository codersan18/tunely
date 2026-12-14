import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readTags } from '../utils/readTags';
import { localCover } from '../utils/localCover';
import * as source from '../utils/localSource';
import { cleanTitle, cleanArtist } from '../utils/songNames';
import { tr } from '../i18n';

// Songs already saved on the phone (Music, Download, WhatsApp audio…), found through Android's
// media library, or on the web the songs in a music folder on the computer (utils/localSource*.js).
// They play straight from their file: nothing is copied or uploaded.
// Only the song details read from each file's tags are remembered, so the list opens fast.

export const LOCAL_SUPPORTED = source.LOCAL_SUPPORTED;
export const PLACE = source.PLACE; // "On this phone" / "On this computer" and its wording
export const IMPORT_FOLDER = source.IMPORT_FOLDER; // where songs added from Drive go (null on the web)
const TAGS_KEY = 'tunely:localTags:v1'; // { [file id]: { m: modificationTime, title, artist, album } }
const EDITS_KEY = 'tunely:localDetails:v1'; // { [track id]: { title, artist, album } } the person typed
const HIDDEN_KEY = 'tunely:localHidden:v1'; // { songs: [track id], folders: [folder name] }
const COVERS_KEY = 'tunely:onlineCovers:v1'; // { [track id]: { u: cover link | 'file' (has its own) | '' (none found), m } }
const MIN_KEY = 'tunely:localMinLength:v1'; // seconds: shorter files are left out of Songs (0 = the built-in 30 s)
export const MIN_LENGTH_OPTIONS = [0, 60, 120, 180];
const RESCAN_MS = 30000; // coming back to the app looks for new songs, at most this often
const LocalMusicContext = createContext(null);

// "Artist - Title.mp3" -> { artist, title }; otherwise the file name is the title.
function fromFilename(filename) {
  const base = (filename || 'Unknown song').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+-\s+(.+)$/);
  return m ? { artist: m[1], title: m[2] } : { artist: '', title: base };
}

// Where the file lives decides its section: WhatsApp audio, Others (recordings, calls, Telegram,
// podcasts…) or Songs (Music, Download and everything else).
const OTHER_FOLDERS = /(^|\/)(recordings?|call[ _-]?(recordings?|rec)?|calls|voice[ _-]?(notes|recorder|recordings?)|sound[ _-]?recorder|recorder|record|notifications|ringtones|alarms|podcasts|audiobooks|telegram[^/]*|signal|snapchat|instagram)(\/|$)/i;
export const CATEGORIES = [
  { key: 'songs', title: tr('Songs'), icon: 'musical-notes' },
  { key: 'whatsapp', title: tr('WhatsApp audio'), icon: 'logo-whatsapp' },
  { key: 'others', title: tr('Others'), icon: 'folder-open' },
];

function placeOf(where) {
  let path = where.replace(/^file:\/\//, '');
  try { path = decodeURIComponent(path); } catch (e) { /* keep as is */ }
  const parts = path.split('/').filter(Boolean);
  let folder = parts.length > 1 ? parts[parts.length - 2] : 'Phone';
  // WhatsApp voice notes sit in dated folders ("202611"): name them after the folder above.
  if (/^\d+$/.test(folder) && parts.length > 2) folder = parts[parts.length - 3];
  const category = /\/whatsapp( business)?\//i.test(path) ? 'whatsapp' : OTHER_FOLDERS.test(path) ? 'others' : 'songs';
  return { folder, category };
}

// Titles and artists are tidied (no "(Official Video)", "01 - " or download-site names; utils/songNames.js).
const toTrack = (f, tags) => {
  const guess = fromFilename(f.filename);
  return {
    ...placeOf(f.path),
    id: `local:${f.id}`,
    file: f.filename,
    title: cleanTitle(tags?.title || guess.title),
    artist: cleanArtist(tags?.artist) || cleanArtist(guess.artist) || 'Unknown artist',
    album: tags?.album || '',
    url: f.uri,
    artwork: localCover(f.uri), // read from the file when shown (utils/localCover.js)
    duration: f.duration,
    added: f.modified || 0, // when the file was saved (for "Recently added")
    local: true,
  };
};

// Run `fn` over `items`, a few at a time.
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

export function LocalMusicProvider({ children }) {
  // unsupported | checking | needs-permission | denied | loading | ready
  const [status, setStatus] = useState(LOCAL_SUPPORTED ? 'checking' : 'unsupported');
  const [allTracks, setTracks] = useState([]);
  // Songs and folders the person hid (ringtones, voice notes…): left out everywhere, Shuffle too.
  const [hidden, setHidden] = useState({ songs: [], folders: [] });
  useEffect(() => {
    AsyncStorage.getItem(HIDDEN_KEY).then((raw) => { if (raw) setHidden({ songs: [], folders: [], ...JSON.parse(raw) }); }).catch(() => {});
  }, []);
  const changeHidden = useCallback((fn) => setHidden((h) => {
    const next = fn(h);
    AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  }), []);
  const hideSong = useCallback((id) => changeHidden((h) => ({ ...h, songs: [...new Set([...h.songs, id])] })), [changeHidden]);
  const hideFolder = useCallback((name) => changeHidden((h) => ({ ...h, folders: [...new Set([...h.folders, name])] })), [changeHidden]);
  const unhideSong = useCallback((id) => changeHidden((h) => ({ ...h, songs: h.songs.filter((x) => x !== id) })), [changeHidden]);
  const unhideFolder = useCallback((name) => changeHidden((h) => ({ ...h, folders: h.folders.filter((x) => x !== name) })), [changeHidden]);
  // Title, artist and album the person fixed (Edit song details): shown instead of the file's own.
  const [details, setDetailsMap] = useState({});
  useEffect(() => {
    AsyncStorage.getItem(EDITS_KEY).then((raw) => { if (raw) setDetailsMap(JSON.parse(raw)); }).catch(() => {});
  }, []);
  const changeDetails = useCallback((fn) => setDetailsMap((d) => {
    const next = fn(d);
    AsyncStorage.setItem(EDITS_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  }), []);
  const setDetails = useCallback((id, patch) => changeDetails((d) => ({ ...d, [id]: patch })), [changeDetails]);
  const resetDetails = useCallback((id) => changeDetails((d) => { const { [id]: gone, ...rest } = d; return rest; }), [changeDetails]);
  const hasDetails = useCallback((id) => !!details[id], [details]);

  // Settings → Ignore short files: Songs leave out files shorter than this (WhatsApp and Others keep them).
  const [minLength, setMinLengthState] = useState(0);
  useEffect(() => {
    AsyncStorage.getItem(MIN_KEY).then((raw) => { if (raw) setMinLengthState(Number(raw) || 0); }).catch(() => {});
  }, []);
  const setMinLength = useCallback((s) => {
    setMinLengthState(s);
    AsyncStorage.setItem(MIN_KEY, String(s)).catch(() => {});
  }, []);
  // Covers found online for songs without one in the file (components/CoverFinder.js does the looking).
  const [covers, setCovers] = useState(null); // null until loaded
  useEffect(() => {
    AsyncStorage.getItem(COVERS_KEY).then((raw) => setCovers(raw ? JSON.parse(raw) : {})).catch(() => setCovers({}));
  }, []);
  const coversSave = useRef(null);
  const saveCover = useCallback((id, u, m) => setCovers((c) => {
    const next = { ...(c || {}), [id]: { u, m } };
    clearTimeout(coversSave.current); // written at most every few seconds
    coversSave.current = setTimeout(() => AsyncStorage.setItem(COVERS_KEY, JSON.stringify(next)).catch(() => {}), 3000);
    return next;
  }), []);

  const tracks = useMemo(() => {
    const songs = new Set(hidden.songs);
    const folders = new Set(hidden.folders);
    return allTracks
      .filter((t) => !songs.has(t.id) && !folders.has(t.folder))
      .filter((t) => !minLength || t.category !== 'songs' || !(t.duration > 0) || t.duration >= minLength)
      .map((t) => {
        const d = details[t.id];
        const found = covers?.[t.id];
        if (found?.u && found.u !== 'file' && found.m === t.added) t = { ...t, artwork: found.u };
        return d ? {
          ...t, title: d.title || t.title, artist: d.artist || 'Unknown artist', album: d.album || '',
          ...(d.artwork ? { artwork: d.artwork, coverOverride: d.artwork } : null), // a cover found online
        } : t;
      });
  }, [allTracks, hidden, details, minLength, covers]);
  const statusRef = useRef(status); statusRef.current = status;
  const scanning = useRef(false);
  const lastScan = useRef(0);

  const scan = useCallback(async ({ force = false } = {}) => {
    if (!LOCAL_SUPPORTED || scanning.current) return;
    if (!force && Date.now() - lastScan.current < RESCAN_MS) return;
    scanning.current = true;
    lastScan.current = Date.now();
    try {
      const files = await source.listFiles();
      let cache = {};
      try { cache = JSON.parse((await AsyncStorage.getItem(TAGS_KEY)) || '{}'); } catch (e) { /* start fresh */ }
      const known = (f) => cache[f.id]?.m === f.modified && cache[f.id];

      // 1. Show the list straight away, with details remembered from last time or from file names.
      setTracks(files.map((f) => toTrack(f, known(f))));
      setStatus('ready');

      // 2. Read the tags of new or changed files, in the background.
      const next = {};
      const todo = [];
      files.forEach((f) => {
        const hit = known(f);
        if (hit) next[f.id] = hit; else todo.push(f);
      });
      if (todo.length) {
        await inBatches(todo, 4, async (f) => {
          let tags = null;
          try { tags = await readTags(f.uri, { cover: false }); } catch (err) { /* no tags, or unreadable */ }
          next[f.id] = { m: f.modified, title: tags?.title || '', artist: tags?.artist || '', album: tags?.album || '' };
        });
        setTracks(files.map((f) => toTrack(f, next[f.id])));
      }
      AsyncStorage.setItem(TAGS_KEY, JSON.stringify(next)).catch(() => {});
    } catch (e) {
      console.warn('Could not read the songs', e);
      setStatus((s) => (s === 'loading' ? 'ready' : s));
    } finally {
      scanning.current = false;
    }
  }, []);

  // Already allowed? Then list the songs. Otherwise wait until the person asks for them.
  const check = useCallback(async () => {
    if (!LOCAL_SUPPORTED) return;
    try {
      const access = await source.checkAccess();
      if (access === 'granted') {
        const listed = statusRef.current === 'ready';
        if (!listed) setStatus('loading');
        scan({ force: !listed }); // just allowed (e.g. in Settings): list now
      } else {
        setStatus(access);
      }
    } catch (e) {
      setStatus('needs-permission');
    }
  }, [scan]);

  useEffect(() => { check(); }, [check]);

  // Coming back to the app (maybe after downloading songs, or allowing access in Settings): look again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => sub.remove();
  }, [check]);

  const afterAccess = useCallback((access) => {
    if (access === 'granted') {
      setStatus('loading');
      scan({ force: true });
    } else {
      setStatus(access);
    }
  }, [scan]);

  const requestAccess = useCallback(async () => {
    try { afterAccess(await source.requestAccess(status)); } catch (e) { /* stay as is */ }
  }, [status, afterAccess]);

  // Web: pick a different music folder.
  const changeFolder = useMemo(() => (source.changeFolder
    ? async () => { try { afterAccess(await source.changeFolder()); } catch (e) { /* cancelled */ } }
    : null), [afterAccess]);

  const rescan = useCallback(() => scan({ force: true }), [scan]);

  // Delete a song's file from the phone, then list the songs again. Throws if it couldn't.
  const deleteSong = useMemo(() => (source.deleteFile
    ? async (track) => { await source.deleteFile(String(track.id).replace(/^local:/, '')); await scan({ force: true }); }
    : null), [scan]);

  // Add songs from Google Drive (or any app in the file picker), then list the songs again.
  // options: { onProgress(done, total), cancelled() }. Resolves null if nothing was picked, else
  // { added, skipped, failed, cancelled }. Throws if it couldn't.
  const importFiles = useMemo(() => (source.importFiles
    ? async (options) => {
      const there = new Set(allTracks
        .filter((t) => t.folder === source.IMPORT_FOLDER && t.file)
        .map((t) => t.file.toLowerCase()));
      const result = await source.importFiles((name) => there.has(name.toLowerCase()), options);
      if (result?.added) await scan({ force: true });
      return result;
    }
    : null), [scan, allTracks]);

  // A song another app opened with VibeRoom: save it to Music/VibeRoom (unless it's there already)
  // and list the songs again. Resolves { name, added }. Throws if it couldn't.
  const importUri = useMemo(() => (source.importUri
    ? async (uri, originalName) => {
      const there = new Set(allTracks
        .filter((t) => t.folder === source.IMPORT_FOLDER && t.file)
        .map((t) => t.file.toLowerCase()));
      const result = await source.importUri(uri, (name) => there.has(name.toLowerCase()), originalName);
      if (result.added) await scan({ force: true });
      return result;
    }
    : null), [scan, allTracks]);

  // Sections and groups for the "On this phone" screen.
  const groups = useMemo(() => {
    const byCategory = { songs: [], whatsapp: [], others: [] };
    const artists = new Map();
    const albums = new Map();
    const folders = new Map();
    const add = (map, name, t, extra) => {
      const g = map.get(name.toLowerCase()) || { name, count: 0, artwork: t.artwork, ...extra };
      g.count += 1;
      map.set(name.toLowerCase(), g);
    };
    for (const t of tracks) {
      byCategory[t.category].push(t);
      if (t.category === 'songs') {
        t.artist.split(/\s*,\s*/).filter(Boolean).forEach((a) => add(artists, a, t));
        if (t.album) add(albums, t.album, t, { artist: t.artist });
      }
      add(folders, t.folder, t);
    }
    const sorted = (m) => [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { byCategory, artists: sorted(artists), albums: sorted(albums), folders: sorted(folders) };
  }, [tracks]);

  // The songs of an artist, album or folder (as listed in groups).
  const tracksOf = useCallback((kind, name) => {
    const key = name.toLowerCase();
    if (kind === 'folder') return tracks.filter((t) => t.folder.toLowerCase() === key);
    const songsOnly = groups.byCategory.songs;
    if (kind === 'album') return songsOnly.filter((t) => t.album.toLowerCase() === key);
    return songsOnly.filter((t) => t.artist.split(/\s*,\s*/).some((a) => a.toLowerCase() === key));
  }, [tracks, groups]);

  const hiddenSongs = useMemo(() => allTracks.filter((t) => hidden.songs.includes(t.id)), [allTracks, hidden]);

  const value = useMemo(() => ({
    status, tracks, groups, tracksOf, requestAccess, rescan, changeFolder,
    hiddenSongs, hiddenFolders: hidden.folders, hideSong, hideFolder, unhideSong, unhideFolder,
    setDetails, resetDetails, hasDetails, deleteSong, minLength, setMinLength, importFiles, importUri,
    covers, saveCover,
  }), [covers, saveCover, status, tracks, groups, tracksOf, requestAccess, rescan, changeFolder, hiddenSongs, hidden, hideSong, hideFolder, unhideSong, unhideFolder,
    setDetails, resetDetails, hasDetails, deleteSong, minLength, setMinLength, importFiles, importUri]);
  return <LocalMusicContext.Provider value={value}>{children}</LocalMusicContext.Provider>;
}

export function useLocalMusic() {
  const ctx = useContext(LocalMusicContext);
  if (!ctx) throw new Error('useLocalMusic must be used inside <LocalMusicProvider>');
  return ctx;
}
