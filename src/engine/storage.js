/**
 * Mood Sync — LocalStorage Persistence Manager
 * Safely persists liked music and the player's settings between browser reloads.
 * What goes in and when is decided by state/persistence.js.
 */

import { TRACKS } from './data.js';

class StorageManager {
  constructor() {
    this.STORAGE_KEY = 'moodsync_app_state_v1';
  }

  saveState(state) {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }

  loadState() {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      console.warn('LocalStorage load failed', e);
      return null;
    }
  }

  // Sync liked tracks back to TRACKS array
  restoreLikedTracks() {
    const state = this.loadState();
    if (state && Array.isArray(state.likedTrackIds)) {
      TRACKS.forEach(track => {
        if (state.likedTrackIds.includes(track.id)) {
          track.liked = true;
        }
      });
    }
  }

  persistLikes() {
    const likedIds = TRACKS.filter(t => t.liked).map(t => t.id);
    const existing = this.loadState() || {};
    this.saveState({ ...existing, likedTrackIds: likedIds });
  }
}

export const storageManager = new StorageManager();
