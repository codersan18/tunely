// Playlists that fill themselves from the songs on the phone (Library → Made for you).
// pick(songs, ctx) → the songs in it. ctx.info is Map(song id → { plays, last: 'YYYY-MM' }) for the
// lists marked needsCounts; ctx.recent is the recently played songs, newest first; ctx.month is
// Map(id → plays this month) (needsMonth); ctx.popular is Map(id → listeners this week) (needsPopular).

const DAY = 24 * 60 * 60 * 1000;
const ms = (t) => (t > 0 && t < 1e12 ? t * 1000 : t || 0); // some phones give seconds
const plays = (ctx, t) => ctx?.info?.get(t.id)?.plays || 0;
// 'YYYY-MM' of the month before last: played after that = played in about the last month.
const monthsAgo = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export const SMART_LISTS = [
  {
    key: 'week', title: 'Added this week', icon: 'sparkles', color: '#1F4D5C',
    description: 'Songs saved on your phone in the last 7 days',
    pick: (songs) => songs.filter((t) => ms(t.added) > Date.now() - 7 * DAY).sort((a, b) => ms(b.added) - ms(a.added)),
  },
  {
    key: 'month', title: 'Added this month', icon: 'calendar', color: '#2A3F6B',
    description: 'Songs saved on your phone in the last 30 days',
    pick: (songs) => songs.filter((t) => ms(t.added) > Date.now() - 30 * DAY).sort((a, b) => ms(b.added) - ms(a.added)),
  },
  {
    key: 'never', title: 'Never played', icon: 'help-circle', color: '#5C2A4D', needsCounts: true,
    description: "Songs on your phone you haven't listened to yet",
    pick: (songs, ctx) => songs.filter((t) => !plays(ctx, t)),
  },
  {
    key: 'most', title: 'Most played', icon: 'trophy', color: '#6B5410', needsCounts: true,
    description: 'Your 50 most played songs',
    pick: (songs, ctx) => songs.filter((t) => plays(ctx, t) >= 2).sort((a, b) => plays(ctx, b) - plays(ctx, a)).slice(0, 50),
  },
  {
    key: 'repeat', title: 'On repeat', icon: 'repeat', color: '#4B2B6B', needsMonth: true,
    description: 'What you keep coming back to this month',
    pick: (songs, ctx) => {
      const n = (t) => ctx?.month?.get(t.id) || 0;
      return songs.filter((t) => n(t) >= 2).sort((a, b) => n(b) - n(a)).slice(0, 30);
    },
  },
  {
    key: 'popular', title: 'Popular on VibeRoom', icon: 'flame', color: '#7A2E3B', needsPopular: true,
    description: 'Your songs that the most people played this week',
    pick: (songs, ctx) => {
      const n = (t) => ctx?.popular?.get(t.id) || 0;
      return songs.filter((t) => n(t) > 0).sort((a, b) => n(b) - n(a)).slice(0, 50);
    },
  },
  {
    key: 'recent', title: 'Recently played', icon: 'time', color: '#1F3F6B',
    description: 'The songs you played last',
    pick: (songs, ctx) => {
      const byId = new Map(songs.map((t) => [t.id, t]));
      return (ctx?.recent || []).map((r) => byId.get(r.id)).filter(Boolean);
    },
  },
  {
    key: 'forgotten', title: 'Forgotten favourites', icon: 'heart-dislike', color: '#5C1F2E', needsCounts: true,
    description: "Songs you played a lot but not in the last month",
    pick: (songs, ctx) => {
      const before = monthsAgo(1);
      return songs.filter((t) => { const i = ctx?.info?.get(t.id); return i && i.plays >= 3 && i.last < before; })
        .sort((a, b) => plays(ctx, b) - plays(ctx, a)).slice(0, 50);
    },
  },
  {
    key: 'fix', title: 'Missing details', icon: 'construct', color: '#5C4A1F',
    description: 'No artist in the file: ••• → Edit song details → Look it up online',
    pick: (songs) => songs.filter((t) => !t.artist || /^unknown/i.test(t.artist)),
  },
  {
    key: 'short', title: 'Short songs', icon: 'timer', color: '#2A5C3B',
    description: 'Under 3 minutes',
    pick: (songs) => songs.filter((t) => t.duration > 0 && t.duration < 180).sort((a, b) => a.duration - b.duration),
  },
  {
    key: 'long', title: 'Long songs', icon: 'hourglass', color: '#6B3410',
    description: 'Over 6 minutes',
    pick: (songs) => songs.filter((t) => t.duration >= 360).sort((a, b) => b.duration - a.duration),
  },
];
