import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, PanResponder, Platform, ActivityIndicator, ScrollView, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useEventListener } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { useVideos } from '../context/VideosContext';
import { usePlayer } from '../context/PlayerContext';
import Slider from '../components/Slider';
import { videoTime } from '../components/VideoThumb';
import {
  getBrightness, setBrightness, restoreBrightness, getVolume, setVolume, landscape, portrait, CAN_ROTATE, DIM_WITH_OVERLAY,
} from '../utils/videoControls';
import { parseSubtitles, cueAt } from '../utils/subtitles';
import { readTextFile, readSiblingText } from '../utils/textFile';
import { VIDEO_TOOLS_SUPPORTED } from '../../modules/audio-editor';
import { tr } from '../i18n';

// A video player like MX Player:
// - swipe up/down on the left half: brightness; on the right half: volume (a level bar shows on that side)
// - swipe sideways: seek; double-tap the left/right side: back/forward; tap: show/hide controls
// - captions: the video's own subtitle tracks, a .srt / .vtt with the same name next to the video
//   (loaded by itself), or one picked (size, color, background, delay)
// - settings panel: speed, fit / zoom / stretch, audio track, repeat, gestures, background play
// - lock (taps and swipes off), turn the screen
// - carries on where each video was stopped; next/previous in the folder; plays the next one at the end
// - optionally keeps playing in the background (with a notification), like a song

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];
const FITS = [
  { fit: 'contain', label: tr('Fit'), icon: 'contract-outline' },
  { fit: 'cover', label: tr('Zoom'), icon: 'expand-outline' },
  { fit: 'fill', label: tr('Stretch'), icon: 'resize-outline' },
];
const CAPTION_SIZES = { S: 14, M: 18, L: 23, XL: 30 };
const CAPTION_COLORS = ['#FFFFFF', '#FFEB3B', '#80DEEA', '#B9F6CA'];
const CAPTION_BGS = [['none', 'None'], ['shadow', 'Shadow'], ['box', 'Box']];
const REPEATS = [['off', tr('Off')], ['one', tr('This video')], ['folder', 'Folder']];
const DOUBLE_TAP_SECONDS = [5, 10, 15, 30];
const PREF_DEFAULTS = {
  swipeLevels: true, swipeSeek: true, doubleTapSeconds: 10, repeat: 'folder',
  capSize: 'M', capColor: '#FFFFFF', capBg: 'shadow', speed: 1,
};
const BG_KEY = 'viberoom:video-background:v1';
const PREFS_KEY = 'viberoom:video-prefs:v1';
const MARKS_KEY = 'viberoom:video-marks:v1'; // { [video id]: [seconds, ...] } bookmarks
const SUBS_KEY = 'viberoom:video-subs:v1:'; // + video id → { name, text } of the subtitle file picked for it
const HIDE_MS = 3500;
const DOUBLE_TAP_MS = 280;

