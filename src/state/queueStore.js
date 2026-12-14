/**
 * Mood Sync — Up next
 * What plays after the current record. Automatic picks follow the chosen flow (stay in mood,
 * lift energy, wind down) relative to what's on the platter; records the listener queues by
 * hand go ahead of those and are never discarded by a flow change. Clearing can be undone
 * until the drawer closes. Ported from queue.js; the player asks this store for "next".
 */

import { createStore, useStore } from './store.js';
import { player } from '../engine/player.js';
import { library, hasMood } from '../engine/library.js';
import { announce } from '../engine/a11y.js';
import { toast } from './uiStores.js';

const FLOW_LABELS = { stay: 'Stay in mood', lift: 'Lift energy', wind: 'Wind down' };

export const queueStore = createStore({
  queue: [],
  flow: 'stay',
  manualIds: new Set(),
  lastCleared: null,       // { queue, manualIds } while an undo is possible
  railVersion: 0           // bumps when the first three change, to replay the rail's entrance
});

let recentIds = [];
// With repeat off every record plays once: these have had their turn
let playedIds = new Set();

const get = () => queueStore.get();

function commit(queue, extra = {}) {
  const prev = get();
  const sig = (q) => q.slice(0, 3).map((t) => t.id).join(',');
  const railVersion = sig(prev.queue) === sig(queue) ? prev.railVersion : prev.railVersion + 1;
  queueStore.set({ ...extra, queue, railVersion });
}

// Mood flow: pick records relative to what is on the platter now
function pick(exclude, flow) {
  const current = player.currentTrack;
  const all = library.tracks.filter((t) => !exclude.has(t.id));
  if (all.length === 0) return null;
  if (player.isShuffle) return all[Math.floor(Math.random() * all.length)];
  // Without mood data on either side, flows can't steer: take records in shelf order
  const withMood = all.filter(hasMood);
  if (!hasMood(current) || withMood.length === 0) return all[0];
  const pool = withMood;

  const distance = (t) => Math.hypot(t.energy - current.energy, t.valence - current.valence);
  let ranked;
  if (flow === 'lift') {
    const higher = pool.filter((t) => t.energy > current.energy);
    // Nothing livelier left: stay as high as possible rather than dropping to the calmest
    ranked = higher.length
      ? higher.sort((a, b) => a.energy - b.energy)
      : pool.sort((a, b) => b.energy - a.energy);
  } else if (flow === 'wind') {
    const lower = pool.filter((t) => t.energy < current.energy);
    ranked = lower.length
      ? lower.sort((a, b) => b.energy - a.energy)
      : pool.sort((a, b) => a.energy - b.energy);
  } else {
    ranked = pool.sort((a, b) => distance(a) - distance(b));
  }
  return ranked[0];
}

function toppedUp(queue, flow, size = 3) {
  const next = [...queue];
  const exclude = new Set([player.currentTrack.id, ...recentIds, ...next.map((t) => t.id)]);
  if (player.repeatMode === 'off') playedIds.forEach((id) => exclude.add(id));
  while (next.length < size) {
    const t = pick(exclude, flow);
    if (!t) break;
    next.push(t);
    exclude.add(t.id);
  }
  return next;
}

// Replace the automatic picks; hand-queued records keep their place
function repick(flow) {
  const { manualIds } = get();
  const kept = get().queue.filter((t) => manualIds.has(t.id));
  const next = toppedUp(kept, flow);
  commit(next, { flow });
  return { next, kept };
}

// A fresh run through the library, starting from what's on the platter
function startRun() {
  playedIds = new Set([player.currentTrack.id]);
}

