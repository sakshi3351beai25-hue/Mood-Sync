/**
 * Mood Sync — Library
 * The one place every module reads "the records on the shelf" from. The fictional demo library
 * is the default; connecting Spotify swaps in the listener's Liked Songs. Changing source fires
 * `moodsync:library` so views re-render from the new tracks and albums.
 */

import { TRACKS, ALBUMS } from './data.js';

class Library {
  constructor() {
    this.source = 'demo';   // 'demo' | 'spotify'
    this.tracks = TRACKS;
    this.albums = ALBUMS;
    this.meta = {};
  }

  get isSpotify() {
    return this.source === 'spotify';
  }

  use(source, tracks, albums, meta = {}) {
    this.source = source;
    this.tracks = tracks;
    this.albums = albums;
    this.meta = meta;
    document.dispatchEvent(new CustomEvent('moodsync:library', { detail: { source } }));
  }

  useDemo() {
    this.use('demo', TRACKS, ALBUMS);
  }
}

export const library = new Library();

// Demo records always carry mood; a Spotify record has it only when ReccoBeats knows the track
export const hasMood = (track) => Boolean(track) && track.moodKnown !== false;
