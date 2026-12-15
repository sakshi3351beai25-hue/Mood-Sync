/**
 * Mood Sync — Spotify sign-in (Authorization Code with PKCE)
 * Runs entirely in the browser: no server and no client secret. The token lives in this
 * browser's localStorage so a reload stays connected; Disconnect clears it.
 */

import { SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI, SPOTIFY_SITES } from './spotify-config.js';

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export const SCOPES = [
  'streaming',                  // Web Playback SDK
  'user-read-email',            // required by the SDK
  'user-read-private',          // account type (Premium check)
  'user-read-playback-state',
  'user-modify-playback-state', // start, pause and seek in the page
  'user-library-read',          // Liked Songs become the shelf
  'user-library-modify'         // the heart saves or removes a Liked Song
];

const TOKEN_KEY = 'moodsync_spotify_token';
const VERIFIER_KEY = 'moodsync_spotify_verifier';
const STATE_KEY = 'moodsync_spotify_state';

export class SpotifyError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Storage can be unavailable (private windows, blocked site data); sign-in then lasts one page view
const store = {
  get(area, key) {
    try { return window[area].getItem(key); } catch (err) { return null; }
  },
  set(area, key, value) {
    try { window[area].setItem(key, value); } catch (err) { /* in-memory only */ }
  },
  remove(area, key) {
    try { window[area].removeItem(key); } catch (err) { /* nothing stored */ }
  }
};

let memoryToken = null;

export const hasClientId = () => SPOTIFY_CLIENT_ID.trim() !== '';

export function redirectUri() {
  return SPOTIFY_REDIRECT_URI || `${window.location.origin}${window.location.pathname}`;
}

function randomString(length) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => chars[v % chars.length]).join('');
}

async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function saveToken(json, previous = null) {
  const token = {
    access: json.access_token,
    refresh: json.refresh_token || previous?.refresh || null,
    expiresAt: Date.now() + (json.expires_in - 60) * 1000
  };
  memoryToken = token;
  store.set('localStorage', TOKEN_KEY, JSON.stringify(token));
  return token;
}

function loadToken() {
  if (memoryToken) return memoryToken;
  const raw = store.get('localStorage', TOKEN_KEY);
  if (!raw) return null;
  try {
    memoryToken = JSON.parse(raw);
    return memoryToken;
  } catch (err) {
    return null;
  }
}

export const isSignedIn = () => Boolean(loadToken());

export function signOut() {
  memoryToken = null;
  store.remove('localStorage', TOKEN_KEY);
}

async function requestToken(params) {
  let res;
  try {
    res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params })
    });
  } catch (err) {
    throw new SpotifyError('network', 'Couldn’t reach Spotify. Check your connection and try again.');
  }
  if (!res.ok) {
    throw new SpotifyError('token', 'Spotify didn’t accept the sign-in. Try connecting again.');
  }
  return res.json();
}

// Sends the browser to Spotify's consent screen
export async function beginSignIn() {
  if (!hasClientId()) {
    throw new SpotifyError('no-client-id', 'Spotify isn’t set up yet: add your app’s Client ID to js/spotify-config.js.');
  }
  if (window.location.hostname === 'localhost') {
    throw new SpotifyError('localhost', `Spotify doesn’t accept “localhost”. Open http://127.0.0.1:${window.location.port}/ and connect from there.`);
  }
  if (!SPOTIFY_SITES.includes(redirectUri())) {
    throw new SpotifyError('site', 'Spotify isn’t set up for this address, so the demo library is what plays here.');
  }
  const verifier = randomString(64);
  const state = randomString(16);
  store.set('sessionStorage', VERIFIER_KEY, verifier);
  store.set('sessionStorage', STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: SCOPES.join(' '),
    code_challenge_method: 'S256',
    code_challenge: await codeChallenge(verifier),
    state
  });
  window.location.assign(`${AUTHORIZE_URL}?${params}`);
}

// On return from Spotify: swap the one-time code for a token, then tidy the address bar
export async function completeSignIn() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('code') && !params.has('error')) return false;

  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);

  if (params.has('error')) {
    throw new SpotifyError('denied', params.get('error') === 'access_denied'
      ? 'Spotify connection cancelled. The demo library is still here.'
      : 'Spotify couldn’t complete the sign-in. Try connecting again.');
  }
  const expectedState = store.get('sessionStorage', STATE_KEY);
  const verifier = store.get('sessionStorage', VERIFIER_KEY);
  store.remove('sessionStorage', STATE_KEY);
  store.remove('sessionStorage', VERIFIER_KEY);
  if (!verifier || params.get('state') !== expectedState) {
    throw new SpotifyError('state', 'That sign-in link expired or came from somewhere else. Try connecting again.');
  }

  const json = await requestToken({
    grant_type: 'authorization_code',
    code: params.get('code'),
    redirect_uri: redirectUri(),
    code_verifier: verifier
  });
  saveToken(json);
  return true;
}

export async function getAccessToken({ forceRefresh = false } = {}) {
  const token = loadToken();
  if (!token) return null;
  if (!forceRefresh && Date.now() < token.expiresAt) return token.access;
  if (!token.refresh) {
    signOut();
    return null;
  }
  try {
    const json = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh });
    return saveToken(json, token).access;
  } catch (err) {
    signOut();
    return null;
  }
}
