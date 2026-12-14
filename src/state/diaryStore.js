/**
 * Mood Sync — The mood diary
 * Every play by the day it happened on, kept for a year, with a note for any day. Days and weeks
 * are read from it by the diary section and the recap card. Lives in this browser only.
 *
 * Saved as { tracks: { id: spotify record }, days: { 'YYYY-MM-DD': { plays: [[id, time]], note } } }
 * so a song played fifty times is stored once.
 */

import { createStore, useStore } from './store.js';
import { hasMood } from '../engine/library.js';
import { TRACKS } from '../engine/data.js';
import { record } from './outbox.js';
import { demoTrack, isSpotifyTrack, makePlay, packTrack } from './plays.js';

const DIARY_KEY = 'moodsync_diary_v1';
const KEEP_DAYS = 366;
const MAX_NOTE = 500;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

// days: { key: { plays: [{ track, time, timestamp }] oldest first, note } }
export const diaryStore = createStore({ days: {} });
export const useDiary = () => useStore(diaryStore);

// ---------------------------------------------------------------------------
// Dates, always the listener's own
// ---------------------------------------------------------------------------
const two = (n) => String(n).padStart(2, '0');
export const dayKey = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const dayDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
export const weekStart = (date) => addDays(date, -((date.getDay() + 6) % 7)); // Monday

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------
function save() {
  const tracks = {};
  const days = {};
  Object.entries(diaryStore.get().days).forEach(([key, { plays, note }]) => {
    plays.forEach(({ track }) => { if (isSpotifyTrack(track)) tracks[track.id] = packTrack(track); });
    days[key] = { plays: plays.map((p) => [p.track.id, p.timestamp]), ...(note ? { note } : {}) };
  });
  try {
    localStorage.setItem(DIARY_KEY, JSON.stringify({ tracks, days }));
  } catch (e) {
    console.warn('The diary could not be saved', e);
  }
}

function load() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(DIARY_KEY) || 'null');
  } catch (e) {
    console.warn('The saved diary could not be read', e);
  }
  if (!data || typeof data.days !== 'object' || !data.days) return false;
  const oldest = dayKey(addDays(new Date(), -KEEP_DAYS));
  const days = {};
  Object.entries(data.days).forEach(([key, day]) => {
    if (!DAY_KEY.test(key) || key < oldest) return;
    const plays = (Array.isArray(day?.plays) ? day.plays : [])
      .map((play) => {
        const [id, timestamp] = Array.isArray(play) ? play : [];
        const track = data.tracks?.[id] || demoTrack(id);
        return track && Number.isFinite(timestamp) ? makePlay(track, timestamp) : null;
      })
      .filter(Boolean);
    const note = typeof day?.note === 'string' ? day.note.slice(0, MAX_NOTE) : '';
    if (plays.length || note) days[key] = { plays, note };
  });
  diaryStore.set({ days });
  return true;
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------
function withPlay(days, play) {
  const key = dayKey(new Date(play.timestamp));
  const day = days[key] || { plays: [], note: '' };
  return { ...days, [key]: { ...day, plays: [...day.plays, play] } };
}

export function addToDiary(play) {
  diaryStore.set((s) => ({ days: withPlay(s.days, play) }));
  save();
}

// Keep only some plays; days left with neither plays nor a note go
function keepPlays(test) {
  diaryStore.set((s) => ({
    days: Object.fromEntries(Object.entries(s.days)
      .map(([key, day]) => [key, { ...day, plays: day.plays.filter(test) }])
      .filter(([, day]) => day.plays.length || day.note))
  }));
  save();
}

// Deleting a session, or disconnecting Spotify, takes those plays out of the diary too
export const removeFromDiary = (from, to) => keepPlays((p) => p.timestamp < from || p.timestamp > to);
export const forgetSpotifyDiary = () => keepPlays((p) => !isSpotifyTrack(p.track));

export function setNote(key, text) {
  diaryStore.set((s) => {
    const day = { plays: s.days[key]?.plays || [], note: text.slice(0, MAX_NOTE) };
    const days = { ...s.days, [key]: day };
    if (!day.plays.length && !day.note) delete days[key];
    return { days };
  });
  save();
  record('PUT', `/notes/${key}`, { note: text.slice(0, MAX_NOTE) });
}

// For accounts: the database's days in place of this browser's, or none
export function fillDiary(days) {
  diaryStore.set({ days });
  save();
}
export const clearDiary = () => fillDiary({});

// The first time, the diary starts from the sessions already saved
export function initDiary(sessions) {
  if (load()) return;
  const plays = sessions.flat().sort((a, b) => a.timestamp - b.timestamp);
  diaryStore.set({ days: plays.reduce(withPlay, {}) });
  if (plays.length) save();
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
export function readPlays(plays) {
  const known = plays.filter((p) => hasMood(p.track));
  if (known.length === 0) return { count: plays.length, mood: null, energy: null, valence: null };
  const mean = (f) => Math.round(known.reduce((a, p) => a + p.track[f], 0) / known.length);
  const counts = {};
  known.forEach((p) => { counts[p.track.mood] = (counts[p.track.mood] || 0) + 1; });
  const [mood] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return { count: plays.length, mood, energy: mean('energy'), valence: mean('valence') };
}

export function readWeek(days, monday) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const key = dayKey(date);
    return { key, date, ...readPlays(days[key]?.plays || []) };
  });
  const plays = week.flatMap((d) => days[d.key]?.plays || []);
  const times = new Map();
  plays.forEach((p) => times.set(p.track.id, { track: p.track, n: (times.get(p.track.id)?.n || 0) + 1 }));
  const top = [...times.values()].sort((a, b) => b.n - a.n)[0] || null;
  return { monday, sunday: week[6].date, days: week, plays, ...readPlays(plays), top, daysListened: week.filter((d) => d.count).length };
}

// ---------------------------------------------------------------------------
// Sample days: shown only when asked for, always labelled, never saved
// ---------------------------------------------------------------------------
export function sampleDays(today = new Date()) {
  // Quiet Mondays, focused midweeks, bright weekends
  const shape = [[3, 12, 6], [6, 11, 9], [11, 6, 5], [1, 9, 4, 6], [5, 2, 10, 8], [10, 2, 5, 2], [7, 4, 1]];
  const notes = { 0: 'Slow start, rain outside.', 5: 'Friends over, windows open.' };
  const days = {};
  for (let back = 0; back < 35; back++) {
    const date = addDays(today, -back);
    const weekday = (date.getDay() + 6) % 7;
    if ((back * 7 + weekday) % 11 === 5) continue; // a few days off
    const ids = shape[weekday].slice(0, 2 + ((back + weekday) % 3));
    if (weekday === 5) ids.push(10);
    const plays = ids.map((id, i) => makePlay(TRACKS.find((t) => t.id === id), new Date(date.getFullYear(), date.getMonth(), date.getDate(), 18, 10 + i * 5).getTime()));
    days[dayKey(date)] = { plays, note: back < 14 ? notes[weekday] || '' : '' };
  }
  return days;
}
