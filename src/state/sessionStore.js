/**
 * Mood Sync — The listening session
 * Every record that actually plays this session (newest first, at most 20). A record counts
 * once the needle drops on it, not when it is merely loaded. The session survives a reload; it
 * ends after four quiet hours, or when the listener starts a new one, and is then kept with the
 * past sessions in this browser. The personality read and the record's rings are derived from
 * this list by the components.
 */

import { createStore, useStore } from './store.js';
import { player } from '../engine/player.js';
import { hasMood } from '../engine/library.js';
import { addToDiary, diaryStore, forgetSpotifyDiary, initDiary, removeFromDiary } from './diaryStore.js';
import { record } from './outbox.js';
import { demoTrack, isSpotifyTrack, makePlay, packTrack } from './plays.js';

const MAX_ENTRIES = 20;
const MAX_PAST = 30;
const SESSION_GAP_MS = 4 * 60 * 60 * 1000;
const SESSIONS_KEY = 'moodsync_sessions_v1';

// startedAt: when the current session's first record played; it names the session in the database.
// past: [{ id, history }], newest first; id is when it started, history is like the current one
export const sessionStore = createStore({ history: [], startedAt: null, past: [] });
let currentRecorded = false;

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------
function packEntry({ track, timestamp }) {
  return isSpotifyTrack(track) ? { track: packTrack(track), timestamp } : { id: track.id, timestamp };
}

function unpackEntry(entry) {
  const track = entry?.track || demoTrack(entry?.id);
  return track && Number.isFinite(entry.timestamp) ? makePlay(track, entry.timestamp) : null;
}

const unpackHistory = (list) => (Array.isArray(list) ? list.map(unpackEntry).filter(Boolean) : []);

function save() {
  const { history, startedAt, past } = sessionStore.get();
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify({
      history: history.map(packEntry),
      startedAt,
      past: past.map((s) => ({ id: s.id, history: s.history.map(packEntry) }))
    }));
  } catch (e) {
    console.warn('Sessions could not be saved', e);
  }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(SESSIONS_KEY) || 'null');
    if (!data) return;
    const history = unpackHistory(data.history);
    sessionStore.set({
      history,
      startedAt: history.length ? (Number.isFinite(data.startedAt) ? data.startedAt : history[history.length - 1].timestamp) : null,
      past: (Array.isArray(data.past) ? data.past : [])
        .map((s) => ({ id: s.id, history: unpackHistory(s.history) }))
        .filter((s) => s.history.length > 0)
    });
  } catch (e) {
    console.warn('Saved sessions could not be read', e);
  }
}

// ---------------------------------------------------------------------------
// Sessions begin and end
// ---------------------------------------------------------------------------
function archiveCurrent() {
  const { history, startedAt: id, past } = sessionStore.get();
  if (history.length === 0) return;
  sessionStore.set({ history: [], startedAt: null, past: [{ id, history }, ...past].slice(0, MAX_PAST) });
  record('PUT', `/sessions/${id}/end`, { endedAt: history[0].timestamp });
}

function archiveIfStale() {
  const [latest] = sessionStore.get().history;
  if (latest && Date.now() - latest.timestamp > SESSION_GAP_MS) archiveCurrent();
}

function recordTrack(track) {
  if (!track) return;
  archiveIfStale();
  const { history, startedAt: running } = sessionStore.get();
  // Entries are keyed by their time, so no two may share one
  const timestamp = Math.max(Date.now(), (history[0]?.timestamp || 0) + 1);
  const play = makePlay(track, timestamp);
  const startedAt = running ?? timestamp;
  sessionStore.set({ history: [play, ...history].slice(0, MAX_ENTRIES), startedAt });
  save();
  addToDiary(play);
  record('POST', '/plays', { track: isSpotifyTrack(track) ? packTrack(track) : { id: track.id }, playedAt: timestamp, startedAt });
}

function recordPlayed(track) {
  if (currentRecorded) return;
  currentRecorded = true;
  recordTrack(track);
}

// The record already playing becomes the first of the new session
export function startNewSession() {
  archiveCurrent();
  save();
  currentRecorded = false;
  if (player.isPlaying) recordPlayed(player.currentTrack);
}

// The plays leave the diary as well: deleted means gone
export function deletePastSession(id) {
  const session = sessionStore.get().past.find((p) => p.id === id);
  // By time rather than by list: a long session has more plays than the list keeps
  if (session) removeFromDiary(id, session.history[0].timestamp);
  record('DELETE', `/sessions/${id}`);
  sessionStore.set((s) => ({ ...s, past: s.past.filter((p) => p.id !== id) }));
  save();
}

// Disconnecting Spotify leaves none of that account's records behind
export function forgetSpotifyPlays() {
  record('DELETE', '/spotify');
  forgetSpotifyDiary();
  const keep = (list) => list.filter((e) => !isSpotifyTrack(e.track));
  sessionStore.set((s) => ({
    history: keep(s.history),
    startedAt: keep(s.history).length ? s.startedAt : null,
    past: s.past.map((p) => ({ ...p, history: keep(p.history) })).filter((p) => p.history.length > 0)
  }));
  save();
}

// ---------------------------------------------------------------------------
// For accounts: everything out, everything in, or nothing left
// ---------------------------------------------------------------------------
const toSend = ({ track, timestamp }) => ({ track: isSpotifyTrack(track) ? packTrack(track) : { id: track.id }, playedAt: timestamp });

