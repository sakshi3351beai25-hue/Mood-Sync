/**
 * Mood Sync — Accounts
 * Logged in, the MySQL database holds the listener's sessions, diary, demo likes and journeys,
 * and this browser keeps a working copy. Logged out, everything stays in the browser as before.
 * Without the server the app plays on; changes made meanwhile wait in the outbox.
 */

import { createStore, useStore } from './store.js';
import { library } from '../engine/library.js';
import { TRACKS } from '../engine/data.js';
import { storageManager } from '../engine/storage.js';
import { request } from './api.js';
import { changeCount, closeOutbox, openOutbox, outboxStore, send } from './outbox.js';
import { clearDiary, dayKey, diaryStore, fillDiary } from './diaryStore.js';
import { clearSessions, exportSessions, fillSessions } from './sessionStore.js';
import { demoTrack, makePlay } from './plays.js';
import { refreshPlayer } from './engineStores.js';

const ACCOUNT_KEY = 'moodsync_account_v1';

// Online copies without a server have no accounts; on this computer the button always shows,
// and says what to do when the server is off
const CAN_HAVE_SERVER = import.meta.env.MODE !== 'claude';

// user: { id, name, email } or null · expired: the login ran out but the work here is still theirs
export const accountStore = createStore({ user: null, expired: false, available: import.meta.env.DEV, journeys: [] });
export const useAccount = () => useStore(accountStore);

function remember(user) {
  try {
    if (user) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(user));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch { /* the cookie still knows */ }
}

function remembered() {
  try {
    const user = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    return user && Number.isInteger(user.id) ? user : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The browser's copy
// ---------------------------------------------------------------------------
function setLikes(ids) {
  const liked = new Set(ids);
  TRACKS.forEach((t) => { t.liked = liked.has(String(t.id)); });
  storageManager.persistLikes();
  // The shelf and the heart both redraw from this; nothing is sent, as no single record changed
  document.dispatchEvent(new CustomEvent('moodsync:likechange', { detail: {} }));
  refreshPlayer();
}

function clearBrowser() {
  clearSessions();
  clearDiary();
  setLikes([]);
  accountStore.set({ journeys: [] });
}

// A row from the tracks table, in the shape the app uses
const fromRow = (row) => ({ ...row, year: '', moodKnown: row.mood !== null, mood: row.mood || 'Unknown' });

function fillBrowser(data) {
  const spotify = new Map(data.tracks.map((row) => [row.id, fromRow(row)]));
  const bySession = new Map(data.sessions.map((s) => [s.startedAt, []]));
  const days = {};
  const day = (key) => { days[key] ??= { plays: [], note: '' }; return days[key]; };
  data.plays.forEach(([id, playedAt, startedAt]) => {
    const track = spotify.get(id) || demoTrack(Number(id));
    if (!track) return;
    const play = makePlay(track, playedAt);
    bySession.get(startedAt)?.push(play);
    day(dayKey(new Date(playedAt))).plays.push(play);
  });
  Object.entries(data.notes).forEach(([key, note]) => { day(key).note = note; });
  fillDiary(days);
  fillSessions(data.sessions.map((s) => ({ ...s, plays: bySession.get(s.startedAt) })).filter((s) => s.plays.length));
  setLikes(data.likes);
  accountStore.set({ journeys: data.journeys });
}

// Send what's waiting, then take the database's version. Anything that happens meanwhile is newer
// than the download, so that download is dropped and fetched again
async function refresh() {
  for (let i = 0; i < 5; i++) {
    if (!(await send())) return;
    const before = changeCount();
    let data;
    try {
      data = await request('GET', '/data');
    } catch (err) {
      if (err.status === 401) loginExpired();
      return;
    }
    if (!accountStore.get().user) return;
    if (changeCount() === before && outboxStore.get().items.length === 0) { fillBrowser(data); return; }
  }
}

// ---------------------------------------------------------------------------
// In and out
// ---------------------------------------------------------------------------
function loginExpired() {
  accountStore.set({ expired: true });
}

function open(user) {
  remember(user);
  accountStore.set({ user, expired: false, available: true });
  openOutbox(loginExpired);
}

// What was played before logging in joins the account
async function bringAlong() {
  const likes = TRACKS.filter((t) => t.liked).map((t) => t.id);
  const notes = Object.fromEntries(Object.entries(diaryStore.get().days).filter(([, d]) => d.note.trim()).map(([key, d]) => [key, d.note]));
  const sessions = exportSessions();
  if (likes.length || sessions.length || Object.keys(notes).length) await request('POST', '/import', { sessions, likes, notes });
}

async function enter(path, details) {
  const { user } = await request('POST', path, details);
  const before = remembered();
  // The same person again: their unsent changes go first. Someone else: the last person's copy goes
  if (before && before.id !== user.id) { closeOutbox(); clearBrowser(); }
  if (!before || before.id !== user.id) {
    try {
      await bringAlong();
    } catch (err) {
      // Logged in but the history didn't make it: step back out rather than lose it
      await request('POST', '/logout').catch(() => {});
      throw err;
    }
  }
  open(user);
  await refresh();
  return user;
}

export const signUp = (details) => enter('/signup', details);
export const logIn = (details) => enter('/login', details);

// Everything must be in the database before this browser's copy goes
export async function logOut() {
  if (!accountStore.get().expired) {
    if (!(await send()) && !accountStore.get().expired) {
      throw new Error('Some changes haven’t been saved to the database yet. Start the server, then log out.');
    }
    await request('POST', '/logout');
  }
  leave();
}

export async function deleteAccount(password) {
  await request('DELETE', '/me', { password });
  leave();
}

function leave() {
  closeOutbox();
  remember(null);
  accountStore.set({ user: null, expired: false });
  clearBrowser();
}

export async function initAccount() {
  if (!CAN_HAVE_SERVER) return;
  const user = remembered();
  // Start recording at once, so nothing played while we check is missed
  if (user) open(user);
  try {
    const me = await request('GET', '/me');
    accountStore.set({ available: true });
    if (user && me.user?.id === user.id) { open(me.user); await refresh(); }
    else if (user) loginExpired();
    else if (me.user) await request('POST', '/logout'); // a cookie left by a browser whose data was cleared
  } catch { /* no server: the app plays on, and the outbox keeps trying */ }
}
