/**
 * Mood Sync — Plays, saved and read back
 * A play is a record and the moment it started. Demo records are saved by id alone; Spotify
 * records carry what the page needs to show them again, since that library may not be connected
 * next time. Sessions and the diary both use these.
 */

import { TRACKS } from '../engine/data.js';

const SPOTIFY_FIELDS = ['id', 'source', 'title', 'artist', 'album', 'artwork', 'duration', 'energy', 'valence', 'tempo', 'mood', 'moodKnown'];

export const isSpotifyTrack = (track) => track?.source === 'spotify';
export const packTrack = (track) => Object.fromEntries(SPOTIFY_FIELDS.map((f) => [f, track[f]]));
export const demoTrack = (id) => TRACKS.find((t) => t.id === id);

export const makePlay = (track, timestamp) => ({
  track,
  time: new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  timestamp
});
