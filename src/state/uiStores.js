/**
 * Mood Sync — UI state: which dialogs are open, the toast stack, the appearance
 */

import { createStore, useStore } from './store.js';
import { announce } from '../engine/a11y.js';

// ---------------------------------------------------------------------------
// Dialogs: one flag per dialog, plus the album shown in the album dialog
// ---------------------------------------------------------------------------
export const DIALOGS = ['queue', 'search', 'command', 'focus', 'theme', 'share', 'shortcuts', 'menu', 'map', 'album', 'recap', 'account'];

export const uiStore = createStore({
  open: Object.fromEntries(DIALOGS.map((d) => [d, false])),
  album: null,
  recap: null
});

export const ui = {
  open(name, extra = {}) {
    uiStore.set((s) => ({ ...s, ...extra, open: { ...s.open, [name]: true } }));
  },
  close(name) {
    uiStore.set((s) => ({ ...s, open: { ...s.open, [name]: false } }));
  },
  isAnyOpen: () => Object.values(uiStore.get().open).some(Boolean)
};

export const useUI = () => useStore(uiStore);

// ---------------------------------------------------------------------------
// Toasts: notes leave after a few seconds, errors stay long enough to read twice
// ---------------------------------------------------------------------------
const MAX_VISIBLE = 3;
const DURATION = { info: 3200, error: 6500 };
let nextId = 1;

export const toastStore = createStore({ items: [] });

export function dismissToast(id) {
  toastStore.set((s) => ({
    items: s.items.map((t) => (t.id === id ? { ...t, leaving: true } : t))
  }));
  setTimeout(() => {
    toastStore.set((s) => ({ items: s.items.filter((t) => t.id !== id) }));
  }, 180);
}

export function toast(message, { tone = 'info' } = {}) {
  const id = nextId++;
  toastStore.set((s) => {
    const items = [...s.items, { id, message, tone, leaving: false, ms: DURATION[tone] || DURATION.info }];
    const live = items.filter((t) => !t.leaving);
    const excess = live.slice(0, Math.max(0, live.length - MAX_VISIBLE)).map((t) => t.id);
    excess.forEach((oldId) => setTimeout(() => dismissToast(oldId), 0));
    return { items };
  });
  announce(message);
  return id;
}

export const toastError = (message) => toast(message, { tone: 'error' });

// ---------------------------------------------------------------------------
// Appearance: vinyl finish, light or dark, and the scenery. Changes apply and save at once
// ---------------------------------------------------------------------------
const THEME_KEY = 'moodsync_theme_settings';

export const VINYL_FINISHES = {
  obsidian: 'radial-gradient(circle, #1b1b19 0%, #252522 18%, #181816 20%, #2c2c28 35%, #181816 37%, #2a2a26 55%, #181816 57%, #282824 75%, #141412 100%)',
  olive: 'radial-gradient(circle, #2d3326 0%, #3e4435 18%, #20241a 20%, #48503e 35%, #1c2016 37%, #3a4232 55%, #181c14 100%)',
  golden: 'radial-gradient(circle, #3d3923 0%, #524d30 18%, #292616 20%, #5c5636 35%, #242213 37%, #454026 55%, #1f1d10 100%)',
  rose: 'radial-gradient(circle, #3d2a26 0%, #543934 18%, #291a17 20%, #5e413b 35%, #241513 37%, #47302c 55%, #1f110f 100%)'
};

const MODES = ['light', 'dark', 'auto'];
const SCENES = ['mood', 'valley'];

function loadAppearance() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(THEME_KEY) || 'null');
  } catch { /* unreadable: the defaults below */ }
  return {
    vinyl: VINYL_FINISHES[saved?.vinyl] ? saved.vinyl : 'obsidian',
    mode: MODES.includes(saved?.mode) ? saved.mode : 'light',
    scene: SCENES.includes(saved?.scene) ? saved.scene : 'mood'
  };
}

export const themeStore = createStore(loadAppearance());
export const useTheme = () => useStore(themeStore);

export function setAppearance(patch) {
  themeStore.set(patch);
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(themeStore.get()));
  } catch (e) {
    console.warn('LocalStorage unavailable for appearance', e);
  }
}
