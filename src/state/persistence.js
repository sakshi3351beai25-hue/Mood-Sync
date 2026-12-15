/**
 * Mood Sync — What the deck remembers between visits
 * Volume, shuffle, repeat and flow, plus the record on the platter and the records queued by
 * hand. The last two are kept per library, so the demo and Spotify shelves don't mix.
 * Listening sessions are kept by sessionStore.js; likes by engine/storage.js.
 */

import { player } from '../engine/player.js';
import { library } from '../engine/library.js';
import { storageManager } from '../engine/storage.js';
import { playerStore, refreshPlayer } from './engineStores.js';
import { queue, queueStore } from './queueStore.js';

const FLOWS = ['stay', 'lift', 'wind'];
const REPEATS = ['all', 'one', 'off'];

let saved = {};            // { volume, shuffle, repeat, flow, places: { demo, spotify } }
let restoredSource = null; // saving waits until this library's own place is back

const write = () => storageManager.saveState({ ...storageManager.loadState(), player: saved });

function save() {
  if (restoredSource !== library.source || !player.currentTrack) return;
  const { queue: items, manualIds, flow } = queueStore.get();
  saved = {
    ...saved,
    // Muting is for now, not for next time
    volume: player.volume > 0 ? player.volume : saved.volume,
    shuffle: player.isShuffle,
    repeat: player.repeatMode,
    flow,
    places: {
      ...saved.places,
      [library.source]: {
        trackId: player.currentTrack.id,
        queuedIds: items.filter((t) => manualIds.has(t.id)).map((t) => t.id)
      }
    }
  };
  write();
}

// Put this library's last record back on the platter (paused) and its queued records in line
function restorePlace() {
  const place = saved.places?.[library.source];
  if (place) {
    player.restoreTrack(place.trackId);
    queue.restore(Array.isArray(place.queuedIds) ? place.queuedIds : []);
  }
  restoredSource = library.source;
  save();
}

// Runs after the queue and player have started
export function initPersistence() {
  const stored = storageManager.loadState()?.player;
  saved = stored && typeof stored === 'object' ? stored : {};

  if (typeof saved.volume === 'number' && saved.volume > 0 && saved.volume <= 1) player.setVolume(saved.volume);
  if (REPEATS.includes(saved.repeat)) player.repeatMode = saved.repeat;
  player.isShuffle = saved.shuffle === true;
  queue.restore([], FLOWS.includes(saved.flow) ? saved.flow : 'stay');

  restorePlace();
  refreshPlayer();

  // Registered after the player's and queue's own listeners, so it has the last word
  document.addEventListener('moodsync:library', restorePlace);
  playerStore.subscribe(save);
  queueStore.subscribe(save);
}

// Disconnecting Spotify leaves none of that account's records behind
export function forgetSpotifyPlace() {
  const { spotify, ...places } = saved.places || {};
  saved = { ...saved, places };
  write();
}
