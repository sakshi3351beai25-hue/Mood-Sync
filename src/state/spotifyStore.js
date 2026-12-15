/**
 * Mood Sync — Spotify connection
 * Connect, switch between the demo library and the listener's Spotify library, disconnect,
 * and every error in plain language. The demo library stays the default so visitors without
 * access to the Spotify app still get the work. Ported from spotify.js; the source line under
 * the mood readout renders from this store.
 */

import { createStore, useStore } from './store.js';
import { library } from '../engine/library.js';
import { player } from '../engine/player.js';
import { spotifyApi } from '../engine/api.js';
import { spotifyOutput } from '../engine/spotify-playback.js';
import { loadSpotifyLibrary } from '../engine/spotify-library.js';
import { beginSignIn, completeSignIn, isSignedIn, signOut } from '../engine/spotify-auth.js';
import { forgetSpotifyJourney } from './journeyStore.js';
import { forgetSpotifyPlace } from './persistence.js';
import { forgetSpotifyPlays } from './sessionStore.js';
import { toast, toastError } from './uiStores.js';

export const DEMO_TEXT = '12 fictional records, synthesized audio, hand-authored moods.';

export const spotifyStore = createStore({
  data: null,          // the loaded Spotify library, kept while switching to demo and back
  playbackNote: '',
  connecting: false,
  error: ''            // shown in the source line until the next change there
});

const set = (patch) => spotifyStore.set({ error: '', ...patch });

async function startSignIn() {
  try {
    await beginSignIn();
  } catch (err) {
    set({ error: err.message });
  }
}

function switchToSpotify() {
  const { data } = spotifyStore.get();
  if (!data) return;
  library.use('spotify', data.tracks, data.albums, data.meta);
  set({});
  const { total } = data.meta;
  toast(`Your Spotify library is on the record wall: ${total} Liked Song${total === 1 ? '' : 's'}.`);
}

function switchToDemo() {
  player.pause();
  library.useDemo();
  set({});
  toast('Back to the demo library.');
}

function disconnect() {
  player.pause();
  signOut();
  spotifyOutput.disconnect();
  if (library.isSpotify) library.useDemo();
  forgetSpotifyPlace();
  forgetSpotifyJourney();
  forgetSpotifyPlays();
  set({ data: null, playbackNote: '' });
  toast('Spotify disconnected. Nothing from your account is kept on this page.');
}

async function connect() {
  set({ connecting: true });
  let data;
  try {
    data = await loadSpotifyLibrary();
  } catch (err) {
    if (err.code === 'signed-out' || err.code === 'not-allowlisted') signOut();
    set({ data: null, connecting: false, error: err.message });
    return;
  }
  spotifyStore.set({ data, connecting: false, playbackNote: data.meta.premium ? '' : 'Playing in the page needs Spotify Premium.' });
  switchToSpotify();
  // Start the in-page player now so the first Play is quick; failure leaves the library browsable
  spotifyOutput.connect(player.volume).catch((err) => {
    spotifyStore.set({ playbackNote: err.message });
  });
}

function fail(message) {
  toastError(message);
  spotifyStore.set({ error: message });
}

// The heart on a Spotify record saves or removes it in Liked Songs; a failure undoes the heart
let undoingLike = false;
async function syncLike({ track, liked }) {
  // Undoing a heart fires the same event; sending that to Spotify too could fail and loop forever
  if (undoingLike || !track || track.source !== 'spotify') return;
  try {
    await (liked ? spotifyApi.saveTrack(track.uri) : spotifyApi.removeTrack(track.uri));
  } catch (err) {
    undoingLike = true;
    player.toggleLike(track.id);
    undoingLike = false;
    fail(`Couldn’t update Liked Songs: ${err.message}`);
  }
}

export const spotify = {
  handle(action) {
    if (action === 'connect') startSignIn();
    if (action === 'use-spotify') switchToSpotify();
    if (action === 'use-demo') switchToDemo();
    if (action === 'disconnect') disconnect();
  },

  // The same actions as the source switch, for the command palette
  commands() {
    const make = (action, title) => ({ id: `source_${action}`, title, shortcut: '', action: () => spotify.handle(action) });
    if (!spotifyStore.get().data) return [make('connect', 'Connect Spotify')];
    return [
      library.isSpotify ? make('use-demo', 'Switch to the demo library') : make('use-spotify', 'Switch to your Spotify library'),
      make('disconnect', 'Disconnect Spotify')
    ];
  },

  async init() {
    document.addEventListener('moodsync:playback-error', (e) => fail(e.detail.message));
    document.addEventListener('moodsync:likechange', (e) => syncLike(e.detail));
    try {
      const returning = await completeSignIn();
      if (returning || isSignedIn()) await connect();
    } catch (err) {
      set({ error: err.message });
    }
  }
};

export const useSpotify = () => useStore(spotifyStore);

// The source line's words and buttons, from the store and the library
export function sourceLine(state, lib) {
  if (state.connecting) {
    return { chip: 'Spotify', isSpotify: true, text: 'Connecting to Spotify and looking up moods…', buttons: [] };
  }
  let line;
  if (lib.isSpotify && state.data) {
    const { total, withMood, user } = state.data.meta;
    // Short enough to scan: how many songs, and how many carry a mood (from ReccoBeats)
    const coverage = withMood === total
      ? 'mood for all of them'
      : withMood === 0 ? 'no mood data for any yet' : `mood for ${withMood}`;
    line = {
      chip: 'Spotify',
      isSpotify: true,
      text: `${total} of ${user ? `${user}’s` : 'your'} Liked Songs, ${coverage} (ReccoBeats).${state.playbackNote ? ` ${state.playbackNote}` : ''}`,
      buttons: [['use-demo', 'Demo library'], ['disconnect', 'Disconnect']]
    };
  } else {
    line = {
      chip: 'Demo library',
      isSpotify: false,
      text: DEMO_TEXT,
      buttons: state.data ? [['use-spotify', 'Your Spotify library'], ['disconnect', 'Disconnect']] : [['connect', 'Connect Spotify']]
    };
  }
  if (state.error) line.text = `${line.text} ${state.error}`;
  return line;
}
