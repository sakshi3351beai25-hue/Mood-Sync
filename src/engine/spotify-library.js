/**
 * Mood Sync — Spotify as the record shelf
 * Turns the listener's Liked Songs into Mood Sync records (same shape as the demo library)
 * and groups them into albums for the Record Wall.
 */

import { spotifyApi } from './api.js';
import { SpotifyError } from './spotify-auth.js';
import { fetchMoodFeatures, classifyMood } from './mood-features.js';

const MAX_TRACKS = 100;
const MAX_ALBUMS = 8;

const formatMinutes = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// A record with no cover art gets a plain sky-blue sleeve with a record peeking out
const PLAIN_SLEEVE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><rect width="300" height="300" fill="#d6eafc"/>' +
  '<circle cx="150" cy="150" r="96" fill="#141010"/><circle cx="150" cy="150" r="30" fill="#f5be3c"/>' +
  '<circle cx="150" cy="150" r="4" fill="#141010"/></svg>'
)}`;

function toRecord(track, features) {
  const base = {
    id: `sp:${track.id}`,
    spotifyId: track.id,
    uri: track.uri,
    source: 'spotify',
    title: track.name,
    artist: track.artists.map((a) => a.name).join(', '),
    album: track.album.name,
    albumId: track.album.id,
    year: Number.parseInt(track.album.release_date, 10) || '',
    duration: Math.round(track.duration_ms / 1000),
    artwork: (track.album.images[1] || track.album.images[0] || {}).url || PLAIN_SLEEVE,
    liked: true
  };
  if (!features) {
    return {
      ...base,
      energy: null, valence: null, tempo: null,
      mood: 'Unknown',
      moodKnown: false,
      description: 'ReccoBeats has no audio features for this track, so the record carries no chart.'
    };
  }
  return {
    ...base,
    ...features,
    mood: classifyMood(features.energy, features.valence),
    moodKnown: true,
    description: 'Energy, valence and tempo from ReccoBeats; the mood is placed by Mood Sync.'
  };
}

function groupAlbums(records) {
  const byAlbum = new Map();
  records.forEach((r) => {
    const entry = byAlbum.get(r.albumId) || { records: [], first: r };
    entry.records.push(r);
    byAlbum.set(r.albumId, entry);
  });
  return [...byAlbum.values()]
    .sort((a, b) => b.records.length - a.records.length)
    .slice(0, MAX_ALBUMS)
    .map(({ records: list, first }) => {
      const seconds = list.reduce((sum, r) => sum + r.duration, 0);
      return {
        id: first.albumId,
        albumId: first.albumId,
        title: first.album,
        artist: first.artist,
        year: first.year,
        artwork: first.artwork,
        tracksCount: list.length,
        totalDuration: formatMinutes(seconds),
        description: `${list.length} of your Liked Songs come from this album.`
      };
    });
}

export async function loadSpotifyLibrary() {
  const me = await spotifyApi.me();
  const tracks = await spotifyApi.likedTracks(MAX_TRACKS);
  if (tracks.length === 0) {
    throw new SpotifyError('empty', 'Your Liked Songs list is empty. Like a few songs in Spotify, then connect again.');
  }
  const features = await fetchMoodFeatures(tracks.map((t) => t.id));
  const records = tracks.map((t) => toRecord(t, features.get(t.id)));
  return {
    tracks: records,
    albums: groupAlbums(records),
    meta: {
      user: me.display_name || '',
      // Spotify no longer tells every app the account type; only an explicit non-Premium answer counts
      premium: !me.product || me.product === 'premium',
      total: records.length,
      withMood: records.filter((r) => r.moodKnown).length
    }
  };
}