function Chips({ options, value, onPick }) {
  return (
    <View style={styles.chips}>
      {options.map(([v, label]) => (
        <Pressable key={String(v)} onPress={() => onPick(v)} style={[styles.chip, value === v && styles.chipOn]}
          accessibilityState={{ selected: value === v }}>
          <Text style={[styles.chipText, value === v && { color: colors.onAccent }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Row({ title, sub, value, onChange }) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.panelLabel}>{title}</Text>
        {!!sub && <Text style={styles.panelSub}>{sub}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange}
        trackColor={{ true: colors.accentDark, false: 'rgba(255,255,255,0.2)' }} thumbColor={value ? colors.accent : '#ddd'} />
    </View>
  );
}

// MX-style level bar on the side being swiped: brightness on the left, volume on the right.
function LevelBar({ kind, value, insets }) {
  const bright = kind === 'bright';
  const icon = bright ? (value < 0.34 ? 'sunny-outline' : 'sunny') : value === 0 ? 'volume-mute' : value < 0.5 ? 'volume-low' : 'volume-high';
  return (
    <View pointerEvents="none" style={[styles.levelWrap, bright ? { left: insets.left + 28 } : { right: insets.right + 28 }]}>
      <View style={styles.level}>
        <Ionicons name={icon} size={22} color="#fff" />
        <View style={styles.levelTrack}>
          <View style={[styles.levelFill, { height: `${Math.round(value * 100)}%` }]} />
        </View>
        <Text style={styles.levelText}>{Math.round(value * 100)}</Text>
      </View>
    </View>
  );
}

export default function VideoPlayerScreen({ route, navigation }) {
  // Plays `ids` in that order (a sorted folder, search results, Continue watching), else the folder.
  const { folder, ids, index: startIndex = 0 } = route.params || {};
  const { folders, videos: allVideos, positionOf, savePosition } = useVideos();
  const list = useMemo(() => {
    if (ids?.length) {
      const byId = new Map((allVideos || []).map((v) => [v.id, v]));
      return ids.map((id) => byId.get(id)).filter(Boolean);
    }
    return folders.find((f) => f.name === folder)?.videos || [];
  }, [folders, folder, ids, allVideos]);
  const [index, setIndex] = useState(startIndex);
  const video = list[index];
  const { isPlaying: musicPlaying, pause: pauseMusic } = usePlayer();
  const insets = useSafeAreaInsets();

  const player = useVideoPlayer(video ? { uri: video.uri, metadata: { title: video.filename } } : null, (p) => {
    p.timeUpdateEventInterval = 0.25;
    p.keepScreenOnWhilePlaying = true;
    p.play();
  });

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video?.duration || 0);
  const [ready, setReady] = useState(false);
  const [controls, setControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [fitIndex, setFitIndex] = useState(0);
  const [rotated, setRotated] = useState(false); // landscape
  const [background, setBackground] = useState(false);
  const [hint, setHint] = useState(null); // { icon, text } while seeking / double-tapping
  const [level, setLevel] = useState(null); // { kind: 'bright' | 'volume', value } while swiping
  const [dim, setDim] = useState(1); // browser "brightness" (DIM_WITH_OVERLAY)
  const [seekPreview, setSeekPreview] = useState(null);
  const [panel, setPanel] = useState(false); // the settings panel
  const [prefs, setPrefs] = useState(PREF_DEFAULTS);
  // Captions: the video's own tracks, and/or a subtitle file.
  const [subTracks, setSubTracks] = useState([]);
  const [subTrack, setSubTrack] = useState(null);
  const [audioTracks, setAudioTracks] = useState([]);
  const [audioTrack, setAudioTrack] = useState(null);
  const [subFile, setSubFile] = useState(null); // { name, cues }
  const [showFile, setShowFile] = useState(false);
  const [subDelay, setSubDelay] = useState(0);
  const [marks, setMarks] = useState([]); // this video's bookmarks (seconds)
  const [ab, setAb] = useState({ a: null, b: null }); // A-B repeat: loop from a to b
  const abRef = useRef(ab); abRef.current = ab;
  const layout = useRef({ w: 1, h: 1 });
  const hideTimer = useRef(null);
  const lastSaved = useRef(0);
  const resumed = useRef(false);

  // Music stops when a video starts.
  useEffect(() => { if (musicPlaying) pauseMusic(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Remembered: background playing and the player settings.
  useEffect(() => {
    AsyncStorage.getItem(BG_KEY).then((v) => setBackground(v === '1')).catch(() => {});
    AsyncStorage.getItem(PREFS_KEY).then((raw) => { if (raw) setPrefs({ ...PREF_DEFAULTS, ...JSON.parse(raw) }); }).catch(() => {});
  }, []);
  const setPref = (patch) => setPrefs((p) => {
    const next = { ...p, ...patch };
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  });
  // The speed is remembered too, so the next video plays at the same speed.
  const speed = SPEEDS.includes(prefs.speed) ? prefs.speed : 1;
  const setSpeed = (v) => setPref({ speed: v });
  useEffect(() => {
    if (!player) return;
    try { player.staysActiveInBackground = background; player.showNowPlayingNotification = background; } catch (e) { /* web */ }
  }, [player, background]);
  useEffect(() => { if (player) { try { player.loop = prefs.repeat === 'one'; } catch (e) { /* released */ } } }, [player, prefs.repeat]);

  // Turn the screen for landscape videos; back to upright and normal brightness when closing.
  useEffect(() => {
    if (video && video.width > video.height) { landscape(); setRotated(true); }
  }, [video?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { portrait(); restoreBrightness(); }, []);

  useEffect(() => { if (player) { try { player.playbackRate = speed; } catch (e) { /* not ready */ } } }, [player, speed]);

  // A new video: start from where it was stopped, once it's ready; bring back its subtitle file.
  useEffect(() => {
    resumed.current = false; setReady(false); setTime(0); setDuration(video?.duration || 0);
    setSubFile(null); setShowFile(false); setSubDelay(0); setSubTracks([]); setSubTrack(null); setAudioTracks([]); setAudioTrack(null);
    if (!video) return;
    let gone = false;
    (async () => {
      // A subtitle file picked for this video before, or else one next to it with the same name.
      let saved = null;
      try { saved = JSON.parse((await AsyncStorage.getItem(SUBS_KEY + video.id)) || 'null'); } catch (e) { /* none */ }
      if (!saved) {
        for (const ext of ['srt', 'vtt', 'SRT']) {
          const text = await readSiblingText(video.uri, ext);
          if (text) { saved = { name: `${video.filename.replace(/\.[^.]+$/, '')}.${ext.toLowerCase()}`, text }; break; }
        }
      }
      if (gone || !saved) return;
      const cues = parseSubtitles(saved.text);
      if (cues.length) { setSubFile({ name: saved.name, cues }); setShowFile(true); }
    })();
    return () => { gone = true; };
  }, [video?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'readyToPlay') return;
    setReady(true);
    if (Number.isFinite(player.duration) && player.duration > 0) setDuration(player.duration);
    if (!resumed.current) { try { player.play(); } catch (e) { /* released */ } }
    if (!resumed.current && video) {
      resumed.current = true;
      positionOf(video.id).then((pos) => {
        const d = (Number.isFinite(player.duration) && player.duration) || video.duration || 0;
        if (pos > 5 && (!d || pos < d - 5)) { player.currentTime = pos; flash('refresh', tr('Resumed at {x}', { x: videoTime(pos) })); }
      });
    }
  });
  useEventListener(player, 'sourceLoad', (e) => {
    setSubTracks(e.availableSubtitleTracks || []);
    setAudioTracks(e.availableAudioTracks || []);
    try { setSubTrack(player.subtitleTrack); setAudioTrack(player.audioTrack); } catch (err) { /* released */ }
  });
  useEventListener(player, 'availableSubtitleTracksChange', (e) => setSubTracks(e.availableSubtitleTracks || []));
  useEventListener(player, 'subtitleTrackChange', (e) => setSubTrack(e.subtitleTrack || null));
  useEventListener(player, 'availableAudioTracksChange', (e) => setAudioTracks(e.availableAudioTracks || []));
  useEventListener(player, 'audioTrackChange', (e) => setAudioTrack(e.audioTrack || null));
  useEventListener(player, 'playingChange', ({ isPlaying }) => setPlaying(isPlaying));
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    const { a, b } = abRef.current;
    if (a != null && b != null && currentTime >= b) { try { player.currentTime = a; } catch (e) { /* released */ } setTime(a); return; }
    setTime(currentTime);
    if (video && Math.abs(currentTime - lastSaved.current) > 5) { lastSaved.current = currentTime; savePosition(video.id, currentTime); }
  });
  useEventListener(player, 'playToEnd', () => {
    if (video) savePosition(video.id, 0);
    if (prefs.repeat === 'folder' && index < list.length - 1) setIndex(index + 1);
  });

  // ---- bookmarks and A-B repeat ----
  useEffect(() => {
    setAb({ a: null, b: null });
    setMarks([]);
    if (!video) return undefined;
    let alive = true;
    AsyncStorage.getItem(MARKS_KEY).then((raw) => {
      if (alive) setMarks((JSON.parse(raw || '{}')[video.id]) || []);
    }).catch(() => {});
    return () => { alive = false; };
  }, [video?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveMarks = (list) => {
    setMarks(list);
    const id = video?.id;
    if (!id) return;
    AsyncStorage.getItem(MARKS_KEY).then((raw) => {
      const all = JSON.parse(raw || '{}');
      delete all[id];
      if (list.length) all[id] = list;
      return AsyncStorage.setItem(MARKS_KEY, JSON.stringify(all));
    }).catch(() => {});
  };
  const addMark = () => {
    const t = Math.round(player?.currentTime || time);
    if (marks.some((m) => Math.abs(m - t) < 2)) { flash('bookmark', tr('Already marked')); return; }
    saveMarks([...marks, t].sort((x, y) => x - y));
    flash('bookmark', tr('Marked {x}', { x: videoTime(t) }));
    showControls();
  };
  const jumpTo = (t) => { if (player) { player.currentTime = t; setTime(t); } };
  // A-B: first tap marks A, the second marks B and starts looping, the third stops it.
  const cycleAb = () => {
    const t = player?.currentTime || time;
    if (ab.a == null) { setAb({ a: t, b: null }); flash('repeat', tr('A: {x}. Tap again at B', { x: videoTime(t) })); }
    else if (ab.b == null) {
      if (t <= ab.a + 1) { flash('repeat', 'B must be after A'); return; }
      setAb({ a: ab.a, b: t }); jumpTo(ab.a); flash('repeat', tr('Looping {x} – {x2}', { x: videoTime(ab.a), x2: videoTime(t) }));
    } else { setAb({ a: null, b: null }); flash('repeat', 'A-B repeat off'); }
    showControls();
  };

  // Remember the place when leaving.
  const saveNow = useCallback(() => {
    if (!video || !player) return;
    try {
      const t = player.currentTime;
      const d = player.duration || duration;
      savePosition(video.id, d && t > d - 5 ? 0 : t);
    } catch (e) { /* released */ }
  }, [video, player, duration, savePosition]);
  useEffect(() => () => saveNow(), [saveNow]);

  // ---- controls showing / hiding ----
  const showControls = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), HIDE_MS);
  }, []);
  useEffect(() => { showControls(); return () => clearTimeout(hideTimer.current); }, [showControls]);
  // The controls stay while the settings panel is open.
  useEffect(() => { if (panel) { clearTimeout(hideTimer.current); setControls(true); } }, [panel]);

  const hintTimer = useRef(null);
  const flash = (icon, text) => {
    setHint({ icon, text });
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 900);
  };

  const togglePlay = () => { if (!player) return; if (player.playing) player.pause(); else player.play(); showControls(); };
  const seekBy = (s) => {
    if (!player) return;
    player.currentTime = Math.max(0, Math.min((player.duration || duration || 0), player.currentTime + s));
    flash(s < 0 ? 'play-back' : 'play-forward', `${s < 0 ? '−' : '+'}${Math.abs(s)} s`);
  };
  const go = (d) => { saveNow(); const n = index + d; if (n >= 0 && n < list.length) setIndex(n); };
  const close = () => { saveNow(); navigation.goBack(); };

  // ---- captions ----
  const chooseCaptions = (choice) => { // 'off' | 'file' | a subtitle track
    try { player.subtitleTrack = choice && typeof choice === 'object' ? choice : null; } catch (e) { /* released */ }
    setShowFile(choice === 'file');
  };
  const loadSubtitleFile = async () => {
    const wasPlaying = player?.playing;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const text = await readTextFile(asset);
      const cues = parseSubtitles(text);
      if (!cues.length) { flash('alert-circle', tr('No captions found. Pick a .srt or .vtt file.')); return; }
      const name = asset.name || 'Subtitles';
      setSubFile({ name, cues }); setSubDelay(0); chooseCaptions('file');
      flash('text', `${name} · ${cues.length} lines`);
      if (video) AsyncStorage.setItem(SUBS_KEY + video.id, JSON.stringify({ name, text })).catch(() => {});
    } catch (e) {
      flash('alert-circle', tr('Couldn\'t read that file'));
    } finally {
      if (wasPlaying) { try { player.play(); } catch (e) { /* released */ } }
    }
  };
  const removeSubtitleFile = () => {
    setSubFile(null); setShowFile(false);
    if (video) AsyncStorage.removeItem(SUBS_KEY + video.id).catch(() => {});
  };
  const caption = showFile && subFile ? cueAt(subFile.cues, time - subDelay) : '';
  const captionsOn = (showFile && !!subFile) || !!subTrack;

  // ---- gestures ----
  const gesture = useRef({});
  const lastTap = useRef({ at: 0, side: null });
  const tapTimer = useRef(null);
  const levelTimer = useRef(null);
  const state = useRef({}); state.current = { locked, duration, player, controls, prefs };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
    onPanResponderGrant: (e) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const G = { x, y, mode: null, t0: state.current.player?.currentTime || 0 };
      gesture.current = G;
      if (!state.current.locked) {
        G.v0 = getVolume(state.current.player);
        if (DIM_WITH_OVERLAY) G.b0 = dimRef.current;
        else getBrightness().then((b) => { if (G.b0 == null) G.b0 = b; });
      }
    },
    onPanResponderMove: (e, g) => {
      const s = state.current;
      const G = gesture.current;
      if (s.locked) return;
      const { w, h } = layout.current;
      if (!G.mode && (Math.abs(g.dx) > 12 || Math.abs(g.dy) > 12)) {
        if (Math.abs(g.dx) > Math.abs(g.dy)) G.mode = s.prefs.swipeSeek ? 'seek' : 'none';
        else G.mode = s.prefs.swipeLevels ? (G.x < w / 2 ? 'bright' : 'volume') : 'none';
        G.dy0 = g.dy; // levels move from where the swipe was recognised, so they don't jump
        clearTimeout(levelTimer.current);
      }
      const dy = g.dy - (G.dy0 || 0);
      if (G.mode === 'seek') {
        const span = Math.min(Math.max(s.duration, 60), 180); // a full swipe moves up to 3 min
        const target = Math.max(0, Math.min(s.duration || 1e9, G.t0 + (g.dx / w) * span));
        G.target = target;
        setSeekPreview({ target, delta: target - G.t0 });
      } else if (G.mode === 'bright') {
        if (G.b0 == null) G.b0 = 0.5; // the phone hasn't answered yet
        const v = Math.max(0.01, Math.min(1, G.b0 - dy / (h * 0.6)));
        if (DIM_WITH_OVERLAY) { dimRef.current = v; setDim(v); } else setBrightness(v);
        setLevel({ kind: 'bright', value: v });
      } else if (G.mode === 'volume') {
        const v = setVolume(s.player, (G.v0 ?? 0.5) - dy / (h * 0.6));
        setLevel({ kind: 'volume', value: v });
      }
    },
    onPanResponderRelease: (e) => {
      const s = state.current;
      const G = gesture.current;
      if (G.mode === 'seek' && s.player && G.target != null) { s.player.currentTime = G.target; }
      if (G.mode) {
        setSeekPreview(null);
        clearTimeout(levelTimer.current);
        levelTimer.current = setTimeout(() => setLevel(null), 700);
        return;
      }
      // A tap: double-tap the sides to skip, single tap shows/hides the controls.
      const x = e.nativeEvent.locationX;
      const side = x < layout.current.w / 3 ? 'left' : x > (layout.current.w * 2) / 3 ? 'right' : 'middle';
      const now = Date.now();
      if (!s.locked && now - lastTap.current.at < DOUBLE_TAP_MS && side === lastTap.current.side) {
        clearTimeout(tapTimer.current);
        lastTap.current = { at: 0, side: null };
        const step = s.prefs.doubleTapSeconds;
        if (side === 'left') seekByRef.current(-step);
        else if (side === 'right') seekByRef.current(step);
        else togglePlayRef.current();
        return;
      }
      lastTap.current = { at: now, side };
      clearTimeout(tapTimer.current);
      tapTimer.current = setTimeout(() => {
        if (s.controls) setControls(false); else showControlsRef.current();
      }, DOUBLE_TAP_MS);
    },
    onPanResponderTerminationRequest: () => false,
  }), []);
  const dimRef = useRef(1);
  const seekByRef = useRef(seekBy); seekByRef.current = seekBy;
  const togglePlayRef = useRef(togglePlay); togglePlayRef.current = togglePlay;
  const showControlsRef = useRef(showControls); showControlsRef.current = showControls;

  // Keyboard on the web: space, arrows, c (captions), Escape.
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKey = (e) => {
      if (e.key === ' ') { e.preventDefault(); togglePlayRef.current(); }
      else if (e.key === 'ArrowLeft') seekByRef.current(-prefs.doubleTapSeconds);
      else if (e.key === 'ArrowRight') seekByRef.current(prefs.doubleTapSeconds);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const v = setVolume(player, getVolume(player) + (e.key === 'ArrowUp' ? 0.1 : -0.1));
        setLevel({ kind: 'volume', value: v });
        clearTimeout(levelTimer.current);
        levelTimer.current = setTimeout(() => setLevel(null), 900);
      } else if (e.key === 'c' && subFile) setShowFile((v) => !v);
      else if (e.key === 'Escape') { if (panel) setPanel(false); else close(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!video) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.msg}>{tr('This video isn\'t available any more.')}</Text>
        <Pressable onPress={() => navigation.goBack()} style={styles.pill}><Text style={styles.pillText}>{tr('Back')}</Text></Pressable>
      </View>
    );
  }

  const fit = FITS[fitIndex];
  const toggleBackground = (next = !background) => {
    setBackground(next);
    AsyncStorage.setItem(BG_KEY, next ? '1' : '0').catch(() => {});
    flash('headset', next ? tr('Keeps playing in the background') : tr('Pauses in the background'));
    showControls();
  };
  const captionChoice = showFile && subFile ? 'file' : subTrack ? (subTrack.id ?? subTrack.language) : 'off';
  const captionOptions = [
    ['off', tr('Off')],
    ...subTracks.map((t) => [t.id ?? t.language, t.label || t.name || t.language || 'Track']),
    ...(subFile ? [['file', subFile.name]] : []),
  ];
  const pickCaption = (v) => {
    if (v === 'off' || v === 'file') chooseCaptions(v);
    else chooseCaptions(subTracks.find((t) => (t.id ?? t.language) === v) || 'off');
  };
  const captionsBottom = controls && !locked ? insets.bottom + 112 : insets.bottom + 28;
  const capStyle = {
    fontSize: CAPTION_SIZES[prefs.capSize] || 18,
    color: prefs.capColor,
    ...(prefs.capBg === 'box' ? { backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 8, paddingVertical: 2 } : null),
    ...(prefs.capBg === 'shadow' ? { textShadowColor: '#000', textShadowRadius: 4, textShadowOffset: { width: 1, height: 1 } } : null),
  };

  return (
    <View style={styles.screen} onLayout={(e) => { layout.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
      <StatusBar hidden />
      <View style={StyleSheet.absoluteFill}>
        <VideoView player={player} style={styles.fill} contentFit={fit.fit} nativeControls={false}
          allowsPictureInPicture startsPictureInPictureAutomatically={background} />
      </View>
      {DIM_WITH_OVERLAY && dim < 1 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${0.85 * (1 - dim)})` }]} />}

      {/* gestures */}
      <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />

      {!!caption && (
        <View pointerEvents="none" style={[styles.captionWrap, { bottom: captionsBottom, left: insets.left + 24, right: insets.right + 24 }]}>
          <Text style={[styles.caption, capStyle]}>{caption}</Text>
        </View>
      )}

      {!ready && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}><ActivityIndicator color="#fff" size="large" /></View>}

      {level && <LevelBar kind={level.kind} value={level.value} insets={insets} />}

      {(hint || seekPreview) && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <View style={styles.hint}>
            {seekPreview ? (
              <>
                <Text style={styles.hintBig}>{videoTime(seekPreview.target)}</Text>
                <Text style={styles.hintSmall}>{seekPreview.delta < 0 ? '−' : '+'}{videoTime(Math.abs(seekPreview.delta))}</Text>
              </>
            ) : (
              <>
                <Ionicons name={hint.icon} size={30} color="#fff" />
                <Text style={styles.hintSmall}>{hint.text}</Text>
              </>
            )}
          </View>
        </View>
      )}

      {locked ? (
        controls && (
          <Pressable onPress={() => { setLocked(false); showControls(); }} style={[styles.lock, { top: insets.top + 16, left: insets.left + 16 }]}
            accessibilityLabel={tr('Unlock')}>
            <Ionicons name="lock-closed" size={22} color="#fff" />
          </Pressable>
        )
      ) : controls && (
        <>
          {/* top */}
          <View style={[styles.topBar, { paddingTop: insets.top + 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
            <Pressable onPress={close} hitSlop={10} accessibilityLabel={tr('Close')}><Ionicons name="chevron-back" size={28} color="#fff" /></Pressable>
            <Text numberOfLines={1} style={styles.title}>{video.filename}</Text>
            <Pressable onPress={() => toggleBackground()} hitSlop={10} accessibilityLabel={tr('Play in the background')}>
              <Ionicons name={background ? 'headset' : 'headset-outline'} size={22} color={background ? colors.accent : '#fff'} />
            </Pressable>
            <Pressable onPress={() => { setLocked(true); setPanel(false); flash('lock-closed', tr('Locked: tap, then the lock to unlock')); }} hitSlop={10} accessibilityLabel={tr('Lock')}>
              <Ionicons name="lock-open-outline" size={22} color="#fff" />
            </Pressable>
            <Pressable onPress={() => setPanel(true)} hitSlop={10} accessibilityLabel={tr('Settings')}>
              <Ionicons name="settings-outline" size={22} color="#fff" />
            </Pressable>
          </View>

          {/* middle */}
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.center]}>
            <View style={styles.middle}>
              <Pressable onPress={() => go(-1)} disabled={index === 0} hitSlop={10} accessibilityLabel={tr('Previous video')}>
                <Ionicons name="play-skip-back" size={30} color={index === 0 ? 'rgba(255,255,255,0.3)' : '#fff'} />
              </Pressable>
              <Pressable onPress={togglePlay} style={styles.playButton} accessibilityLabel={playing ? tr('Pause') : tr('Play')}>
                <Ionicons name={playing ? 'pause' : 'play'} size={40} color="#fff" style={!playing && { marginLeft: 4 }} />
              </Pressable>
              <Pressable onPress={() => go(1)} disabled={index >= list.length - 1} hitSlop={10} accessibilityLabel={tr('Next video')}>
                <Ionicons name="play-skip-forward" size={30} color={index >= list.length - 1 ? 'rgba(255,255,255,0.3)' : '#fff'} />
              </Pressable>
            </View>
          </View>

          {/* bottom */}
          <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
            <View style={styles.seekRow}>
              <Text style={styles.time}>{videoTime(time)}</Text>
              <Slider value={Math.min(time, duration || time)} min={0} max={Math.max(duration, 1)} step={1}
                onChange={(v) => { if (player) { player.currentTime = v; setTime(v); } showControls(); }} style={{ flex: 1 }} />
              <Text style={styles.time}>{videoTime(duration)}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
              <Pressable onPress={() => { const i = (SPEEDS.indexOf(speed) + 1) % SPEEDS.length; setSpeed(SPEEDS[i]); flash('speedometer', `${SPEEDS[i]}×`); showControls(); }}
                style={styles.tool} accessibilityLabel={tr('Playback speed')}>
                <Ionicons name="speedometer-outline" size={18} color="#fff" />
                <Text style={styles.toolText}>{speed}×</Text>
              </Pressable>
              <Pressable onPress={() => { const i = (fitIndex + 1) % FITS.length; setFitIndex(i); flash(FITS[i].icon, FITS[i].label); showControls(); }}
                style={styles.tool} accessibilityLabel={tr('Fit, zoom or stretch')}>
                <Ionicons name={fit.icon} size={18} color="#fff" />
                <Text style={styles.toolText}>{fit.label}</Text>
              </Pressable>
              <Pressable onPress={() => setPanel('captions')} style={[styles.tool, captionsOn && styles.toolOn]} accessibilityLabel={tr('Captions')}>
                <Ionicons name={captionsOn ? 'text' : 'text-outline'} size={18} color={captionsOn ? colors.onAccent : '#fff'} />
                <Text style={[styles.toolText, captionsOn && { color: colors.onAccent }]}>{tr('CC')}</Text>
              </Pressable>
              {CAN_ROTATE && (
                <Pressable onPress={() => { if (rotated) portrait(); else landscape(); setRotated(!rotated); showControls(); }}
                  style={styles.tool} accessibilityLabel={tr('Turn the screen')}>
                  <Ionicons name="phone-landscape-outline" size={18} color="#fff" />
                  <Text style={styles.toolText}>{tr('Rotate')}</Text>
                </Pressable>
              )}
              <Pressable onPress={cycleAb} style={[styles.tool, ab.a != null && styles.toolOn]} accessibilityLabel={tr('A-B repeat')}>
                <Ionicons name="repeat" size={18} color={ab.a != null ? colors.onAccent : '#fff'} />
                <Text style={[styles.toolText, ab.a != null && { color: colors.onAccent }]}>{ab.a == null ? 'A-B' : ab.b == null ? 'A → ?' : tr('A-B on')}</Text>
              </Pressable>
              <Pressable onPress={addMark} onLongPress={() => setPanel('marks')} style={styles.tool} accessibilityLabel={tr('Bookmark this spot')}>
                <Ionicons name="bookmark-outline" size={18} color="#fff" />
                <Text style={styles.toolText}>{tr('Mark')}</Text>
              </Pressable>
              {marks.length > 0 && (
                <Pressable onPress={() => setPanel('marks')} style={styles.tool} accessibilityLabel={tr('Bookmarks')}>
                  <Ionicons name="bookmarks-outline" size={18} color="#fff" />
                  <Text style={styles.toolText}>{marks.length}</Text>
                </Pressable>
              )}
              <Text style={styles.count}>{index + 1} / {list.length}</Text>
            </ScrollView>
          </View>
        </>
      )}

      {/* settings panel, from the right like MX Player */}
      {!!panel && !locked && (
        <>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => { setPanel(false); showControls(); }} accessibilityLabel={tr('Close settings')} />
          <View style={[styles.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, paddingRight: insets.right + 16 }]}>
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle}>{panel === 'captions' ? tr('Captions') : panel === 'marks' ? tr('Bookmarks') : tr('Settings')}</Text>
              {panel === 'captions' && (
                <Pressable onPress={() => setPanel(true)} hitSlop={8}><Text style={styles.panelLink}>{tr('All settings')}</Text></Pressable>
              )}
              <Pressable onPress={() => { setPanel(false); showControls(); }} hitSlop={10} accessibilityLabel={tr('Close settings')}>
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
              {panel === 'marks' ? (
                <>
                  {!marks.length && <Text style={styles.panelSub}>{tr('No bookmarks yet. Tap Mark while watching to save a spot.')}</Text>}
                  {marks.map((m) => (
                    <View key={m} style={styles.subFileRow}>
                      <Pressable onPress={() => { jumpTo(m); setPanel(false); showControls(); }} style={[styles.panelButton, { flex: 1 }]} accessibilityLabel={tr('Go to {x}', { x: videoTime(m) })}>
                        <Ionicons name="bookmark" size={18} color={colors.accent} />
                        <Text style={styles.panelButtonText}>{videoTime(m)}</Text>
                      </Pressable>
                      <Pressable onPress={() => saveMarks(marks.filter((x) => x !== m))} hitSlop={8} accessibilityLabel={tr('Remove the bookmark at {x}', { x: videoTime(m) })}>
                        <Ionicons name="trash-outline" size={20} color="rgba(255,255,255,0.7)" />
                      </Pressable>
                    </View>
                  ))}
                  <Text style={styles.panelSub}>{tr('Tap Mark to save a spot · hold Mark to open this list.')}</Text>
                </>
              ) : (
              <>
              <Text style={styles.panelSection}>{tr('Captions')}</Text>
              <Chips options={captionOptions} value={captionChoice} onPick={pickCaption} />
              <View style={styles.subFileRow}>
                <Pressable onPress={loadSubtitleFile} style={styles.panelButton}>
                  <Ionicons name="document-text-outline" size={18} color="#fff" />
                  <Text style={styles.panelButtonText}>{subFile ? tr('Load another file') : tr('Load subtitle file (.srt, .vtt)')}</Text>
                </Pressable>
                {!!subFile && (
                  <Pressable onPress={removeSubtitleFile} hitSlop={8} accessibilityLabel={tr('Remove subtitle file')}>
                    <Ionicons name="trash-outline" size={20} color="rgba(255,255,255,0.7)" />
                  </Pressable>
                )}
              </View>
              {!!subFile && (
                <>
                  <Text style={styles.panelLabel}>{tr('Delay')}</Text>
                  <View style={styles.delayRow}>
                    <Pressable onPress={() => setSubDelay((d) => Math.round((d - 0.25) * 100) / 100)} style={styles.stepBtn} accessibilityLabel={tr('Captions earlier')}>
                      <Ionicons name="remove" size={18} color="#fff" />
                    </Pressable>
                    <Text style={styles.delayText}>{subDelay > 0 ? '+' : ''}{subDelay.toFixed(2)} s</Text>
                    <Pressable onPress={() => setSubDelay((d) => Math.round((d + 0.25) * 100) / 100)} style={styles.stepBtn} accessibilityLabel={tr('Captions later')}>
                      <Ionicons name="add" size={18} color="#fff" />
                    </Pressable>
                    {subDelay !== 0 && <Pressable onPress={() => setSubDelay(0)} hitSlop={8}><Text style={styles.panelLink}>{tr('Reset')}</Text></Pressable>}
                  </View>
                  <Text style={styles.panelLabel}>{tr('Size')}</Text>
                  <Chips options={Object.keys(CAPTION_SIZES).map((k) => [k, k])} value={prefs.capSize} onPick={(v) => setPref({ capSize: v })} />
                  <Text style={styles.panelLabel}>{tr('Color')}</Text>
                  <View style={styles.chips}>
                    {CAPTION_COLORS.map((c) => (
                      <Pressable key={c} onPress={() => setPref({ capColor: c })} accessibilityLabel={c}
                        style={[styles.swatch, { backgroundColor: c }, prefs.capColor === c && styles.swatchOn]} />
                    ))}
                  </View>
                  <Text style={styles.panelLabel}>{tr('Background')}</Text>
                  <Chips options={CAPTION_BGS} value={prefs.capBg} onPick={(v) => setPref({ capBg: v })} />
                </>
              )}
              {!subFile && !subTracks.length && <Text style={styles.panelSub}>{tr('This video has no captions of its own. Load a subtitle file to add them.')}</Text>}

              {panel !== 'captions' && (
                <>
                  {VIDEO_TOOLS_SUPPORTED && !!video && (
                    <Pressable onPress={() => { const id = video.id; setPanel(false); close(); navigation.navigate('VideoEditor', { id }); }}
                      style={[styles.panelButton, { marginTop: 8 }]} accessibilityRole="button">
                      <Ionicons name="cut-outline" size={18} color="#fff" />
                      <Text style={styles.panelButtonText}>{tr('Edit this video (trim, cut, mute, rotate)')}</Text>
                    </Pressable>
                  )}
                  <Text style={styles.panelSection}>{tr('Playback')}</Text>
                  <Text style={styles.panelLabel}>{tr('Speed')}</Text>
                  <Chips options={SPEEDS.map((s) => [s, `${s}×`])} value={speed} onPick={setSpeed} />
                  <Text style={styles.panelLabel}>{tr('Screen')}</Text>
                  <Chips options={FITS.map((f, i) => [i, f.label])} value={fitIndex} onPick={setFitIndex} />
                  {audioTracks.length > 1 && (
                    <>
                      <Text style={styles.panelLabel}>{tr('Audio')}</Text>
                      <Chips options={audioTracks.map((t) => [t.id ?? t.language, t.label || t.name || t.language || 'Track'])}
                        value={audioTrack ? (audioTrack.id ?? audioTrack.language) : null}
                        onPick={(v) => { const t = audioTracks.find((a) => (a.id ?? a.language) === v); try { if (t) player.audioTrack = t; } catch (e) { /* released */ } }} />
                    </>
                  )}
                  <Text style={styles.panelLabel}>{tr('Repeat')}</Text>
                  <Chips options={REPEATS} value={prefs.repeat} onPick={(v) => setPref({ repeat: v })} />
                  <Row title={tr('Play in the background')} sub={tr('Keeps playing with the screen off, like a song')} value={background} onChange={toggleBackground} />

                  <Text style={styles.panelSection}>{tr('Gestures')}</Text>
                  <Row title={tr('Brightness & volume')} sub={tr('Swipe up/down: left side brightness, right side volume')} value={prefs.swipeLevels} onChange={(v) => setPref({ swipeLevels: v })} />
                  <Row title={tr('Seek by swiping')} sub={tr('Swipe left/right to move through the video')} value={prefs.swipeSeek} onChange={(v) => setPref({ swipeSeek: v })} />
                  <Text style={styles.panelLabel}>{tr('Double-tap to skip')}</Text>
                  <Chips options={DOUBLE_TAP_SECONDS.map((s) => [s, `${s} s`])} value={prefs.doubleTapSeconds} onPick={(v) => setPref({ doubleTapSeconds: v })} />
                </>
              )}
              </>
              )}
            </ScrollView>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  fill: { flex: 1, width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
  msg: { color: '#fff', fontSize: 15, marginBottom: 16 },
  pill: { backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10 },
  pillText: { color: colors.onAccent, fontWeight: '800' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 12, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '700' },
  middle: { flexDirection: 'row', alignItems: 'center', gap: 44 },
  playButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 10, backgroundColor: 'rgba(0,0,0,0.45)' },
  seekRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { color: '#fff', fontSize: 12, fontWeight: '600', minWidth: 44, textAlign: 'center' },
  tools: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)' },
  toolOn: { backgroundColor: colors.accent },
  toolText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  count: { marginLeft: 'auto', paddingLeft: 10, color: 'rgba(255,255,255,0.7)', fontSize: 12 },
  hint: { backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 14, paddingHorizontal: 22, paddingVertical: 14, alignItems: 'center', gap: 4, minWidth: 110 },
  hintBig: { color: '#fff', fontSize: 26, fontWeight: '800' },
  hintSmall: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  lock: { position: 'absolute', width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  levelWrap: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  level: { alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)' },
  levelTrack: { width: 6, height: 150, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', justifyContent: 'flex-end', overflow: 'hidden' },
  levelFill: { width: '100%', borderRadius: 3, backgroundColor: colors.accent },
  levelText: { color: '#fff', fontSize: 13, fontWeight: '800', minWidth: 28, textAlign: 'center' },
  captionWrap: { position: 'absolute', alignItems: 'center' },
  caption: { textAlign: 'center', fontWeight: '700', borderRadius: 4, overflow: 'hidden' },
  panel: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '45%', minWidth: 300, maxWidth: 420, paddingLeft: 16, backgroundColor: 'rgba(16,16,20,0.96)' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  panelTitle: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800' },
  panelLink: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  panelSection: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginTop: 18, marginBottom: 4 },
  panelLabel: { color: '#fff', fontSize: 14, fontWeight: '700', marginTop: 12 },
  panelSub: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 4, lineHeight: 17 },
  panelButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.12)' },
  panelButtonText: { color: '#fff', fontSize: 13, fontWeight: '700', flexShrink: 1 },
  subFileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', paddingHorizontal: 12, paddingVertical: 5 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)' },
  swatchOn: { borderColor: colors.accent, borderWidth: 3 },
  delayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  delayText: { color: '#fff', fontSize: 14, fontWeight: '700', minWidth: 64, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
});
