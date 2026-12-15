/**
 * Mood Sync — Spotify Web API client
 * Every request carries a fresh token (refreshed once on 401), waits out Spotify's rate limit
 * once on 429, and turns failures into plain-language SpotifyErrors the UI can show.
 */

import { getAccessToken, SpotifyError } from './spotify-auth.js';

const API_BASE = 'https://api.spotify.com/v1';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function spotifyFetch(path, { method = 'GET', query, body } = {}, attempt = 0) {
  const token = await getAccessToken({ forceRefresh: attempt === 1 });
  if (!token) throw new SpotifyError('signed-out', 'Your Spotify session ended. Connect again to keep listening.');

  const url = `${API_BASE}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    throw new SpotifyError('network', 'Couldn’t reach Spotify. Check your connection and try again.');
  }

  if (res.status === 401 && attempt === 0) return spotifyFetch(path, { method, query, body }, 1);
  if (res.status === 429 && attempt < 2) {
    const wait = Math.min(10, Number(res.headers.get('Retry-After')) || 2);
    await sleep(wait * 1000);
    return spotifyFetch(path, { method, query, body }, 2);
  }
  if (res.status === 403) {
    const text = await res.text();
    throw new SpotifyError(/not registered|user may not be registered/i.test(text) ? 'not-allowlisted' : 'forbidden',
      /not registered|user may not be registered/i.test(text)
        ? 'This Spotify account isn’t on the app’s user list. Add it under User Management in the Spotify developer dashboard.'
        : 'Spotify refused that request for this account.');
  }
  if (res.status === 404 && path.startsWith('/me/player')) {
    throw new SpotifyError('no-device', 'Spotify lost the Mood Sync player. Press play again to reconnect it.');
  }
  if (!res.ok) throw new SpotifyError('http', `Spotify returned an error (${res.status}). Try again in a moment.`);

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const spotifyApi = {
  me: () => spotifyFetch('/me'),

  // Liked Songs, newest first, in pages of 50 (the API's maximum)
  async likedTracks(max = 100) {
    const items = [];
    for (let offset = 0; offset < max; offset += 50) {
      const page = await spotifyFetch('/me/tracks', { query: { limit: Math.min(50, max - offset), offset } });
      items.push(...page.items.map((item) => item.track).filter((track) => track && track.id && !track.is_local));
      if (!page.next) break;
    }
    return items;
  },

  play: (deviceId, uri, positionMs = 0) => spotifyFetch('/me/player/play', {
    method: 'PUT',
    query: { device_id: deviceId },
    body: { uris: [uri], position_ms: Math.max(0, Math.round(positionMs)) }
  }),

  // The heart on a Spotify record saves or removes it from Liked Songs. Since February 2026
  // that goes through /me/library, which takes Spotify URIs instead of track IDs
  saveTrack: (uri) => spotifyFetch('/me/library', { method: 'PUT', query: { uris: uri } }),
  removeTrack: (uri) => spotifyFetch('/me/library', { method: 'DELETE', query: { uris: uri } })
};
