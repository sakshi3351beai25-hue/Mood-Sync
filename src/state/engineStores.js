/**
 * Mood Sync — React views of the engines
 * The player and library stay plain modules; these stores mirror them from their events.
 * Actions that change player settings without an event (shuffle, repeat, volume) refresh
 * the snapshot themselves.
 */

import { createStore, useStore } from './store.js';
import { player } from '../engine/player.js';
import { library } from '../engine/library.js';
import { storageManager } from '../engine/storage.js';
import { record } from './outbox.js';

function playerSnapshot() {
  const track = player.currentTrack;
  return {
    track,
    index: player.currentTrackIndex,
    isPlaying: player.isPlaying,
    duration: player.duration,
    isShuffle: player.isShuffle,
    repeatMode: player.repeatMode,
    volume: player.volume,
    liked: Boolean(track && track.liked)
  };
}

export const playerStore = createStore(playerSnapshot());
export const refreshPlayer = () => playerStore.set(playerSnapshot());

['moodsync:trackchange', 'moodsync:playstate', 'moodsync:likechange', 'moodsync:library']
  .forEach((name) => document.addEventListener(name, refreshPlayer));

// The clock ticks every second: only the scrubber, tonearm and mini player listen to it
const timeSnapshot = () => ({
  currentTime: player.currentTime,
  duration: player.duration,
  progress: player.duration ? player.currentTime / player.duration : 0
});
export const timeStore = createStore(timeSnapshot());
['moodsync:timeupdate', 'moodsync:trackchange', 'moodsync:library']
  .forEach((name) => document.addEventListener(name, () => timeStore.set(timeSnapshot())));

function librarySnapshot(likeVersion = 0) {
  return {
    source: library.source,
    isSpotify: library.isSpotify,
    tracks: library.tracks,
    albums: library.albums,
    meta: library.meta,
    likeVersion
  };
}

export const libraryStore = createStore(librarySnapshot());
document.addEventListener('moodsync:library', () => libraryStore.set(librarySnapshot()));
// Likes mutate tracks in place; bump a counter so the liked filter re-renders
document.addEventListener('moodsync:likechange', () => {
  libraryStore.set((s) => librarySnapshot(s.likeVersion + 1));
});

export const usePlayer = () => useStore(playerStore);
export const usePlayerTime = () => useStore(timeStore);
export const useLibrary = () => useStore(libraryStore);

// Player actions the UI calls; the ones without an engine event refresh the snapshot
export const actions = {
  togglePlay: () => player.togglePlay(),
  play: () => player.play(),
  pause: () => player.pause(),
  next: () => player.next(),
  prev: () => player.prev(),
  seekToRatio: (r) => player.seekToRatio(r),
  seekToSeconds: (s) => player.seekToSeconds(s),
  loadTrack: (id, shouldPlay = true) => player.loadTrackById(id, shouldPlay),
  toggleLike: (id = null) => {
    player.toggleLike(id);
    storageManager.persistLikes();
    // Spotify hearts go to Spotify itself; demo ones belong to the account
    const track = id ? player.tracks.find((t) => t.id === id) : player.currentTrack;
    if (track && track.source !== 'spotify') record(track.liked ? 'PUT' : 'DELETE', `/likes/${track.id}`);
  },
  toggleShuffle: () => { player.toggleShuffle(); refreshPlayer(); },
  toggleRepeat: () => { player.toggleRepeat(); refreshPlayer(); },
  setVolume: (v) => { player.setVolume(v); refreshPlayer(); }
};

export const formatTime = (s) => player.formatTime(s);
