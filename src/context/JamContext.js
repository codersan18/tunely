import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_URL } from '../api/catalog';
import { usePlayer } from './PlayerContext';
import { useLocalMusic } from './LocalMusicContext';
import { songKey } from '../utils/songKey';
import { toast } from '../utils/platform';
import { tr } from '../i18n';

// Listen together: the host's phone reports the song it plays (as its hashed key, never the name)
// and where it is; friends who typed the code play the same song at the same spot, if it's on
// their phone too. Backend: /jams in backend/index.mjs.
const JamContext = createContext(null);
const HOST_EVERY = 4000; // ms between the host's reports
const GUEST_EVERY = 3000; // ms between a friend's checks
const DRIFT = 2.5; // seconds apart before a friend's phone jumps to the host's spot

async function call(path, method = 'GET', body) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(data?.message || tr('Failed ({status})', { status: res.status })); e.status = res.status; throw e; }
  return data;
}

export function JamProvider({ children }) {
  const player = usePlayer();
  const { tracks } = useLocalMusic();
  // null | { role: 'host', code, token } | { role: 'guest', code, missing: bool }
  const [jam, setJam] = useState(null);
  const p = useRef(player); p.current = player;

  // ---- host ----
  const report = useCallback(() => {
    if (jam?.role !== 'host') return;
    const { currentTrack, position, isPlaying } = p.current;
    call(`/jams/${jam.code}`, 'POST', { token: jam.token, songKey: songKey(currentTrack), position: position || 0, playing: !!isPlaying })
      .catch((e) => { if (e.status === 404) { setJam(null); toast(tr('Listen together ended.')); } });
  }, [jam]);
  useEffect(() => {
    if (jam?.role !== 'host') return undefined;
    report();
    const t = setInterval(report, HOST_EVERY);
    return () => clearInterval(t);
  }, [jam, report]);
  // Report straight away when the song changes or it's paused, played or moved.
  useEffect(() => { report(); }, [player.currentTrack?.qid, player.isPlaying, report]);

  // ---- friend ----
  const byKey = useMemo(() => {
    if (jam?.role !== 'guest') return null;
    const m = new Map();
    tracks.forEach((t) => { const k = songKey(t); if (k && !m.has(k)) m.set(k, t); });
    return m;
  }, [jam?.role, tracks]);
  const follow = useCallback(async () => {
    if (jam?.role !== 'guest') return;
    let s;
    try { s = await call(`/jams/${jam.code}`); } catch (e) {
      if (e.status === 404) { setJam(null); toast(tr('The host ended Listen together.')); }
      return;
    }
    const { currentTrack, position, isPlaying, playTrack, pause, togglePlay, seekTo } = p.current;
    if (!s.songKey) return;
    const mine = songKey(currentTrack);
    if (mine !== s.songKey) {
      const t = byKey?.get(s.songKey);
      setJam((j) => (j && j.missing !== !t ? { ...j, missing: !t } : j));
      if (t) playTrack(t, [t]);
      return;
    }
    setJam((j) => (j && j.missing ? { ...j, missing: false } : j));
    if (Math.abs((position || 0) - s.position) > DRIFT) seekTo(s.position);
    if (s.playing && !isPlaying) togglePlay();
    if (!s.playing && isPlaying) pause();
  }, [jam?.role, jam?.code, byKey]);
  useEffect(() => {
    if (jam?.role !== 'guest') return undefined;
    follow();
    const t = setInterval(follow, GUEST_EVERY);
    return () => clearInterval(t);
  }, [jam?.role, follow]);

  const start = useCallback(async () => {
    const { code, token } = await call('/jams', 'POST');
    setJam({ role: 'host', code, token });
    return code;
  }, []);
  const join = useCallback(async (raw) => {
    const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    await call(`/jams/${code}`); // throws "No session with that code."
    setJam({ role: 'guest', code, missing: false });
  }, []);
  const leave = useCallback(() => {
    setJam((j) => {
      if (j?.role === 'host') call(`/jams/${j.code}?token=${encodeURIComponent(j.token)}`, 'DELETE').catch(() => {});
      return null;
    });
  }, []);

  const value = useMemo(() => ({ jam, start, join, leave }), [jam, start, join, leave]);
  return <JamContext.Provider value={value}>{children}</JamContext.Provider>;
}

export function useJam() {
  return useContext(JamContext) || { jam: null, start: async () => null, join: async () => {}, leave: () => {} };
}
