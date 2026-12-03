// Playlists that fill themselves from the songs on the phone (Library → Made for you).
// pick(songs, counts) → the songs in it; counts is Map(song id → plays), for "Never played".

const DAY = 24 * 60 * 60 * 1000;
const ms = (t) => (t > 0 && t < 1e12 ? t * 1000 : t || 0); // some phones give seconds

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
    pick: (songs, counts) => songs.filter((t) => !(counts?.get(t.id) > 0)),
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
