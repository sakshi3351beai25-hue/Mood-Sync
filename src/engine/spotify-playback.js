/**
 * Mood Sync — Spotify as a playback output
 * Wraps Spotify's Web Playback SDK so the player can treat it like the demo synthesizer:
 * playTrack / pause / seek / setVolume. Mood Sync becomes a Spotify device named "Mood Sync".
 * Needs Spotify Premium and a browser that can play protected audio.
 */

import { getAccessToken, SpotifyError } from './spotify-auth.js';
import { spotifyApi } from './api.js';

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
let sdkPromise = null;

function loadSdk() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    if (window.Spotify) return resolve(window.Spotify);
    window.onSpotifyWebPlaybackSDKReady = () => resolve(window.Spotify);
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => reject(new SpotifyError('sdk', 'Couldn’t load Spotify’s player. Check your connection or any content blocker.'));
    document.head.appendChild(script);
    setTimeout(() => reject(new SpotifyError('sdk', 'Spotify’s player took too long to load. Try again.')), 15000);
  });
  sdkPromise.catch(() => { sdkPromise = null; });
  return sdkPromise;
}

const SDK_ERRORS = {
  initialization_error: 'This browser can’t play Spotify audio (it needs protected-media support). Try Chrome, Edge, Firefox or Safari.',
  authentication_error: 'Spotify rejected the sign-in for playback. Disconnect and connect again.',
  account_error: 'Playing in the page needs Spotify Premium. Your library and moods still show.',
  playback_error: 'Spotify couldn’t play that track. Try another record.'
};

class SpotifyOutput {
  constructor() {
    this.player = null;
    this.deviceId = null;
    this.readyPromise = null;
  }

  get isReady() {
    return Boolean(this.deviceId);
  }

  connect(volume = 0.8) {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = (async () => {
      const Spotify = await loadSdk();
      this.player = new Spotify.Player({
        name: 'Mood Sync',
        volume,
        getOAuthToken: (cb) => { getAccessToken().then((token) => cb(token || '')); }
      });

      const ready = new Promise((resolve, reject) => {
        this.player.addListener('ready', ({ device_id: id }) => { this.deviceId = id; resolve(id); });
        this.player.addListener('not_ready', () => { this.deviceId = null; });
        Object.keys(SDK_ERRORS).forEach((event) => {
          this.player.addListener(event, ({ message }) => {
            const error = new SpotifyError(event, SDK_ERRORS[event]);
            error.detail = message;
            if (!this.deviceId) reject(error);
            document.dispatchEvent(new CustomEvent('moodsync:playback-error', { detail: { message: error.message, code: event } }));
          });
        });
        setTimeout(() => reject(new SpotifyError('timeout', 'Spotify’s player didn’t start. Try connecting again.')), 15000);
      });
      // The SDK can fail before connect() settles; the caller still receives this rejection
      // below, so don't let the browser report it as unhandled in the meantime
      ready.catch(() => {});

      const connected = await this.player.connect();
      if (!connected) throw new SpotifyError('connect', 'Spotify’s player couldn’t start in this browser.');
      return ready;
    })();
    this.readyPromise.catch(() => { this.readyPromise = null; });
    return this.readyPromise;
  }

  async playTrack(track, positionSec = 0) {
    await this.connect();
    // Browsers only allow audio after a gesture; the play click that got us here counts
    if (this.player.activateElement) await this.player.activateElement();
    await spotifyApi.play(this.deviceId, track.uri, positionSec * 1000);
  }

  pause() {
    if (this.player) this.player.pause().catch(() => {});
  }

  seek(seconds) {
    if (this.player) this.player.seek(Math.round(seconds * 1000)).catch(() => {});
  }

  setVolume(volume) {
    if (this.player) this.player.setVolume(volume).catch(() => {});
  }

  disconnect() {
    if (this.player) this.player.disconnect();
    this.player = null;
    this.deviceId = null;
    this.readyPromise = null;
  }
}

export const spotifyOutput = new SpotifyOutput();