// Sessions with every play the diary holds for them. Diary plays from sessions no longer listed
// are grouped the way sessions are: a gap of four quiet hours starts another
export function exportSessions() {
  const { history, startedAt, past } = sessionStore.get();
  const known = past.map((p) => ({ startedAt: p.id, endedAt: p.history[0].timestamp, plays: [] }));
  if (history.length) known.push({ startedAt, endedAt: null, plays: [] });
  const loose = [];
  Object.values(diaryStore.get().days).flatMap((d) => d.plays).sort((a, b) => a.timestamp - b.timestamp).forEach((play) => {
    const home = known.find((s) => play.timestamp >= s.startedAt && (s.endedAt === null || play.timestamp <= s.endedAt));
    if (home) { home.plays.push(toSend(play)); return; }
    const last = loose[loose.length - 1];
    if (last && play.timestamp - last.endedAt <= SESSION_GAP_MS) {
      last.plays.push(toSend(play));
      last.endedAt = play.timestamp;
    } else {
      loose.push({ startedAt: play.timestamp, endedAt: play.timestamp, plays: [toSend(play)] });
    }
  });
  return [...known, ...loose].filter((s) => s.plays.length);
}

// sessions: [{ startedAt, ended, plays oldest first }], newest first. The newest open one carries on here
export function fillSessions(sessions) {
  const current = sessions[0] && !sessions[0].ended ? sessions[0] : null;
  const recent = (s) => [...s.plays].reverse().slice(0, MAX_ENTRIES);
  sessionStore.set({
    history: current ? recent(current) : [],
    startedAt: current ? current.startedAt : null,
    past: sessions.filter((s) => s !== current).slice(0, MAX_PAST).map((s) => ({ id: s.startedAt, history: recent(s) }))
  });
  archiveIfStale();
  save();
}

export function clearSessions() {
  sessionStore.set({ history: [], startedAt: null, past: [] });
  save();
}

export function initSession() {
  load();
  initDiary([sessionStore.get().history, ...sessionStore.get().past.map((s) => s.history)]);
  archiveIfStale();
  save();
  document.addEventListener('moodsync:trackchange', (e) => {
    currentRecorded = false;
    if (player.isPlaying) recordPlayed(e.detail.track);
  });
  document.addEventListener('moodsync:playstate', (e) => {
    if (e.detail.isPlaying) recordPlayed(player.currentTrack);
  });
}

export const useSession = () => useStore(sessionStore);

// Oldest first: the record draws the first play outermost, the chart reads left to right
export const chronological = (history) => [...history].reverse();

export function describeSession(history) {
  const entries = chronological(history);
  const n = entries.length;
  if (n === 0) return 'No records played yet. Drop the needle to start the session rings.';
  if (n === 1) return 'Session: 1 record. Each record you play adds a ring.';
  const trend = sessionTrend(history);
  return trend ? `Session: ${n} records, ${trend}.` : `Session: ${n} records.`;
}

// Where the energy went from the first record to the last; needs two records with mood data
export function sessionTrend(history) {
  const known = chronological(history).filter((e) => hasMood(e.track));
  if (known.length < 2) return '';
  const drift = known[known.length - 1].track.energy - known[0].track.energy;
  return drift > 10 ? 'building energy' : drift < -10 ? 'drifting calmer' : 'holding steady';
}

// The archetype needs three plays; averages only count records that have mood data
export function personality(history, libraryTracks) {
  const MIN_PLAYS = 3;
  const empty = { energy: '—', valence: '—', mood: '—', diversity: '—' };
  if (history.length < MIN_PLAYS) {
    const remaining = MIN_PLAYS - history.length;
    return {
      pending: true,
      title: 'Still listening',
      summary: `Play ${remaining} more record${remaining === 1 ? '' : 's'} to reveal your listening archetype.`,
      stats: empty
    };
  }
  const known = history.filter((h) => hasMood(h.track));
  if (known.length === 0) {
    return {
      pending: false,
      title: 'No mood data yet',
      summary: 'None of the records played so far have mood data. Play one that does to reveal your archetype.',
      stats: empty
    };
  }
  const avgEnergy = Math.round(known.reduce((a, h) => a + h.track.energy, 0) / known.length);
  const avgValence = Math.round(known.reduce((a, h) => a + h.track.valence, 0) / known.length);
  const counts = {};
  known.forEach((h) => { counts[h.track.mood] = (counts[h.track.mood] || 0) + 1; });
  let topMood = 'Dreamy';
  let max = 0;
  for (const [mood, count] of Object.entries(counts)) {
    if (count > max) { max = count; topMood = mood; }
  }
  const moodsInLibrary = new Set(libraryTracks.filter(hasMood).map((t) => t.mood)).size;

  let title = 'The Velvet Dreamer';
  let summary = 'Moderate energy with a warm lean. Reflective, unhurried listening.';
  if (avgEnergy > 75 && avgValence > 70) {
    title = 'The Sunlit Optimist';
    summary = 'High energy and bright valence. This session keeps lifting.';
  } else if (avgValence < 45 && avgEnergy < 50) {
    title = 'The Midnight Wanderer';
    summary = 'Low energy and darker valence. A quiet, inward session.';
  } else if (avgEnergy > 70 && avgValence <= 60) {
    title = 'The Kinetic Architect';
    summary = 'High energy without much brightness. Driven and focused.';
  } else if (avgEnergy < 45 && avgValence >= 60) {
    title = 'The Botanical Meditator';
    summary = 'Low energy, bright valence. Calm and content.';
  }
  return {
    pending: false,
    title,
    summary,
    stats: { energy: avgEnergy, valence: avgValence, mood: topMood, diversity: `${Object.keys(counts).length} of ${moodsInLibrary}` }
  };
}
