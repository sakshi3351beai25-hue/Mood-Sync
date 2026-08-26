/**
 * Mood Sync — Spotify Web API Client
 * ==================================
 * One place where HTTP happens. Every method returns plain Spotify JSON (or
 * null); turning that into Mood Sync shapes is spotify-adapter.js's job.
 *
 * Every failure leaves here as a SpotifyError carrying a `kind` the UI can
 * branch on and a `friendly` sentence safe to put on screen. Raw bodies,
 * status codes and stack traces never reach the interface.
 *
 * Endpoints reflect the current (post-February-2026) Web API:
 *   • library operations use the generic /me/library family
 *   • GET /search is capped at limit=10 in Development Mode
 *   • /audio-features and /audio-analysis are deliberately absent
 */

import { SPOTIFY_API_BASE, SPOTIFY_SEARCH_PAGE_SIZE } from './spotify-config.js';
import { spotifyAuth } from './spotify-auth.js';

export class SpotifyError extends Error {
  constructor(kind, friendly, status = 0) {
    super(friendly);
    this.name = 'SpotifyError';
    this.kind = kind;
    this.friendly = friendly;
    this.status = status;
  }
}

const FRIENDLY = {
  'no-token': 'Spotify is not connected.',
  unauthorized: 'Your Spotify session expired. Reconnect to carry on.',
  forbidden: 'Spotify would not allow that. It usually means the account lacks Premium, or the app has hit its Development Mode user limit.',
  'insufficient-scope': 'Mood Sync was not granted permission for that. Reconnect Spotify to update permissions.',
  'no-device': 'No Spotify device is playing right now.',
  'rate-limited': 'Spotify is asking Mood Sync to slow down. Retrying shortly.',
  network: 'Could not reach Spotify. Check your connection.',
  server: 'Spotify is having trouble at the moment.',
  'not-found': 'Spotify had nothing to return for that.',
  unknown: 'Something went wrong talking to Spotify.'
};

function errorFor(kind, status = 0) {
  return new SpotifyError(kind, FRIENDLY[kind] || FRIENDLY.unknown, status);
}

class SpotifyApiClient {
  constructor() {
    /** Honoured after a 429 so we back off rather than hammer. */
    this.rateLimitedUntil = 0;
    /** Small cache for artist lookups (genres), which rarely change. */
    this.artistCache = new Map();
  }

  /* ------------------------------------------------------------------
     Core request
     ------------------------------------------------------------------ */