export const queue = {
  flowLabel: () => FLOW_LABELS[get().flow],

  init() {
    player.setNextProvider(() => queue.takeNext());
    recentIds = [player.currentTrack.id];
    startRun();
    commit(toppedUp([], get().flow));

    // A different library starts a fresh Up next from its first record
    document.addEventListener('moodsync:library', () => {
      recentIds = [player.currentTrack.id];
      startRun();
      commit(toppedUp([], get().flow), { manualIds: new Set(), lastCleared: null });
    });

    // Whatever lands on the platter leaves the queue; the queue refills by the chosen flow
    document.addEventListener('moodsync:trackchange', (e) => {
      const id = e.detail.track.id;
      recentIds = [id, ...recentIds.filter((r) => r !== id)].slice(0, 4);
      playedIds.add(id);
      const manualIds = new Set(get().manualIds);
      manualIds.delete(id);
      commit(toppedUp(get().queue.filter((t) => t.id !== id), get().flow), { manualIds });
    });

    // Shuffle and repeat change what should come next, so the list shows it straight away
    document.addEventListener('moodsync:modechange', (e) => {
      if (e.detail.mode === 'repeat') startRun();
      repick(get().flow);
    });

    // Repeat off and everything played: the next Play starts a new run
    document.addEventListener('moodsync:runend', () => {
      startRun();
      repick(get().flow);
    });
  },

  // Last visit's flow and hand-queued records, around whatever is on the platter now
  restore(manual, flow = get().flow) {
    const tracks = manual
      .map((id) => library.tracks.find((t) => t.id === id))
      .filter((t) => t && t.id !== player.currentTrack.id);
    recentIds = [player.currentTrack.id];
    startRun();
    commit(toppedUp(tracks, flow), { flow, manualIds: new Set(tracks.map((t) => t.id)), lastCleared: null });
  },

  takeNext() {
    let q = get().queue;
    if (q.length === 0) q = toppedUp(q, get().flow);
    const [first, ...rest] = q;
    commit(rest);
    return first || null;
  },

  setFlow(flow) {
    // A new direction replaces only the automatic picks; hand-queued records keep their place
    const { next, kept } = repick(flow);
    const keptNote = kept.length ? ` Kept ${kept.length} you added.` : '';
    announce(`Up next: ${next.map((t) => t.title).join(', ')}.${keptNote}`);
  },

  // Hand-queued records go after earlier hand-queued ones, ahead of the automatic picks
  addTracks(tracks) {
    const fresh = tracks.filter((t) => t.id !== player.currentTrack.id);
    if (fresh.length === 0) return;
    const freshIds = new Set(fresh.map((t) => t.id));
    const manualIds = new Set(get().manualIds);
    const rest = get().queue.filter((t) => !freshIds.has(t.id));
    const insertAt = rest.filter((t) => manualIds.has(t.id)).length;
    rest.splice(insertAt, 0, ...fresh);
    fresh.forEach((t) => manualIds.add(t.id));
    commit(rest, { manualIds });
    toast(fresh.length === 1 ? `Added "${fresh[0].title}" to Up next` : `Added ${fresh.length} records to Up next`);
  },

  // Swap whatever is queued for these records, in this order
  replace(tracks) {
    commit([...tracks], { manualIds: new Set(tracks.map((t) => t.id)), lastCleared: null });
  },

  removeTracks(ids) {
    const gone = new Set(ids);
    const manualIds = new Set([...get().manualIds].filter((id) => !gone.has(id)));
    commit(toppedUp(get().queue.filter((t) => !gone.has(t.id)), get().flow), { manualIds });
  },

  remove(index) {
    const q = [...get().queue];
    const [removed] = q.splice(index, 1);
    const manualIds = new Set(get().manualIds);
    if (removed) manualIds.delete(removed.id);
    commit(q, { manualIds });
  },

  move(index, delta) {
    const q = [...get().queue];
    const to = index + delta;
    if (to < 0 || to >= q.length) return;
    const [item] = q.splice(index, 1);
    q.splice(to, 0, item);
    commit(q);
  },

  // Clearing is reversible until the drawer closes
  clear() {
    const { queue: q, manualIds } = get();
    if (q.length === 0) return;
    commit([], { manualIds: new Set(), lastCleared: { queue: q, manualIds: new Set(manualIds) } });
    announce(`Up next cleared: ${q.length} record${q.length === 1 ? '' : 's'} removed. Press Undo to restore.`);
  },

  undoClear() {
    const { lastCleared } = get();
    if (!lastCleared) return;
    commit(lastCleared.queue, { manualIds: lastCleared.manualIds, lastCleared: null });
    const n = lastCleared.queue.length;
    announce(`Up next restored: ${n} record${n === 1 ? '' : 's'}.`);
  },

  forgetUndo() {
    if (get().lastCleared) queueStore.set({ lastCleared: null });
  }
};

export const useQueue = () => useStore(queueStore);
