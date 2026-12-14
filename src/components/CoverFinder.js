import { useEffect, useRef } from 'react';
import { useLocalMusic } from '../context/LocalMusicContext';
import { useSettings } from '../context/SettingsContext';
import { readCover } from '../utils/readTags';
import { findCover } from '../utils/onlineCovers';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SEARCH_GAP = 3500;   // Apple allows about 20 searches a minute
const BUSY_PAUSE = 90000;  // asked to slow down
const OFFLINE_PAUSE = 300000;

// Settings → Find missing covers: goes through the songs on the phone in the background, one at a
// time. A song with its own cover in the file is left alone; for the others a cover is looked up
// online (utils/onlineCovers.js). Each song is looked at once; the answer is remembered.
export default function CoverFinder() {
  const { status, tracks, covers, saveCover } = useLocalMusic();
  const { findCovers = true } = useSettings();
  const latest = useRef({});
  useEffect(() => { latest.current = { tracks, covers }; });
  const running = useRef(false);

  useEffect(() => {
    if (!findCovers || status !== 'ready' || !covers || running.current) return undefined;
    let stop = false;
    running.current = true;
    (async () => {
      while (!stop) {
        const { tracks: list, covers: done } = latest.current;
        const next = list.find((t) => t.local && t.category === 'songs' && !t.coverOverride
          && done?.[t.id]?.m !== t.added);
        if (!next) break;
        try {
          let own = null;
          try { own = await readCover(next.url); } catch (e) { /* unreadable: look online */ }
          if (own) { saveCover(next.id, 'file', next.added); await wait(30); continue; }
          const artist = /^unknown/i.test(next.artist) ? '' : next.artist;
          const url = await findCover(next.title, artist);
          saveCover(next.id, url || '', next.added);
          await wait(SEARCH_GAP);
        } catch (e) {
          await wait(e.busy ? BUSY_PAUSE : OFFLINE_PAUSE);
        }
      }
      running.current = false;
    })();
    return () => { stop = true; running.current = false; };
  }, [findCovers, status, covers === null]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
