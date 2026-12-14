/**
 * Mood Sync — The journey under way
 * Starting one puts its first record on the platter and the rest in Up next. It ends when the
 * music moves on to a record that isn't one of its stops. Survives a reload.
 */

import { createStore, useStore } from './store.js';
import { library } from '../engine/library.js';
import { player } from '../engine/player.js';
import { actions } from './engineStores.js';
import { record } from './outbox.js';
import { isSpotifyTrack, packTrack } from './plays.js';
import { queue } from './queueStore.js';
import { toast } from './uiStores.js';

const JOURNEY_KEY = 'moodsync_journey_v1';

// active: { source, from, to, ids } or null
export const journeyStore = createStore({ active: null });
export const useJourney = () => useStore(journeyStore).active;

function remember(active) {
  journeyStore.set({ active });
  try {
    if (active) localStorage.setItem(JOURNEY_KEY, JSON.stringify(active));
    else localStorage.removeItem(JOURNEY_KEY);
  } catch { /* it lasts until the page closes */ }
}

// Back on the same record as last time: the journey is still on
function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(JOURNEY_KEY) || 'null'); } catch { /* none */ }
  const fits = saved && saved.source === library.source && Array.isArray(saved.ids) && saved.ids.includes(player.currentTrack.id);
  journeyStore.set({ active: fits ? saved : null });
}

function onTrack(e) {
  const { active } = journeyStore.get();
  // Switching library isn't leaving the journey; it picks up when that library is back
  if (!active || active.source !== library.source) return;
  const stop = active.ids.indexOf(e.detail.track.id);
  if (stop === -1) {
    remember(null);
    toast(`Journey over. You were headed for ${active.to}.`);
  } else if (stop === active.ids.length - 1) {
    toast(`Last stop: ${active.to}.`);
  }
}

export function startJourney(from, to, stops) {
  // Repeating one record would never leave the first stop
  if (player.repeatMode === 'one') actions.toggleRepeat();
  if (player.repeatMode === 'off') actions.toggleRepeat();
  remember({ source: library.source, from, to, ids: stops.map((t) => t.id) });
  record('POST', '/journeys', { from, to, startedAt: Date.now(), tracks: stops.map((t) => (isSpotifyTrack(t) ? packTrack(t) : { id: t.id })) });
  queue.replace(stops.slice(1));
  actions.loadTrack(stops[0].id, true);
}

export function endJourney() {
  const { active } = journeyStore.get();
  if (!active) return;
  queue.removeTracks(active.ids);
  remember(null);
  toast('Journey ended. This record plays on.');
}

export function forgetSpotifyJourney() {
  try {
    if (JSON.parse(localStorage.getItem(JOURNEY_KEY) || 'null')?.source === 'spotify') localStorage.removeItem(JOURNEY_KEY);
  } catch { /* nothing saved */ }
}

// Runs after the player, queue and saved place are back
export function initJourney() {
  restore();
  document.addEventListener('moodsync:library', restore);
  document.addEventListener('moodsync:trackchange', onTrack);
}
