/**
 * Mood Sync — Spotify Authentication (OAuth 2.0, Authorization Code + PKCE)
 * =========================================================================
 * Owns the whole credential lifecycle and nothing else:
 *   login → redirect → callback → code exchange → storage → refresh → logout
 *
 * No client secret, no OAuth library — just crypto.getRandomValues,
 * crypto.subtle.digest, TextEncoder, URL and URLSearchParams.
 *
 * Broadcasts `moodsync:authchange` with { status, profile, message } where
 * status is one of: 'demo' | 'connecting' | 'connected' | 'error'.
 */

import {
  SPOTIFY_ACCOUNTS_BASE,
  SPOTIFY_SCOPES,
  TOKEN_REFRESH_MARGIN_MS,
  getClientId,
  getRedirectUri,
  isSpotifyConfigured
} from './spotify-config.js';

const TOKEN_KEY = 'moodsync_spotify_token_v1';
const VERIFIER_KEY = 'moodsync_spotify_pkce_verifier';
const STATE_KEY = 'moodsync_spotify_auth_state';

/* --------------------------------------------------------------------------
   PKCE primitives
   -------------------------------------------------------------------------- */

/** URL-safe base64 without padding, as required by RFC 7636. */
function base64UrlEncode(bytes) {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i++) {
    binary += String.fromCharCode(view[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** High-entropy random string; 64 bytes → an 86-character verifier. */
function randomUrlSafeString(byteLength = 64) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function sha256Challenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlEncode(digest);
}

/* --------------------------------------------------------------------------
   Auth controller
   -------------------------------------------------------------------------- */

class SpotifyAuth {
  constructor() {
    this.tokens = null;      // { access_token, refresh_token, expires_at, scope }
    this.profile = null;     // populated by spotify-sync once /me resolves
    this.status = 'demo';
    this.lastMessage = '';
    this.refreshPromise = null;
  }

  /* ---- lifecycle ---- */

  /**
   * Runs once at boot. Consumes an OAuth callback if the URL has one,
   * otherwise restores any still-valid session from a previous visit.
   * Returns true when the app ends up authenticated.
   */
  async init() {
    this.tokens = this.readStoredTokens();

    if (this.hasCallbackParams()) {
      return this.handleRedirectCallback();
    }

    if (this.tokens && this.tokens.refresh_token) {
      this.setStatus('connecting');
      try {
        await this.getAccessToken();
        this.setStatus('connected');
        return true;
      } catch (err) {
        // A stale refresh token is a normal, non-alarming way to land in Demo Mode.
        this.clearTokens();
        this.setStatus('demo');
        return false;
      }
    }

    this.setStatus('demo');
    return false;
  }

  isConfigured() {
    return isSpotifyConfigured();
  }

  isConnected() {
    return Boolean(this.tokens && this.tokens.access_token);
  }

  hasScope(scope) {
    if (!this.tokens || !this.tokens.scope) return false;
    return this.tokens.scope.split(' ').includes(scope);
  }

  /* ---- step 1-4: build the authorize URL and leave ---- */

  async login() {
    if (!this.isConfigured()) {
      this.setStatus('error', 'No Spotify Client ID is configured yet.');
      return false;
    }

    try {
      const verifier = randomUrlSafeString(64);
      const challenge = await sha256Challenge(verifier);
      const state = randomUrlSafeString(16);

      // sessionStorage, not localStorage: the verifier is single-use and
      // should not outlive the tab that started the handshake.
      sessionStorage.setItem(VERIFIER_KEY, verifier);
      sessionStorage.setItem(STATE_KEY, state);

      const authUrl = new URL('/authorize', SPOTIFY_ACCOUNTS_BASE);
      authUrl.search = new URLSearchParams({
        client_id: getClientId(),
        response_type: 'code',
        redirect_uri: getRedirectUri(),
        code_challenge_method: 'S256',
        code_challenge: challenge,
        state,
        scope: SPOTIFY_SCOPES.join(' ')
      }).toString();

      this.setStatus('connecting');
      this.navigateTo(authUrl.toString());
      return true;
    } catch (err) {
      this.setStatus('error', 'Could not start the Spotify sign-in.');
      return false;
    }
  }

  /**
   * The single navigation side effect, isolated so the authorize URL can be
   * inspected in tests without the page actually leaving.
   */
  navigateTo(url) {
    window.location.assign(url);
  }

  /* ---- step 5-7: read the callback and exchange the code ---- */

  hasCallbackParams() {
    const params = new URLSearchParams(window.location.search);
    return params.has('code') || params.has('error');
  }

  async handleRedirectCallback() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const returnedState = params.get('state');
    const authError = params.get('error');

    const expectedState = sessionStorage.getItem(STATE_KEY);
    const verifier = sessionStorage.getItem(VERIFIER_KEY);

    sessionStorage.removeItem(STATE_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    this.stripCallbackParams();

    if (authError) {
      // access_denied simply means the user said no — that is Demo Mode, not a fault.
      if (authError === 'access_denied') {
        this.setStatus('demo', 'Spotify access was declined. Still in Demo Mode.');
      } else {
        this.setStatus('error', 'Spotify turned down the sign-in request.');
      }
      return false;
    }

    if (!code) {
      this.setStatus('demo');
      return false;
    }

    // Step 3 of the brief: the state must round-trip untouched.
    if (!expectedState || returnedState !== expectedState) {
      this.setStatus('error', 'Sign-in could not be verified, so it was cancelled.');
      return false;
    }

    if (!verifier) {
      this.setStatus('error', 'Sign-in expired before it completed. Please try again.');
      return false;
    }

    this.setStatus('connecting');

    try {
      const tokens = await this.requestTokens({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri(),
        code_verifier: verifier
      });
      this.storeTokens(tokens);
      this.setStatus('connected');
      return true;
    } catch (err) {
      this.clearTokens();
      this.setStatus('error', 'Could not complete the Spotify connection.');
      return false;
    }
  }

  /** Step 12: leave no ?code=…&state=… behind in the address bar or history. */
  stripCallbackParams() {
    try {
      const url = new URL(window.location.href);
      ['code', 'state', 'error'].forEach((key) => url.searchParams.delete(key));
      const clean = url.pathname + (url.search === '?' ? '' : url.search) + url.hash;
      window.history.replaceState({}, document.title, clean || '/');
    } catch (e) {
      /* A tidy URL is cosmetic; never let it break the connection. */
    }
  }

  /* ---- token plumbing ---- */

  async requestTokens(extraParams) {
    const body = new URLSearchParams({ client_id: getClientId(), ...extraParams });

    const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });

    if (!res.ok) {
      throw new Error(`token_endpoint_${res.status}`);
    }

    return res.json();
  }

  /**
   * The single accessor every API call goes through. Refreshes transparently
   * when the token is within the safety margin of expiry, and collapses
   * concurrent callers onto one in-flight refresh.
   */
  async getAccessToken() {
    if (!this.tokens) throw new Error('not_connected');

    const expiringSoon = Date.now() > this.tokens.expires_at - TOKEN_REFRESH_MARGIN_MS;
    if (!expiringSoon) return this.tokens.access_token;

    if (!this.tokens.refresh_token) throw new Error('no_refresh_token');

    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshAccessToken().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  async refreshAccessToken() {
    const previous = this.tokens;
    const tokens = await this.requestTokens({
      grant_type: 'refresh_token',
      refresh_token: previous.refresh_token
    });

    // Spotify may or may not hand back a new refresh token; keep the old one if not.
    this.storeTokens({ refresh_token: previous.refresh_token, ...tokens });
    return this.tokens.access_token;
  }

  /** Forces the next request to refresh — used when the API answers 401. */
  invalidateAccessToken() {
    if (this.tokens) this.tokens.expires_at = 0;
  }

  storeTokens(raw) {
    const expiresInMs = (Number(raw.expires_in) || 3600) * 1000;
    this.tokens = {
      access_token: raw.access_token,
      refresh_token: raw.refresh_token || (this.tokens && this.tokens.refresh_token) || null,
      expires_at: Date.now() + expiresInMs,
      scope: raw.scope || (this.tokens && this.tokens.scope) || SPOTIFY_SCOPES.join(' ')
    };
    try {
      localStorage.setItem(TOKEN_KEY, JSON.stringify(this.tokens));
    } catch (e) {
      /* Private browsing: the session simply will not survive a reload. */
    }
  }

  readStoredTokens() {
    try {
      const raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.access_token) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  clearTokens() {
    this.tokens = null;
    this.profile = null;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (e) {
      /* nothing to clean up */
    }
  }

  /* ---- step 11: disconnect ---- */

  logout(message = '') {
    this.clearTokens();
    this.setStatus('demo', message);
  }

  /* ---- state broadcasting ---- */

  setProfile(profile) {
    this.profile = profile;
    this.emit();
  }

  setStatus(status, message = '') {
    this.status = status;
    this.lastMessage = message;
    this.emit();
  }

  emit() {
    document.dispatchEvent(new CustomEvent('moodsync:authchange', {
      detail: {
        status: this.status,
        message: this.lastMessage,
        profile: this.profile,
        configured: this.isConfigured()
      }
    }));
  }
}

export const spotifyAuth = new SpotifyAuth();
