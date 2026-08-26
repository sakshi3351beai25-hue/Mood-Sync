/**
 * Mood Sync — Spotify Configuration
 * =================================
 * The only file you need to edit to connect a real Spotify account.
 * See README.md → "Connecting Spotify" for the full walkthrough.
 *
 * There is deliberately NO client secret here. Mood Sync uses Authorization
 * Code with PKCE, which is the flow Spotify recommends for browser apps
 * precisely because a secret cannot be kept safe in front-end code.
 */

/* --------------------------------------------------------------------------
   1. YOUR SPOTIFY APP CREDENTIALS
   -------------------------------------------------------------------------- */

/**
 * Paste the Client ID from your app at https://developer.spotify.com/dashboard.
 * Leaving it blank keeps Mood Sync in Demo Mode; you can also paste it at
 * runtime from the connection panel (stored locally in this browser only).
 */
export const SPOTIFY_CLIENT_ID = '';

/**
 * Must match one of the Redirect URIs allowlisted in your Spotify app
 * settings *character for character* — trailing slash included.
 *
 * Left as null, Mood Sync derives it from the page it is served from, which
 * for `python3 dev-server.py` is exactly:  http://127.0.0.1:4173/
 *
 * Spotify only accepts http:// for explicit loopback addresses (127.0.0.1 or
 * [::1]). "localhost" is rejected, and every other host must be https://.
 */
export const SPOTIFY_REDIRECT_URI = null;

/* --------------------------------------------------------------------------
   2. SCOPES — the smallest set that powers the features Mood Sync has
   -------------------------------------------------------------------------- */

/**
 * Shown to the user in the connection panel before they authorize, so every
 * permission is explained in plain language rather than Spotify's wording.
 */
export const SPOTIFY_SCOPE_DETAILS = [
  {
    scope: 'user-read-private',
    label: 'Your profile',
    reason: 'Shows your display name and picture on the connection chip.'
  },
  {
    scope: 'user-read-playback-state',
    label: 'What is playing',
    reason: 'Lets the turntable mirror your current track, progress and device.'
  },
  {
    scope: 'user-read-currently-playing',
    label: 'Currently playing track',
    reason: 'Keeps the vinyl label in sync when only a track (no device) is reported.'
  },
  {
    scope: 'user-modify-playback-state',
    label: 'Control playback',
    reason: 'Makes the deck controls drive your real Spotify player.'
  },
  {
    scope: 'user-read-recently-played',
    label: 'Recently played',
    reason: 'Fills the Session Timeline with your real listening history.'
  },
  {
    scope: 'user-top-read',
    label: 'Top tracks and artists',
    reason: 'Grounds the Listening Personality in what you actually play.'
  },
  {
    scope: 'user-library-read',
    label: 'Read your library',
    reason: 'Shows which records you have already saved on Spotify.'
  },
  {
    scope: 'user-library-modify',
    label: 'Save to your library',
    reason: 'Lets the heart button save a track to Spotify. Only ever on your action.'
  }
];

export const SPOTIFY_SCOPES = SPOTIFY_SCOPE_DETAILS.map((s) => s.scope);

/* --------------------------------------------------------------------------
   3. ENDPOINTS & TUNING
   -------------------------------------------------------------------------- */

export const SPOTIFY_ACCOUNTS_BASE = 'https://accounts.spotify.com';
export const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

/** Development Mode caps `limit` at 10 for GET /search (default 5). */
export const SPOTIFY_SEARCH_PAGE_SIZE = 10;

/** One shared ticker drives everything; see spotify-sync.js. */
export const SYNC_TICK_MS = 1000;
/** Network poll cadence, expressed in ticks (5 ticks = every 5s). */
export const SYNC_POLL_EVERY_TICKS = 5;
/** Refresh the access token this long before it actually expires. */
export const TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

/* --------------------------------------------------------------------------
   4. RESOLVERS
   -------------------------------------------------------------------------- */

const CLIENT_ID_OVERRIDE_KEY = 'moodsync_spotify_client_id';

/** Runtime Client ID: the constant above wins, else a locally pasted one. */
export function getClientId() {
  if (SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_ID.trim()) {
    return SPOTIFY_CLIENT_ID.trim();
  }
  try {
    return (localStorage.getItem(CLIENT_ID_OVERRIDE_KEY) || '').trim();
  } catch (e) {
    return '';
  }
}

export function setClientIdOverride(value) {
  try {
    const clean = (value || '').trim();
    if (clean) localStorage.setItem(CLIENT_ID_OVERRIDE_KEY, clean);
    else localStorage.removeItem(CLIENT_ID_OVERRIDE_KEY);
    return true;
  } catch (e) {
    return false;
  }
}

/** True when a Client ID came from the source file rather than localStorage. */
export function isClientIdHardcoded() {
  return Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_ID.trim());
}

/**
 * Redirect URI, normalised so that `/index.html` and `/` produce the same
 * string — Spotify compares it byte for byte against the allowlist.
 */
export function getRedirectUri() {
  if (SPOTIFY_REDIRECT_URI) return SPOTIFY_REDIRECT_URI;
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.pathname = url.pathname.replace(/index\.html$/, '');
  return url.toString();
}

/** Mood Sync only talks to Spotify when a Client ID is actually present. */
export function isSpotifyConfigured() {
  return getClientId().length > 0;
}
