// Finds songs saved on the phone more than once (e.g. the same song in Download and in WhatsApp):
// the same title, give or take "(1)", "copy", brackets and punctuation, and nearly the same length.

const MAX_GAP = 3; // seconds: copies of one song are this close in length

export function normTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/, '') // a file extension left in the title
    .replace(/[([{][^)\]}]*[)\]}]/g, ' ') // (Official Video), [320kbps], (1)
    .replace(/\b(copy|official|audio|video|lyrics?|hd|hq|\d{2,3}\s?kbps)\b/g, ' ')
    .replace(/[\s\-_.,'"!?&:;|/\\]+/g, '')
    .replace(/\d+$/, ''); // "song 2" / "song_1" from saving it twice
}

/** [[track, track, ...], ...]: each group is one song saved more than once, longest group first. */
export function findDuplicates(tracks) {
  const byTitle = new Map();
  for (const t of tracks) {
    const key = normTitle(t.title);
    if (key.length < 2) continue;
    if (!byTitle.has(key)) byTitle.set(key, []);
    byTitle.get(key).push(t);
  }
  const groups = [];
  for (const list of byTitle.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => (a.duration || 0) - (b.duration || 0));
    let group = [sorted[0]];
    for (let i = 1; i < sorted.length; i += 1) {
      if ((sorted[i].duration || 0) - (sorted[i - 1].duration || 0) <= MAX_GAP) {
        group.push(sorted[i]);
      } else {
        if (group.length > 1) groups.push(group);
        group = [sorted[i]];
      }
    }
    if (group.length > 1) groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length || a[0].title.localeCompare(b[0].title));
}
