/**
 * Mood Sync — Tiny stores
 * The engines (player, library, Spotify) keep their own state and announce changes with
 * `moodsync:*` events. These stores turn that into something React can subscribe to with
 * useSyncExternalStore, and give the UI-only state (dialogs, queue, session, toasts) one home.
 */

import { useSyncExternalStore } from 'react';

export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      if (next === state) return;
      state = next;
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
}

// Components read whole snapshots: each set() produces a new object, so nothing re-renders in vain
export function useStore(store) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
