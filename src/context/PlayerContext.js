import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlaylist, createAudioPlayer, useAudioPlaylistStatus, setAudioModeAsync } from 'expo-audio';
import { useNetworkState, NetworkStateType } from 'expo-network';
import { useLibrary } from './LibraryContext';
import { useCatalog } from './CatalogContext';
import { useSettings } from './SettingsContext';
import { useLocalMusic } from './LocalMusicContext';
import { pickSimilar } from '../utils/smartShuffle';
import { duplicateSongKeys, newShuffleRound, recordShuffleTrack, shuffleCandidates } from '../utils/shuffleRound';
import { isLocalCover, lockScreenCover } from '../utils/localCover';
import { addListen } from '../utils/stats';
import { scoped } from '../utils/profileScope';
import { getDeviceId } from '../utils/device';
import { reportPlay, reportKeyPlay } from '../api/catalog';
import { songKey } from '../utils/songKey';
import { PLAYLIST_OPTIONS, applyEq, applyLevel, applyDataSaver, onPlayerStatus, applyEffect, effectRate, EFFECTS_AVAILABLE,
  setCarQueue, onCarPick } from '../utils/playerExtras';
import { effectOf } from '../utils/soundEffects';
import { measureSong, songLevel, gainOf } from '../utils/loudness';
import { savedPosition, savePosition, isLong, loadBookSpeeds, bookSpeedOf, onBookSpeedChange } from '../utils/longAudio';
import { toast } from '../utils/platform';
import { formatTime } from '../theme';
import AudioEditor, { WIDGET_SUPPORTED, DEVICES_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

const PlayerContext = createContext(null);

// repeat modes: 'off' -> 'all' -> 'one'
const nextRepeat = { off: 'all', all: 'one', one: 'off' };
// shuffle modes: 'off' -> 'on' (random, each song once per round) -> 'smart' (similar songs from the same list)
const nextShuffle = { off: 'on', on: 'smart', smart: 'off' };
const SKIP_SECONDS = 30;     // leaving a song before this counts as "not this one" for smart shuffle
const MAX_NATIVE_ITEMS = 60; // start a fresh native playlist after this many songs
const RESUME_BASE = 'tunely:player:v1'; // queue, song and position, to carry on after a restart (per profile)
const PLAY_SECONDS = 30;             // listening this long (or half a short song) counts as a play

// The same song can sit in the queue twice (e.g. "Play next" on a song already queued),
// so every queue entry gets its own key `qid` on top of the song's `id`.
let qidCounter = 0;
const toEntry = (track, extra) => ({ ...track, ...extra, qid: `q${++qidCounter}` });

// Where a song's music really ends (before a silent outro), once it has been measured (utils/loudness.js).
function musicEnd(entry, dur, on) {
  const l = on && entry && songLevel(entry.id);
  if (!l || !dur || !Number.isFinite(dur) || Math.abs(l.d - dur) > 2 || dur - l.e < 1) return dur;
  return l.e + 0.3;
}
// Equal-power curves: as one song fades out and the other fades in, the music stays equally loud.
const fadeOutCurve = (x) => Math.cos(Math.min(1, Math.max(0, x)) * Math.PI / 2);
const fadeInCurve = (x) => Math.sin(Math.min(1, Math.max(0, x)) * Math.PI / 2);

// Lock screen: covers of songs on the phone are added once read from the file (see below).
const metaOf = (t) => ({
  title: t.title, artist: t.artist, albumTitle: t.album || undefined,
  artworkUrl: (t.artwork && !isLocalCover(t.artwork) && t.artwork) || undefined,
});

// How playback works
// -------------------
// Songs play through expo-audio's native playlist, because only a native playlist gets working
// Next / Previous buttons on the lock screen and in the notification, and it moves to the next
// song by itself even when the app is in the background.
//
// The app keeps the real queue (this file). The native playlist holds the songs already played,
// the current song, and the ONE song that should play next (`plannedNext`: a queued song, the smart
// shuffle pick, a random pick, or simply the next in the list). Whenever the native playlist moves
// (song ended, lock screen button, our own next/previous), we look up which entry it is now on
// and update the queue to match.
export function PlayerProvider({ children }) {
  const { playableSource, addRecent } = useLibrary();
  const { songs } = useCatalog();
  const { transitions, dataSaver, speed, eqOn, eqBands, sleepFade, crossfade, resumeLong, levelOn, resumeOnConnect, effect, levelSongs, skipSilence } = useSettings();
  const network = useNetworkState();

  // The native playlist. One for the whole app session: after a playback error, play() prepares it
  // again (patches/expo-audio+*.patch), so it never has to be rebuilt.
  const [playlist] = useState(() => createAudioPlaylist(PLAYLIST_OPTIONS));
  const status = useAudioPlaylistStatus(playlist);
  useEffect(() => () => { try { playlist.release(); } catch (e) { /* already gone */ } }, [playlist]);

  // Liked songs, playlists and "Jump back in" keep their own copy of each song, saved on the phone.
  // Its link goes stale when the song file changes on the server (compression gives it a new one),
  // so always play the server's current version of the song.
  // Songs from "On this computer" (web) get a new blob: link each visit: use the current one.
  const { tracks: localTracks } = useLocalMusic();
  const latest = useMemo(() => new Map([...localTracks, ...songs].map((s) => [s.id, s])), [songs, localTracks]);
  const latestRef = useRef(latest); latestRef.current = latest;
  const fresh = useCallback((t) => {
    const s = latestRef.current.get(t.id);
    return s ? { ...t, ...s } : t;
  }, []);
  const sourceOf = useCallback((t) => playableSource(fresh(t)), [playableSource, fresh]);

  const native = useRef([]);           // queue entries in the same order as the native playlist
  const lastNativeIndex = useRef(-1);  // native position we last synced to
  const lockScreenOn = useRef(false);
  const lockArt = useRef({ qid: null, url: null }); // the phone song's cover as a file, for the lock screen

  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(-1);
  const [shuffleMode, setShuffleMode] = useState('off');
  const shuffle = shuffleMode === 'on';
  const smart = shuffleMode === 'smart';
  const [repeat, setRepeat] = useState('off');

  // Sleep timer: either a time (ms timestamp) or "stop at end of this song".
  const [sleepAt, setSleepAt] = useState(null);
  const [sleepAfterTrack, setSleepAfterTrack] = useState(false);

  const currentTrack = index >= 0 ? queue[index] : null;

  // Latest values for code that runs from native events.
  const queueRef = useRef(queue); queueRef.current = queue;
  const indexRef = useRef(index); indexRef.current = index;
  const shuffleRef = useRef(shuffleMode); shuffleRef.current = shuffleMode;
  const repeatRef = useRef(repeat); repeatRef.current = repeat;
  const resume = useRef(null); // { qid, position }: restored song, load it paused at this spot

  // Allow playback while the app is in the background / screen is off.
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix', // required for lock screen controls
    }).catch(() => {});
  }, []);

  // ---- smart shuffle state ----
  const skipped = useRef(new Set());  // songs skipped early this session
  const context = useRef(new Set());  // ids of the list the user started playing from
  const shuffleRound = useRef(null);
  const [shufflePick, setShufflePick] = useState(null);
  const [smartSeed, setSmartSeed] = useState(0); // bump to pick again

  const copyKeys = useMemo(() => duplicateSongKeys(localTracks), [localTracks]);
  const shuffleKey = useCallback((t) => t.songId ? `song:${t.songId}` : copyKeys.get(t.id) || t.id, [copyKeys]);

  // Smart shuffle picks from the list the person started playing (e.g. all the songs on the phone),
  // so it never wanders off into other songs.
  const playable = useMemo(() => {
    const queued = new Map(queue.map((t) => [t.id, t]));
    const fromList = [...context.current].map((id) => latest.get(id) || queued.get(id)).filter(Boolean);
    return fromList.length > 1 ? fromList : localTracks.filter((t) => t.category === 'songs');
  }, [latest, localTracks, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!currentTrack) return;
    const round = shuffleRound.current ??= newShuffleRound();
    recordShuffleTrack(round, currentTrack, shuffleKey);
    if (shuffleMode === 'off') return;
    const after = queue[index + 1];
    let entry = after?.manual && !round.manual.has(after.qid) ? after : null;
    if (!entry) {
      const pool = shuffleCandidates(round, currentTrack, smart ? playable : queue, shuffleKey, smart ? skipped.current : null);
      if (smart) {
        const pick = pickSimilar(currentTrack, pool, { context: context.current });
        if (pick) entry = toEntry(pick, { smart: true, manual: false });
      } else {
        entry = pool[Math.floor(Math.random() * pool.length)] || null;
      }
    }
    setShufflePick({ from: currentTrack.qid, mode: shuffleMode, queue, entry });
  }, [currentTrack, index, queue, playable, shuffleMode, shuffleKey, smart, smartSeed]);

  const shuffleNext = shufflePick && shufflePick.from === currentTrack?.qid && shufflePick.mode === shuffleMode && shufflePick.queue === queue
    ? shufflePick.entry : null;
  const smartNext = smart && shuffleNext?.smart && !shuffleNext.manual ? shuffleNext : null;

  // The one song that should play after this one.
  const plannedNext = useMemo(() => {
    if (!currentTrack || sleepAfterTrack) return null;
    if (shuffleMode !== 'off') return shuffleNext;
    const after = queue[index + 1];
    if (after) return after;
    if (repeat === 'all' && queue.length) return queue[0];
    return null;
  }, [currentTrack, sleepAfterTrack, queue, index, shuffleMode, shuffleNext, repeat]);

  // ---- native playlist helpers ----
  const truncateAfter = useCallback((pos) => {
    for (let i = playlist.trackCount - 1; i > pos; i -= 1) playlist.remove(i);
    native.current.length = Math.min(native.current.length, pos + 1);
  }, [playlist]);

  // Native playlist moved (song ended, lock screen button, next/previous): make the queue follow.
  const followNative = useCallback(() => {
    const pos = playlist.currentIndex;
    if (pos === lastNativeIndex.current) return;
    lastNativeIndex.current = pos;
    const entry = native.current[pos];
    if (!entry) return;
    const q = queueRef.current;
    const i = indexRef.current;
    if (q[i]?.qid === entry.qid) return;
    const at = q.findIndex((t) => t.qid === entry.qid);
    if (at >= 0) {
      setIndex(at);
    } else {
      // A smart shuffle pick: it joins the queue right after the song that was playing.
      setQueue([...q.slice(0, i + 1), entry, ...q.slice(i + 1)]);
      setIndex(i + 1);
    }
  }, [playlist]);

  // Note how far into each song we got, to spot skips (for smart shuffle).
  const lastPos = useRef({ qid: null, id: null, time: 0, duration: 0 });
  useEffect(() => {
    const before = lastPos.current;
    followNative();
    const now = native.current[playlist.currentIndex];
    if (before.qid && now && now.qid !== before.qid
      && before.time < SKIP_SECONDS && before.duration && before.time < before.duration - 3) {
      skipped.current.add(before.id);
    }
    if (now) lastPos.current = { qid: now.qid, id: now.id, time: status.currentTime || 0, duration: status.duration || 0 };
  }, [status.currentIndex, status.currentTime, followNative]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- long files (recordings, audiobooks): carry on where they were stopped ----
  const resumeLongRef = useRef(resumeLong); resumeLongRef.current = resumeLong;
  const continueLong = useCallback((track) => {
    if (!resumeLongRef.current) return;
    const t = fresh(track);
    savedPosition(t).then((at) => {
      if (!at || native.current[playlist.currentIndex]?.qid !== track.qid) return;
      playlist.seekTo(at).catch(() => {});
      toast(tr('Continuing from {x}', { x: formatTime(at) }));
    });
  }, [playlist, fresh]);

  // ---- crossfade ----
  // A few seconds before a song ends, a second player carries on its last seconds, fading out, while
  // the main playlist moves to the next song and fades it in. So the queue, the lock screen and
  // everything else keep following the main playlist as usual.
  // It starts where the music ends (not at a silent outro), and both songs follow equal-power curves,
  // updated many times a second for a smooth blend.
  const tail = useRef(null); // { qid, player, started }
  const fadeIn = useRef(null); // { qid, len }: the song that started under a crossfade, and over how many seconds
  const stopTail = useCallback(() => {
    const t = tail.current;
    tail.current = null;
    if (!t) return;
    clearTimeout(t.timer);
    clearInterval(t.ticker);
    try { t.sub?.remove(); } catch (e) { /* gone */ }
    try { t.player.pause(); t.player.release(); } catch (e) { /* gone */ }
  }, []);
  useEffect(() => stopTail, [stopTail]);

  useEffect(() => {
    const t = tail.current;
    if (!status.playing) { if (t) stopTail(); return; }
    if (!crossfade || repeat === 'one' || sleepAfterTrack) return;
    const dur = status.duration || 0;
    const pos = status.currentTime || 0;
    const at = playlist.currentIndex;
    const entry = native.current[at];
    if (!entry || dur < crossfade * 3 || native.current.length < at + 2) return;
    const end = musicEnd(entry, dur, skipSilence);
    const left = end - pos;
    if (left > crossfade + 5 || left < 1) return;
    if (t?.started) return;
    // Load the second player a few seconds early, so it can start at once.
    if (!t || t.qid !== entry.qid) {
      stopTail();
      try {
        const player = createAudioPlayer(sourceOf(entry));
        tail.current = { qid: entry.qid, player, started: false };
      } catch (e) { return; }
      return;
    }
    if (left > crossfade || !t.player.isLoaded) return;
    // Start: the second player takes over this song's ending; the main playlist goes to the next song.
    const p = t.player;
    const from = Math.max(0.2, left);
    const startVolume = volume.current || 1;
    try {
      p.volume = startVolume;
      if (EFFECTS_AVAILABLE) p.shouldCorrectPitch = !effectOf(effect).pitch;
      p.playbackRate = effectRate(speed, effect);
      p.seekTo(playlist.currentTime + 0.1).catch(() => {});
      p.play();
    } catch (e) { stopTail(); return; }
    t.started = true;
    const after = native.current[at + 1];
    fadeIn.current = after ? { qid: after.qid, len: from, at: Date.now() } : null;
    const fadeTail = (rest) => {
      if (rest <= 0.15) { if (tail.current === t) stopTail(); return; }
      try { p.volume = startVolume * fadeOutCurve(1 - rest / from); } catch (e) { /* gone */ }
    };
    t.sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) { if (tail.current === t) stopTail(); return; }
      fadeTail(end - (s.currentTime || 0));
    });
    // The status above comes twice a second: this keeps both fades smooth in between.
    t.ticker = setInterval(() => {
      let at2 = 0;
      try { at2 = p.currentTime || 0; } catch (e) { return; }
      fadeTail(end - at2);
      if (tail.current === t) setVolume(volumeAt.current(playlist.currentTime || 0, Infinity));
    }, 80);
    t.timer = setTimeout(() => { if (tail.current === t) stopTail(); }, (from + 3) * 1000);
    nextRef.current?.();
  }, [status.currentTime, status.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // The queue moved to a song the native playlist isn't on (user picked a song): load it.
  useEffect(() => {
    if (!currentTrack) return;
    const pos = playlist.currentIndex;
    if (playlist.trackCount > 0 && native.current[pos]?.qid === currentTrack.qid) return;
    if (playlist.trackCount >= MAX_NATIVE_ITEMS) {
      playlist.clear();
      native.current = [];
    } else {
      truncateAfter(pos);
    }
    playlist.add(sourceOf(currentTrack));
    native.current.push(currentTrack);
    const at = native.current.length - 1;
    playlist.skipTo(at);
    lastNativeIndex.current = playlist.currentIndex;
    // Restored after a restart: wait at the same spot instead of starting to play.
    const r = resume.current;
    if (r && r.qid === currentTrack.qid) {
      resume.current = null;
      if (r.position > 1) playlist.seekTo(r.position).catch(() => {});
      return;
    }
    playlist.play();
    continueLong(currentTrack);
  }, [currentTrack?.qid, playlist]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the native "next song" in step with plannedNext.
  useEffect(() => {
    if (!currentTrack) return;
    const pos = playlist.currentIndex;
    if (native.current[pos]?.qid !== currentTrack.qid) return;
    const already = native.current.length === pos + 2 && native.current[pos + 1]?.qid === plannedNext?.qid;
    if (already || (!plannedNext && native.current.length === pos + 1)) return;
    truncateAfter(pos);
    if (plannedNext) {
      playlist.add(sourceOf(plannedNext));
      native.current.push(plannedNext);
    }
  }, [currentTrack?.qid, plannedNext?.qid, playlist, truncateAfter, sourceOf]); // eslint-disable-line react-hooks/exhaustive-deps

  // Repeat one: let the native player loop the song.
  useEffect(() => {
    try { playlist.loop = repeat === 'one' && !sleepAfterTrack ? 'single' : 'none'; } catch (e) { /* ignore */ }
  }, [repeat, sleepAfterTrack, playlist]);

  // Lock screen / notification: title, artist, cover and Previous / Play-Pause / Next buttons.
  useEffect(() => {
    if (!currentTrack) return;
    addRecent(currentTrack);
    try {
      const meta = metaOf(fresh(currentTrack));
      if (!lockScreenOn.current) {
        playlist.setActiveForLockScreen(true, meta, { showNextTrack: true, showPreviousTrack: true });
        lockScreenOn.current = true;
      } else {
        playlist.updateLockScreenMetadata(meta);
      }
    } catch (e) {
      // Lock screen controls are optional (not available in every environment).
    }
    // A song on the phone: its cover is inside the file. Android's lock screen needs it as a file,
    // so only the playing song's cover is written to the cache (one small image, replaced each time).
    let alive = true;
    if (isLocalCover(currentTrack.artwork)) {
      lockScreenCover(currentTrack.artwork).then((artworkUrl) => {
        if (!alive || !artworkUrl) return;
        widgetCover.current = { qid: currentTrack.qid, uri: artworkUrl };
        lockArt.current = { qid: currentTrack.qid, url: artworkUrl };
        updateWidget();
        try { playlist.updateLockScreenMetadata({ ...metaOf(fresh(currentTrack)), artworkUrl }); } catch (e) { /* optional */ }
      });
    }
    return () => { alive = false; };
  }, [currentTrack?.qid, playlist]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- home screen widget (PlayerWidget.kt): what's playing ----
  const widgetCover = useRef(null); // { qid, uri }: the playing song's cover as a file
  const widgetState = useRef({ track: null, playing: false });
  widgetState.current = { track: currentTrack ? fresh(currentTrack) : null, playing: !!status.playing };
  const updateWidget = useCallback(() => {
    if (!WIDGET_SUPPORTED) return;
    const { track, playing } = widgetState.current;
    const cover = track && widgetCover.current?.qid === track.qid ? widgetCover.current.uri : '';
    try { AudioEditor.updateWidget(track?.title || '', track?.artist || '', playing, cover); } catch (e) { /* optional */ }
  }, []);
  useEffect(() => { updateWidget(); }, [currentTrack?.qid, status.playing, updateWidget]);

  // ---- headphones, Bluetooth and car audio ----
  // Unplugging or disconnecting pauses the music (the native player does that). Connecting again
  // carries on with the song that was playing, if Settings → Playback says so.
  const resumeRef = useRef(null);
  resumeRef.current = () => {
    if (!resumeOnConnect || !queueRef.current.length || indexRef.current < 0) return;
    try { if (!playlist.playing) playlist.play(); } catch (e) { /* nothing loaded */ }
  };
  useEffect(() => {
    if (!DEVICES_SUPPORTED) return undefined;
    let timer = null;
    const sub = AudioEditor.addListener('onAudioDevice', ({ connected }) => {
      clearTimeout(timer);
      // Bluetooth reports itself a moment before the sound goes there: wait a little.
      if (connected) timer = setTimeout(() => resumeRef.current?.(), 1500);
    });
    try { AudioEditor.watchAudioDevices(true); } catch (e) { /* older app build */ }
    return () => {
      clearTimeout(timer);
      sub.remove();
      try { AudioEditor.watchAudioDevices(false); } catch (e) { /* gone */ }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- carry on after a restart ----
  // The queue, the song and the position are saved; the next time the app opens they come back,
  // paused at the same spot (press play to continue).
  const saveResume = useCallback(() => {
    const q = queueRef.current;
    const i = indexRef.current;
    if (i < 0 || !q.length) return;
    const from = Math.max(0, i - 100);
    const strip = ({ qid, ...t }) => t;
    AsyncStorage.setItem(scoped(RESUME_BASE), JSON.stringify({
      queue: q.slice(from, i + 200).map(strip),
      index: i - from,
      position: playlist.currentTime || 0,
      shuffleMode: shuffleRef.current,
      repeat: repeatRef.current,
      context: [...context.current].slice(0, 3000),
    })).catch(() => {});
  }, [playlist]);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(scoped(RESUME_BASE)).then((raw) => {
      if (cancelled || !raw || queueRef.current.length) return; // something is already playing
      const s = JSON.parse(raw);
      if (!s?.queue?.length) return;
      // blob: links (web: computer songs and edits) don't survive a reload: leave those songs out.
      const kept = s.queue.map((t, n) => ({ t, n })).filter(({ t }) => !(typeof t.url === 'string' && t.url.startsWith('blob:')));
      if (!kept.length) return;
      const at = kept.findIndex(({ n }) => n >= (s.index | 0));
      const sameSong = at >= 0 && kept[at].n === (s.index | 0);
      const q = kept.map(({ t }) => toEntry(t));
      const i = Math.min(Math.max(0, at < 0 ? q.length - 1 : at), q.length - 1);
      if (!sameSong) s.position = 0;
      resume.current = { qid: q[i].qid, position: s.position || 0 };
      context.current = new Set(s.context?.length ? s.context : q.map((t) => t.id));
      if (nextShuffle[s.shuffleMode]) setShuffleMode(s.shuffleMode);
      if (nextRepeat[s.repeat]) setRepeat(s.repeat);
      setQueue(q);
      setIndex(i);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (index < 0) return undefined;
    const t = setTimeout(saveResume, 1000);
    return () => clearTimeout(t);
  }, [queue, index, shuffleMode, repeat, saveResume]);

  // ---- listening: stats, play counts, position saving ----
  // Time actually listened to the current entry; seeks don't count.
  const listen = useRef({ qid: null, track: null, seconds: 0, total: 0, counted: false, last: 0, saved: 0 });
  const flushListen = useCallback(() => {
    const l = listen.current;
    if (l.track && l.seconds > 0) addListen(l.track, l.seconds);
    l.seconds = 0;
  }, []);

  useEffect(() => {
    const l = listen.current;
    const entry = native.current[playlist.currentIndex];
    const time = status.currentTime || 0;
    if (!entry) return;
    if (entry.qid !== l.qid) {
      if (l.track) savePosition(l.track, l.last, l.track.duration); // where the last song was left
      flushListen();
      Object.assign(l, { qid: entry.qid, track: fresh(entry), seconds: 0, total: 0, counted: false, last: time });
      return;
    }
    const step = time - l.last;
    l.last = time;
    if (!status.playing || step <= 0 || step > 3) return;
    l.seconds += step;
    l.total += step;
    const needed = status.duration > 0 ? Math.min(PLAY_SECONDS, status.duration / 2) : PLAY_SECONDS;
    if (!l.counted && l.total >= needed) {
      l.counted = true;
      addListen(l.track, 0, true);
      // Listener counts: library songs by their ID, phone songs by a scrambled title + artist code.
      const key = songKey(l.track);
      if (l.track.songId) getDeviceId().then((d) => reportPlay(l.track.songId, d)).catch(() => {});
      else if (key) getDeviceId().then((d) => reportKeyPlay(key, d)).catch(() => {});
    }
    if (l.seconds >= 60) flushListen();
    if (Date.now() - l.saved > 15000) { l.saved = Date.now(); saveResume(); savePosition(l.track, time, status.duration); }
  }, [status.currentTime, status.playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Going to the background (or being closed): save everything now.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        flushListen(); saveResume();
        const l = listen.current;
        if (l.track) savePosition(l.track, playlist.currentTime || 0, playlist.duration || 0);
      }
    });
    return () => sub.remove();
  }, [flushListen, saveResume, playlist]);

  // ---- speed and sound effects (reverb, "slowed": utils/soundEffects.js) ----
  // A long file (audiobook, podcast) can keep its own speed (utils/longAudio.js).
  const [bookTick, setBookTick] = useState(0);
  useEffect(() => {
    loadBookSpeeds().then(() => setBookTick((x) => x + 1)).catch(() => {});
    return onBookSpeedChange(() => setBookTick((x) => x + 1));
  }, []);
  const longTrack = !!currentTrack && isLong(currentTrack.duration || status.duration || 0);
  const playSpeed = (longTrack && bookSpeedOf(currentTrack.id)) || speed || 1;
  useEffect(() => {
    try { playlist.playbackRate = effectRate(playSpeed, effect); } catch (e) { /* ignore */ }
    applyEffect(playlist, effect, playSpeed);
  }, [playSpeed, effect, playlist, currentTrack?.qid, bookTick]);

  // ---- data saver ----
  // On mobile data, load less ahead: on the phone ~50 s instead of the whole song and the next one
  // (patches/expo-audio+*.patch); in the browser, the next song isn't loaded early (utils/playerExtras*).
  const onMobileData = network?.type === NetworkStateType.CELLULAR;
  useEffect(() => {
    applyDataSaver(playlist, dataSaver, onMobileData);
  }, [dataSaver, onMobileData, playlist]);

  // ---- equalizer (Settings or the player's EQ button) ----
  // Phone: Android's equalizer on the player's audio session. Browser: Web Audio filters.
  const [eqStatus, setEqStatus] = useState({ supported: true, active: false });
  const currentQid = currentTrack?.qid;
  useEffect(() => {
    setEqStatus(applyEq(playlist, eqOn, eqBands));
  }, [eqOn, eqBands, playlist, currentQid]);

  // "Even out volume" (Settings → Playback): same audio session as the equalizer.
  useEffect(() => { applyLevel(playlist, levelOn); }, [levelOn, playlist, currentQid]);

  // The browser player makes a new <audio> element per song: route each one through the equalizer.
  useEffect(() => {
    onPlayerStatus(playlist, status.playing);
  }, [playlist, status]);

  // ---- volume: smooth transitions and the sleep timer's fade-out ----
  // Driven by the player's own status updates (twice a second), which keep coming with the screen off.
  const volume = useRef(1);
  // Wake up to music: the volume rises from quiet over a few minutes (components/AlarmHandler.js).
  const wakeFade = useRef(null); // { start, ms }
  const startWakeFade = useCallback((ms) => { wakeFade.current = { start: Date.now(), ms }; }, []);
  const setVolume = useCallback((v) => {
    if (Math.abs(v - volume.current) < 0.01) return;
    volume.current = v;
    try { playlist.volume = v; } catch (e) { /* ignore */ }
  }, [playlist]);

  // The volume right now: fades (sleep timer, wake-up, crossfade, transitions) times the song's level.
  const volumeAt = useRef(null);
  volumeAt.current = (pos, dur) => {
    let v = 1;
    if (sleepAt && sleepFade > 0) v = Math.min(v, (sleepAt - Date.now()) / (sleepFade * 1000)); // fade out over the chosen time
    if (wakeFade.current) {
      const f = (Date.now() - wakeFade.current.start) / wakeFade.current.ms;
      if (f >= 1) wakeFade.current = null; else v = Math.min(v, Math.max(0.05, f));
    }
    const entryNow = native.current[playlist.currentIndex];
    const f = fadeIn.current;
    if (crossfade > 0 && entryNow && f && entryNow.qid === f.qid) {
      const lead = skipSilence ? (songLevel(entryNow.id)?.s || 0) : 0; // its silent start gets skipped
      const x = (pos - lead) / f.len;
      if (x < 1) { f.seen = true; v = Math.min(v, Math.max(0.05, fadeInCurve(x))); } // fading in under the crossfade
      else if (f.seen || Date.now() - f.at > (f.len + 3) * 1000) fadeIn.current = null;
      else v = Math.min(v, 0.05); // just switched: the player still reports the last song's position
    }
    if (!crossfade && transitions > 0 && dur > transitions * 4 && repeat !== 'one') {
      const end = musicEnd(entryNow, dur, skipSilence);
      v = Math.min(v, Math.max(0.05, pos / (transitions / 2)), Math.max(0.05, (end - pos) / transitions));
    }
    // "Same volume for every song": loud songs are turned down to the level of the rest.
    const gain = levelSongs && entryNow ? gainOf(entryNow.id) : 1;
    return Math.max(0, Math.min(1, v)) * gain;
  };

  // A new song: set its volume straight away, before its first status update.
  useEffect(() => {
    if (currentQid) setVolume(volumeAt.current(playlist.currentTime || 0, Infinity));
  }, [currentQid]); // eslint-disable-line react-hooks/exhaustive-deps

  const introDone = useRef(null); // the entry whose silent start was already skipped
  const outroDone = useRef(null); // the entry whose silent ending was already skipped
  useEffect(() => {
    const entryNow = native.current[playlist.currentIndex];
    if (!status.playing) {
      // Paused (or between two songs): back to the song's own level, unless it is fading in.
      if (!(fadeIn.current && entryNow && fadeIn.current.qid === entryNow.qid)) setVolume(levelSongs && entryNow ? gainOf(entryNow.id) : 1);
      return;
    }
    if (sleepAt && sleepAt - Date.now() <= 0) { // works with the screen off, unlike a timer
      playlist.pause();
      setSleepAt(null);
      setVolume(1);
      return;
    }
    const dur = status.duration || 0;
    const pos = status.currentTime || 0;

    // Measure this song and the next one (once each) for levelling and silence skipping.
    if (levelSongs || skipSilence) {
      if (entryNow) measureSong(entryNow.id, sourceOf(entryNow)?.uri);
      const after = native.current[playlist.currentIndex + 1];
      if (after) measureSong(after.id, sourceOf(after)?.uri);
    }

    // Skip silence at the start and the end of the song.
    const l = skipSilence && entryNow && songLevel(entryNow.id);
    if (l && dur && Math.abs(l.d - dur) <= 2) {
      if (introDone.current !== entryNow.qid && pos < 1.5) {
        introDone.current = entryNow.qid;
        if (l.s - pos > 0.6) playlist.seekTo(l.s - 0.2).catch(() => {});
      }
      if (outroDone.current !== entryNow.qid && dur - l.e > 2 && pos > l.e + 0.5 && dur - pos > 1
        && repeat !== 'one' && !sleepAfterTrack && !tail.current?.started && playlist.currentIndex < playlist.trackCount - 1) {
        outroDone.current = entryNow.qid;
        nextRef.current?.();
        return;
      }
    }
    setVolume(volumeAt.current(pos, dur));
  }, [status.currentTime, status.playing, sleepAt, transitions, repeat, sleepFade, crossfade, levelSongs, skipSilence]); // eslint-disable-line react-hooks/exhaustive-deps

  // A playback error (the network dropped, or the song's file is gone): try the same song again a
  // moment later, from the same spot. If it fails again, move on to the next song. After a few songs
  // in a row fail (e.g. no internet), stop trying; pressing play tries again.
  const failedQid = useRef(null);
  const failStreak = useRef(0);
  const nextRef = useRef(null);
  useEffect(() => {
    if (status.playing) { failedQid.current = null; failStreak.current = 0; }
  }, [status.playing]);
  useEffect(() => {
    let retry = null;
    const sub = playlist.addListener('playlistStatusUpdate', (s) => {
      if (!s?.error) return;
      clearTimeout(retry);
      const entry = native.current[playlist.currentIndex];
      if (entry && failedQid.current !== entry.qid) {
        failedQid.current = entry.qid;
        retry = setTimeout(() => playlist.play(), 2000);
        return;
      }
      failedQid.current = null;
      failStreak.current += 1;
      if (failStreak.current >= 3) return;
      retry = setTimeout(() => {
        nextRef.current?.();
        playlist.play();
      }, 500);
    });
    return () => { clearTimeout(retry); sub.remove(); };
  }, [playlist]);

  // Stop-at-end-of-song: once the song has finished, switch the option off again.
  useEffect(() => {
    if (sleepAfterTrack && !status.playing && status.duration > 0 && status.currentTime >= status.duration - 1.5) {
      setSleepAfterTrack(false);
    }
  }, [sleepAfterTrack, status.playing, status.currentTime, status.duration]);

  // ---- basic playback ----
  const playTrack = useCallback((track, list) => {
    if (currentTrack && currentTrack.id === track.id && !list) {
      playlist.play();
      return;
    }
    const source = list && list.length ? list : [track];
    context.current = new Set(source.map((t) => t.id));
    shuffleRound.current = null;
    const newQueue = source.map((t) => toEntry(fresh(t)));
    const i = source.findIndex((t) => t.id === track.id);
    setQueue(newQueue);
    setIndex(i < 0 ? 0 : i);
  }, [currentTrack, playlist]);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (status.playing) { playlist.pause(); return; }
    if (status.duration && status.currentTime >= status.duration - 0.5) playlist.seekTo(0).catch(() => {});
    playlist.play();
  }, [currentTrack, playlist, status.playing, status.currentTime, status.duration]);

  const pause = useCallback(() => { try { playlist.pause(); } catch (e) { /* nothing playing */ } }, [playlist]);
  const seekTo = useCallback((seconds) => { playlist.seekTo(seconds).catch(() => {}); }, [playlist]);

  const next = useCallback(() => {
    if (!currentTrack) return;
    if (!sleepAfterTrack && shuffleMode !== 'off') {
      const ready = native.current[playlist.currentIndex + 1];
      if (ready?.qid !== plannedNext?.qid || (!plannedNext && queue.length > 1)) return;
    }
    if (playlist.currentIndex < playlist.trackCount - 1) {
      playlist.next();
      followNative();
    } else if (queue.length > 1) {
      setIndex(index + 1 < queue.length ? index + 1 : 0); // end of the list: wrap around
    } else {
      playlist.seekTo(0).catch(() => {});
    }
  }, [currentTrack, playlist, followNative, queue.length, index, plannedNext, shuffleMode, sleepAfterTrack]);
  nextRef.current = next;

  const previous = useCallback(() => {
    if (!currentTrack) return;
    // Like most players: go to the start if more than 3s in, otherwise the song before.
    if (status.currentTime > 3) { playlist.seekTo(0).catch(() => {}); return; }
    if (playlist.currentIndex > 0) {
      playlist.previous();
      followNative();
    } else if (index > 0) {
      setIndex(index - 1);
    } else {
      playlist.seekTo(0).catch(() => {});
    }
  }, [currentTrack, playlist, followNative, status.currentTime, index]);

  // ---- queue management ----
  const playNext = useCallback((track) => {
    if (index < 0) return playTrack(track);
    setQueue((q) => [...q.slice(0, index + 1), toEntry(fresh(track), { manual: true }), ...q.slice(index + 1)]);
  }, [index, playTrack]);

  const addToQueue = useCallback((track) => {
    if (index < 0) return playTrack(track);
    setQueue((q) => {
      // Keep "Add to queue" songs together, right after other queued songs.
      let at = index + 1;
      while (at < q.length && q[at].manual) at += 1;
      return smart ? [...q.slice(0, at), toEntry(fresh(track), { manual: true }), ...q.slice(at)] : [...q, toEntry(fresh(track), { manual: true })];
    });
  }, [index, playTrack, smart]);

  const removeFromQueue = useCallback((qid) => {
    if (smartNext && qid === smartNext.qid) { // "not this one": pick another
      skipped.current.add(smartNext.id);
      setSmartSeed((x) => x + 1);
      return;
    }
    const i = queue.findIndex((t) => t.qid === qid);
    if (i < 0 || i === index) return; // can't remove the song that's playing
    setQueue((q) => q.filter((t) => t.qid !== qid));
    if (i < index) setIndex((x) => x - 1);
  }, [queue, index, smartNext]);

  const jumpTo = useCallback((qid) => {
    if (plannedNext && qid === plannedNext.qid) return next();
    const i = queue.findIndex((t) => t.qid === qid);
    if (i >= 0) setIndex(i);
  }, [queue, plannedNext, next]);

  // Queue screen drag: move the song with `qid` to where the song with `toQid` is.
  const moveInQueue = useCallback((qid, toQid) => {
    if (qid === toQid) return;
    setQueue((q) => {
      const from = q.findIndex((t) => t.qid === qid);
      const to = q.findIndex((t) => t.qid === toQid);
      if (from <= index || to <= index || from < 0 || to < 0) return q; // only songs after the current one
      const next = [...q];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }, [index]);

  const clearUpNext = useCallback(() => {
    setQueue((q) => q.slice(0, index + 1));
  }, [index]);

  // In smart shuffle the queued songs come first, then the smart pick; the rest of the list is skipped.
  const upNext = useMemo(() => {
    if (index < 0) return [];
    const rest = queue.slice(index + 1);
    if (!smart) return rest;
    const manual = [];
    for (const t of rest) { if (!t.manual) break; manual.push(t); }
    return smartNext ? [...manual, smartNext] : manual;
  }, [queue, index, smart, smartNext]);

  // ---- Android Auto: the car lists what's playing and what's next; a song picked there plays ----
  useEffect(() => {
    const list = [currentTrack, ...upNext].filter(Boolean).slice(0, 100);
    setCarQueue(list.map((t) => ({ id: t.qid, title: t.title || 'Song', artist: t.artist || '', artwork: t.artwork || '' })));
  }, [currentTrack, upNext]);
  const carPick = useRef(null);
  useEffect(() => {
    carPick.current = (qid) => {
      if (qid === currentTrack?.qid) { try { playlist.play(); } catch (e) { /* nothing loaded */ } return; }
      jumpTo(qid);
    };
  });
  useEffect(() => onCarPick((qid) => carPick.current?.(qid)), []);

  // Lyrics on the lock screen and in the car (components/LockScreenLyrics.js): the line being sung
  // takes the artist's place; null puts the artist back.
  const setLockLine = useCallback((line) => {
    if (!currentTrack || !lockScreenOn.current) return;
    const meta = metaOf(fresh(currentTrack));
    const art = lockArt.current.qid === currentTrack.qid ? lockArt.current.url : null;
    try {
      playlist.updateLockScreenMetadata({
        ...meta,
        ...(art ? { artworkUrl: art } : null),
        ...(line ? { artist: line, albumTitle: currentTrack.artist } : null),
      });
    } catch (e) { /* optional */ }
  }, [currentTrack, playlist]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- sleep timer ----
  const setSleepTimer = useCallback((minutes) => {
    // minutes: number | 'end' | null (cancel)
    if (minutes === 'end') { setSleepAt(null); setSleepAfterTrack(true); return; }
    setSleepAfterTrack(false);
    setSleepAt(minutes ? Date.now() + minutes * 60 * 1000 : null);
  }, []);

  useEffect(() => {
    if (!sleepAt) return;
    const t = setTimeout(() => {
      playlist.pause();
      setSleepAt(null);
    }, Math.max(0, sleepAt - Date.now()));
    return () => clearTimeout(t);
  }, [sleepAt, playlist]);

  const value = useMemo(() => ({
    currentTrack,
    queue,
    upNext,
    isPlaying: !!status.playing,
    playSpeed, longTrack,
    isBuffering: !!status.isBuffering,
    position: status.currentTime || 0,
    duration: status.duration || 0,
    shuffle,
    smartShuffle: smart,
    shuffleMode,
    repeat,
    sleepAt,
    sleepAfterTrack,
    playTrack,
    togglePlay,
    pause,
    next,
    previous,
    seekTo,
    toggleShuffle: () => setShuffleMode((m) => nextShuffle[m]),
    cycleRepeat: () => setRepeat((r) => nextRepeat[r]),
    playNext,
    addToQueue,
    removeFromQueue,
    jumpTo,
    clearUpNext,
    moveInQueue,
    setSleepTimer,
    eqStatus,
    startWakeFade,
    setLockLine,
    // The player's audio session (the visualizer reads it), or 0.
    audioSession: () => { try { return playlist.audioSessionId || 0; } catch (e) { return 0; } },
  }), [currentTrack, queue, upNext, status.playing, status.isBuffering, status.currentTime, status.duration,
    shuffle, smart, shuffleMode, repeat, sleepAt, sleepAfterTrack, playTrack, togglePlay, pause, next, previous, seekTo,
    playNext, addToQueue, removeFromQueue, jumpTo, clearUpNext, moveInQueue, setSleepTimer, eqStatus, playSpeed, longTrack, startWakeFade, playlist, setLockLine]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside <PlayerProvider>');
  return ctx;
}
