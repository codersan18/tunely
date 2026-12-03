import React, { createContext, useContext } from 'react';

// The online song library used to load here. The app now plays only the songs saved on the phone,
// so nothing is fetched: the library is always empty (screens that still ask for it get nothing).

const CatalogContext = createContext(null);
const EMPTY = {
  songs: [], artists: [], albums: [], genres: [], popular: [],
  status: 'ok', ready: true, refreshing: false, refresh: () => {},
};

export function CatalogProvider({ children }) {
  return <CatalogContext.Provider value={EMPTY}>{children}</CatalogContext.Provider>;
}

// "Sushin Shyam, Vaasi" / "A & B" / "A feat. B" -> ['Sushin Shyam', 'Vaasi']
export function splitArtists(artist) {
  return (artist || '').split(/\s*,\s*|\s+&\s+|\s+(?:feat\.?|ft\.?)\s+/i).map((a) => a.trim()).filter(Boolean);
}

// Does this song feature the named artist?
export const hasArtist = (track, name) => splitArtists(track.artist).some((a) => a.toLowerCase() === name.toLowerCase());

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside <CatalogProvider>');
  return ctx;
}