  async request(path, options = {}) {
    const { method = 'GET', query = null, body = null, allowRetry = true } = options;

    if (!spotifyAuth.isConnected()) throw errorFor('no-token');

    if (Date.now() < this.rateLimitedUntil) {
      throw errorFor('rate-limited', 429);
    }

    let token;
    try {
      token = await spotifyAuth.getAccessToken();
    } catch (err) {
      throw errorFor('unauthorized', 401);
    }

    const url = new URL(SPOTIFY_API_BASE + path);
    if (query) {
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          url.searchParams.set(key, value);
        }
      });
    }

    const init = {
      method,
      headers: { Authorization: `Bearer ${token}` }
    };
    if (body !== null) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(url.toString(), init);
    } catch (err) {
      // Offline, DNS failure, blocked request — all indistinguishable here.
      throw errorFor('network');
    }

    // 204 No Content is Spotify's "nothing is playing" and its success reply
    // for most playback commands.
    if (res.status === 204 || res.status === 202) return null;

    if (res.ok) {
      const text = await res.text();
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch (e) {
        return null;
      }
    }

    return this.handleErrorResponse(res, path, options, allowRetry);
  }

  async handleErrorResponse(res, path, options, allowRetry) {
    const detail = await this.readErrorDetail(res);

    if (res.status === 401) {
      // Token rejected mid-flight: force one refresh, then retry once.
      spotifyAuth.invalidateAccessToken();
      if (allowRetry) {
        return this.request(path, { ...options, allowRetry: false });
      }
      spotifyAuth.logout('Your Spotify session ended. Reconnect when you are ready.');
      throw errorFor('unauthorized', 401);
    }

    if (res.status === 403) {
      const isScope = /scope/i.test(detail);
      throw errorFor(isScope ? 'insufficient-scope' : 'forbidden', 403);
    }

    if (res.status === 404) {
      // On player routes a 404 means "no active device", not "missing page".
      if (path.startsWith('/me/player')) throw errorFor('no-device', 404);
      throw errorFor('not-found', 404);
    }

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('Retry-After')) || 3;
      this.rateLimitedUntil = Date.now() + retryAfter * 1000;
      throw errorFor('rate-limited', 429);
    }

    if (res.status >= 500) throw errorFor('server', res.status);

    throw errorFor('unknown', res.status);
  }

  async readErrorDetail(res) {
    try {
      const data = await res.json();
      return (data && data.error && (data.error.message || data.error.reason)) || '';
    } catch (e) {
      return '';
    }
  }

  /* ------------------------------------------------------------------
     Profile
     ------------------------------------------------------------------ */

  /**
   * Note: as of February 2026 /me no longer returns country, email,
   * product, followers or explicit_content. Read defensively.
   */
  getMe() {
    return this.request('/me');
  }

  /* ------------------------------------------------------------------
     Playback state
     ------------------------------------------------------------------ */

  getPlaybackState() {
    return this.request('/me/player', { query: { additional_types: 'track' } });
  }

  getCurrentlyPlaying() {
    return this.request('/me/player/currently-playing', {
      query: { additional_types: 'track' }
    });
  }

  getDevices() {
    return this.request('/me/player/devices');
  }

  transferPlayback(deviceId, play = false) {
    return this.request('/me/player', {
      method: 'PUT',
      body: { device_ids: [deviceId], play }
    });
  }

  /* ------------------------------------------------------------------
     Playback control
     ------------------------------------------------------------------ */

  play(options = {}) {
    const body = {};
    if (options.uris) body.uris = options.uris;
    if (options.contextUri) body.context_uri = options.contextUri;
    if (typeof options.positionMs === 'number') body.position_ms = options.positionMs;
    return this.request('/me/player/play', {
      method: 'PUT',
      query: options.deviceId ? { device_id: options.deviceId } : null,
      body: Object.keys(body).length ? body : {}
    });
  }

  pause() {
    return this.request('/me/player/pause', { method: 'PUT' });
  }

  next() {
    return this.request('/me/player/next', { method: 'POST' });
  }

  previous() {
    return this.request('/me/player/previous', { method: 'POST' });
  }

  seek(positionMs) {
    return this.request('/me/player/seek', {
      method: 'PUT',
      query: { position_ms: Math.max(0, Math.round(positionMs)) }
    });
  }

  setShuffle(state) {
    return this.request('/me/player/shuffle', {
      method: 'PUT',
      query: { state: state ? 'true' : 'false' }
    });
  }

  /** @param {'off'|'context'|'track'} state */
  setRepeat(state) {
    return this.request('/me/player/repeat', { method: 'PUT', query: { state } });
  }

  setVolume(percent) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    return this.request('/me/player/volume', {
      method: 'PUT',
      query: { volume_percent: clamped }
    });
  }

  /* ------------------------------------------------------------------
     Queue
     ------------------------------------------------------------------ */

  getQueue() {
    return this.request('/me/player/queue');
  }

  addToQueue(uri) {
    return this.request('/me/player/queue', { method: 'POST', query: { uri } });
  }

  /* ------------------------------------------------------------------
     Search — Development Mode caps limit at 10, so page instead
     ------------------------------------------------------------------ */

  search(query, types = ['track'], { limit = SPOTIFY_SEARCH_PAGE_SIZE, offset = 0 } = {}) {
    return this.request('/search', {
      query: {
        q: query,
        type: types.join(','),
        limit: Math.min(limit, SPOTIFY_SEARCH_PAGE_SIZE),
        offset
      }
    });
  }

  /**
   * Fetches `total` track results by walking pages of 10. Used only when the
   * user explicitly asks for more, so the default search stays a single call.
   */
  async searchPaged(query, types, total = 20) {
    const pages = Math.ceil(total / SPOTIFY_SEARCH_PAGE_SIZE);
    const collected = { tracks: [], artists: [], albums: [], playlists: [] };

    for (let page = 0; page < pages; page++) {
      const data = await this.search(query, types, {
        offset: page * SPOTIFY_SEARCH_PAGE_SIZE
      });
      if (!data) break;
      let gotAnything = false;
      ['tracks', 'artists', 'albums', 'playlists'].forEach((key) => {
        const items = (data[key] && data[key].items) || [];
        // Spotify pads playlist arrays with nulls; drop them.
        const clean = items.filter(Boolean);
        if (clean.length) gotAnything = true;
        collected[key].push(...clean);
      });
      if (!gotAnything) break;
    }

    return collected;
  }

  /* ------------------------------------------------------------------
     History & top items
     ------------------------------------------------------------------ */

  getRecentlyPlayed(limit = 20) {
    return this.request('/me/player/recently-played', {
      query: { limit: Math.min(50, limit) }
    });
  }

  /**
   * @param {'tracks'|'artists'} type
   * @param {'short_term'|'medium_term'|'long_term'} timeRange
   */
  getTopItems(type, timeRange = 'medium_term', limit = 20) {
    return this.request(`/me/top/${type}`, {
      query: { time_range: timeRange, limit: Math.min(50, limit) }
    });
  }

  /* ------------------------------------------------------------------
     Library — generic /me/library endpoints (February 2026 onward)
     ------------------------------------------------------------------ */

  /** @returns {Promise<boolean[]>} one boolean per URI, in order. */
  async libraryContains(uris) {
    if (!uris.length) return [];
    const data = await this.request('/me/library/contains', {
      query: { uris: uris.join(',') }
    });
    if (Array.isArray(data)) return data.map(Boolean);
    // Tolerate a wrapped shape rather than assuming the bare array.
    if (data && Array.isArray(data.items)) return data.items.map(Boolean);
    return uris.map(() => false);
  }

  /**
   * Reading the saved-tracks list still lives at its own endpoint; only the
   * save/remove/contains operations were folded into /me/library.
   */
  getSavedTracks(limit = 20, offset = 0) {
    return this.request('/me/tracks', {
      query: { limit: Math.min(50, limit), offset }
    });
  }

  librarySave(uris) {
    return this.request('/me/library', { method: 'PUT', body: { uris } });
  }

  libraryRemove(uris) {
    return this.request('/me/library', { method: 'DELETE', body: { uris } });
  }

  /* ------------------------------------------------------------------
     Artists — single fetch only; "Get Several Artists" was removed
     ------------------------------------------------------------------ */

  async getArtist(artistId) {
    if (this.artistCache.has(artistId)) return this.artistCache.get(artistId);
    const artist = await this.request(`/artists/${artistId}`);
    if (artist) this.artistCache.set(artistId, artist);
    return artist;
  }
}

export const spotifyApi = new SpotifyApiClient();
