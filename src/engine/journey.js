/**
 * Mood Sync — Planning a mood journey
 * Finds records that lead from one mood to another. Energy and valence are the map: the first
 * record sits in the mood you're in, the last in the one you want, and the ones between are
 * those closest to evenly spaced points on the line joining them, always moving forward.
 */

import { hasMood } from './library.js';

// The middle of each mood's band (see classifyMood), as [energy, valence]
const CENTRES = {
  Euphoric: [80, 80], Energetic: [82, 50], Intense: [80, 25], Dreamy: [48, 74],
  Focused: [48, 50], Melancholic: [32, 28], Calm: [26, 72]
};
export const MOOD_NAMES = ['Melancholic', 'Calm', 'Dreamy', 'Focused', 'Energetic', 'Intense', 'Euphoric'];

// A record further than this from the line would feel like a detour
const MAX_DETOUR = 36;

const distance = (t, [e, v]) => Math.hypot(t.energy - e, t.valence - v);

function closest(tracks, mood, not = null) {
  const others = tracks.filter((t) => t !== not);
  const pool = others.filter((t) => t.mood === mood);
  return (pool.length ? pool : others).reduce((best, t) =>
    (!best || distance(t, CENTRES[mood]) < distance(best, CENTRES[mood]) ? t : best), null);
}

// Returns the stops in playing order; fewer than `count` when the library has nothing fitting between
export function planJourney(tracks, from, to, count) {
  const known = tracks.filter(hasMood);
  if (known.length < 2 || from === to) return [];
  const first = closest(known, from);
  const last = closest(known, to, first);

  const de = last.energy - first.energy;
  const dv = last.valence - first.valence;
  const length = Math.hypot(de, dv);
  if (length < 1) return [first, last];

  // How far along the line each record is, and how far off it
  const between = known
    .filter((t) => t !== first && t !== last)
    .map((t) => {
      const e = t.energy - first.energy;
      const v = t.valence - first.valence;
      return { t, along: (e * de + v * dv) / length, off: Math.abs(e * dv - v * de) / length };
    })
    .filter((c) => c.along > 0 && c.along < length && c.off <= MAX_DETOUR)
    .sort((a, b) => a.along - b.along);

  const need = Math.min(count - 2, between.length);
  if (need <= 0) return [first, last];

  // Best set of `need` records in forward order: cost[k][i] is the least total detour with the
  // k-th stop on record i
  const cost = [];
  const from_ = [];
  for (let k = 0; k < need; k++) {
    const target = (length * (k + 1)) / (need + 1);
    cost.push([]);
    from_.push([]);
    let best = k === 0 ? 0 : Infinity;
    let bestAt = -1;
    between.forEach((c, i) => {
      if (k > 0 && i > 0 && cost[k - 1][i - 1] < best) { best = cost[k - 1][i - 1]; bestAt = i - 1; }
      cost[k][i] = best + (c.along - target) ** 2 + c.off ** 2;
      from_[k][i] = bestAt;
    });
  }
  let at = cost[need - 1].indexOf(Math.min(...cost[need - 1]));
  const stops = [];
  for (let k = need - 1; k >= 0; k--) {
    stops.unshift(between[at].t);
    at = from_[k][at];
  }
  return [first, ...stops, last];
}
