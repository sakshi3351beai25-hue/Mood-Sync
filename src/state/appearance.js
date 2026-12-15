/**
 * Mood Sync — Light and dark, and the valley's weather
 * Applies the listener's choices (themeStore) to the page: `data-theme` on <html> for the
 * colours, and the scene behind the page, which can follow the record on the platter.
 */

import { player } from '../engine/player.js';
import { setScene } from '../engine/scenery.js';
import { sceneFor } from '../engine/scenes.js';
import { createStore, useStore } from './store.js';
import { playerStore } from './engineStores.js';
import { setAppearance, themeStore } from './uiStores.js';

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const wantsDark = () => {
  const { mode } = themeStore.get();
  return mode === 'dark' || (mode === 'auto' && systemDark.matches);
};

// Whether the page is dark right now, whichever way that was decided
const darkStore = createStore({ dark: wantsDark() });
export const useIsDark = () => useStore(darkStore).dark;

let applied = '';

function apply() {
  const dark = wantsDark();
  const track = themeStore.get().scene === 'mood' ? player.currentTrack : null;
  // The player announces far more than mood changes; only a real difference reaches the page
  const key = `${dark}|${track ? track.id : 'valley'}`;
  if (key === applied) return;
  applied = key;

  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (darkStore.get().dark !== dark) darkStore.set({ dark });
  const scene = sceneFor(track);
  // The petals drifting in front of the glass thin out with the ones behind it
  document.documentElement.style.setProperty('--petal-amount', scene.petals);
  setScene({ ...scene, night: dark ? 1 : 0 });
}

export function initAppearance() {
  apply();
  themeStore.subscribe(apply);
  playerStore.subscribe(apply);
  systemDark.addEventListener('change', apply);
  // claude.ai marks the page with its own theme; this page has its own switch, so that one holds
  if (import.meta.env.MODE === 'claude') {
    new MutationObserver(() => {
      const mine = darkStore.get().dark ? 'dark' : 'light';
      if (document.documentElement.dataset.theme !== mine) document.documentElement.dataset.theme = mine;
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
}

export const toggleDark = () => setAppearance({ mode: wantsDark() ? 'light' : 'dark' });
export const toggleMoodScene = () => setAppearance({ scene: themeStore.get().scene === 'mood' ? 'valley' : 'mood' });
