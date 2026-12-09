import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

// Selecting several songs at once: long-press a song to start, tap others to add or remove them,
// then act on them all from the bar above the tabs (components/SelectionBar.js).
const SelectionContext = createContext(null);

export function SelectionProvider({ children }) {
  const [picked, setPicked] = useState(() => new Map()); // id → track, in the order they were picked

  const toggle = useCallback((track) => setPicked((m) => {
    const next = new Map(m);
    if (next.has(track.id)) next.delete(track.id); else next.set(track.id, track);
    return next;
  }), []);
  const selectAll = useCallback((tracks) => setPicked((m) => {
    const next = new Map(m);
    tracks.forEach((t) => next.set(t.id, t));
    return next;
  }), []);
  const clear = useCallback(() => setPicked(new Map()), []);

  const value = useMemo(() => ({
    selecting: picked.size > 0,
    count: picked.size,
    tracks: [...picked.values()],
    isPicked: (id) => picked.has(id),
    toggle, selectAll, clear,
  }), [picked, toggle, selectAll, clear]);
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection() {
  return useContext(SelectionContext) || { selecting: false, count: 0, tracks: [], isPicked: () => false, toggle: () => {}, selectAll: () => {}, clear: () => {} };
}
