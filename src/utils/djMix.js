import { playCounts } from './stats';
import { pickSimilar } from './smartShuffle';

// "Your DJ": a long mix that keeps flowing. It starts from a favourite, then alternates songs like
// the one before (same artist, language, mood…) with your most played and liked songs, and leaves
// out anything played in the last stretch of the mix. → [track], about `length` songs.
export async function buildDjMix(songs, liked = [], length = 120) {
  if (!songs.length) return [];
  const counts = await playCounts().catch(() => new Map());
  const byId = new Map(songs.map((t) => [t.id, t]));
  const favourites = [
    ...[...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id]) => byId.get(id)),
    ...liked.map((t) => byId.get(t.id) || t),
  ].filter(Boolean);
  const favs = favourites.length ? [...new Map(favourites.map((t) => [t.id, t])).values()] : songs;
  const pickFav = () => favs[Math.floor(Math.random() * favs.length)];

  const mix = [pickFav()];
  const recent = [mix[0].id];
  while (mix.length < Math.min(length, songs.length * 3)) {
    const prev = mix[mix.length - 1];
    const avoid = new Set(recent.slice(-Math.min(40, songs.length - 1)));
    let next = mix.length % 3 === 0 ? pickFav() : pickSimilar(prev, songs, { avoid, context: new Set(favs.map((t) => t.id)) });
    if (!next || avoid.has(next.id)) next = pickSimilar(prev, songs, { avoid }) || pickFav();
    mix.push(next);
    recent.push(next.id);
  }
  // Each song once in the queue, even if the picks repeat in a small library.
  return [...new Map(mix.map((t) => [t.id, t])).values()];
}
