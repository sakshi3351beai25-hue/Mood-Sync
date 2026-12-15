/**
 * Mood Sync — Changes on their way to the database
 * While someone is logged in, every change is written here first and sent in order. If the server
 * can't be reached the changes wait, even across a reload, and go out when it's back. Every
 * request is safe to send twice, so a lost reply never saves anything double.
 */

import { createStore, useStore } from './store.js';
import { request } from './api.js';

const OUTBOX_KEY = 'moodsync_outbox_v1';
const RETRY_MS = 20000;
const MAX_TRIES = 5;

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// items: [{ method, path, body, tries }]
export const outboxStore = createStore({ items: load() });
export const useOutbox = () => useStore(outboxStore).items;

let recording = false;     // only while an account is open
let sending = null;        // the send under way, if any
let retry = 0;
let onLoggedOut = () => {};
let changes = 0;

// How many changes have been made on this page, so a download can tell if it's out of date
export const changeCount = () => changes;

function set(items) {
  outboxStore.set({ items });
  try {
    if (items.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
    else localStorage.removeItem(OUTBOX_KEY);
  } catch (e) {
    console.warn('Unsent changes could not be kept', e);
  }
}

export function openOutbox(whenLoggedOut) {
  recording = true;
  onLoggedOut = whenLoggedOut;
}

export function closeOutbox() {
  recording = false;
  clearTimeout(retry);
  set([]);
}

export function record(method, path, body) {
  if (!recording) return;
  changes += 1;
  const items = [...outboxStore.get().items];
  // Typing a note makes many versions of it: only the newest one waiting needs to go.
  // The first in line may already be on its way, so it is left alone
  const same = method === 'PUT' ? items.findIndex((o, i) => i > 0 && o.method === method && o.path === path) : -1;
  if (same > 0) items.splice(same, 1);
  set([...items, { method, path, body, tries: 0 }]);
  send();
}

// Resolves to whether everything got through
export function send() {
  clearTimeout(retry);
  if (!sending) sending = sendAll().finally(() => { sending = null; });
  return sending;
}

async function sendAll() {
  while (recording && outboxStore.get().items.length) {
    const [first] = outboxStore.get().items;
    try {
      await request(first.method, first.path, first.body);
    } catch (err) {
      if (err.status === 401) { onLoggedOut(); return false; }
      const tries = first.tries + (err.offline ? 0 : 1);
      if (err.offline || (err.status >= 500 && tries < MAX_TRIES)) {
        const [, ...rest] = outboxStore.get().items;
        set([{ ...first, tries }, ...rest]);
        retry = setTimeout(send, RETRY_MS);
        return false;
      }
      // The server will never take this one; don't let it hold up the rest
      console.warn('The server refused a change:', first.method, first.path, err.message);
    }
    if (!recording) return false;
    set(outboxStore.get().items.slice(1));
  }
  return recording;
}

window.addEventListener('online', () => { if (recording) send(); });
