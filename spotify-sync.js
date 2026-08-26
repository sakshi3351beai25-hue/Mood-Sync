/**
 * Mood Sync — Live Playback Sync
 * ==============================
 * Bridges the Spotify API to the existing player. Responsibilities:
 *
 *   • one — and only one — timer for the whole Spotify integration
 *   • network poll every SYNC_POLL_EVERY_TICKS ticks, local interpolation between
 *   • acts as the player's "remote", so transport buttons drive real playback
 *   • owns the connection status the UI renders
 *
 * Efficiency notes: polling stops while the tab is hidden and resumes with an
 * immediate refresh; a paused player polls at a quarter of the rate; and
 * after any control action a single short-delay poll confirms the result
 * rather than a burst of retries.
 */

import {
  SYNC_TICK_MS,
  SYNC_POLL_EVERY_TICKS
} from './spotify-config.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi, SpotifyError } from './spotify-api.js';
import {
  spotifyPlaybackToState,
  spotifyTrackToMoodSyncTrack,
  spotifyProfileToMoodSync,
  applyMood
} from './spotify-adapter.js';
import { player, SOURCE } from './player.js';

/** UI-facing connection states, matching the states named in the brief. */
export const SYNC_STATE = {
  DEMO: 'demo',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  SYNCING: 'syncing',
  IDLE: 'idle',       // connected, but nothing is playing anywhere
  ERROR: 'error'
};

class SpotifySync {
  constructor() {
    this.ticker = null;
    this.tickCount = 0;
    this.state = SYNC_STATE.DEMO;
    this.message = '';
    this.profile = null;
    this.device = null;
    this.currentTrack = null;
    this.lastTrackId = null;
    this.pollInFlight = false;
    this.consecutiveFailures = 0;
    this.pendingConfirm = null;
    /** Genre lookups per artist id, so mood estimates cost at most one call. */
    this.genreCache = new Map();
  }

  /* ==================================================================
     LIFECYCLE
     ================================================================== */

  async start() {
    player.setRemote(this);
    player.setSource(SOURCE.SPOTIFY);

    this.setState(SYNC_STATE.SYNCING);
    await this.loadProfile();
    await this.poll();

    this.stopTicker();
    this.tickCount = 0;
    this.ticker = setInterval(() => this.tick(), SYNC_TICK_MS);

    if (!this.visibilityBound) {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this.isActive()) this.poll();
      });
      this.visibilityBound = true;
    }
  }

  stop() {
    this.stopTicker();
    this.clearPendingConfirm();
    this.profile = null;
    this.device = null;
    this.currentTrack = null;
    this.lastTrackId = null;
    this.consecutiveFailures = 0;
    player.setRemote(null);
    player.setSource(SOURCE.DEMO);
    this.setState(SYNC_STATE.DEMO);
  }

  stopTicker() {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  clearPendingConfirm() {
    if (this.pendingConfirm) {
      clearTimeout(this.pendingConfirm);
      this.pendingConfirm = null;
    }
  }

  isActive() {
    return Boolean(this.ticker);
  }

  /* ==================================================================
     THE SINGLE TIMER
     ================================================================== */

  tick() {
    this.tickCount += 1;

    // Keep the progress bar and tonearm moving smoothly between polls.
    player.advanceRemoteClock(1);

    if (document.hidden) return;

    // A paused player changes rarely, so ease off the network.
    const interval = player.isPlaying ? SYNC_POLL_EVERY_TICKS : SYNC_POLL_EVERY_TICKS * 4;
    // After repeated failures, back off further instead of retrying every 5s.
    const backoff = Math.min(this.consecutiveFailures, 4) * SYNC_POLL_EVERY_TICKS;

    if (this.tickCount % (interval + backoff) === 0) {
      this.poll();
    }
  }

  /** One short confirmation poll after a control action lands. */
  scheduleConfirm(delay = 400) {
    this.clearPendingConfirm();
    this.pendingConfirm = setTimeout(() => {
      this.pendingConfirm = null;
      this.poll();
    }, delay);
  }

  /* ==================================================================
     POLLING
     ================================================================== */

  async poll() {
    if (this.pollInFlight || !spotifyAuth.isConnected()) return;
    this.pollInFlight = true;

    try {
      const raw = await spotifyApi.getPlaybackState();
      const state = spotifyPlaybackToState(raw);
      this.consecutiveFailures = 0;

      if (!state.hasPlayback) {
        // Connected and healthy — there is simply nothing playing.
        this.currentTrack = null;
        this.lastTrackId = null;
        this.device = state.device || null;
        player.applyRemoteState(
          { hasPlayback: false, isPlaying: false, positionMs: 0, durationMs: 0, device: state.device },
          null
        );
        this.setState(SYNC_STATE.IDLE);
        return;
      }

      if (state.isEpisode) {
        // Podcasts have no place on a turntable; report it plainly.
        this.setState(SYNC_STATE.IDLE, 'A podcast episode is playing on Spotify.');
        player.applyRemoteState({ ...state, hasPlayback: false, isPlaying: false }, null);
        return;
      }

      await this.applyTrack(state);
      this.device = state.device;
      this.setState(SYNC_STATE.CONNECTED);
    } catch (err) {
      this.handleError(err);
    } finally {
      this.pollInFlight = false;
    }
  }

  /** Adapts the raw track, fetching genres only when they can change the mood. */
  async applyTrack(state) {
    const raw = state.rawTrack;
    if (!raw) return;

    const sameTrack = this.currentTrack && this.currentTrack.spotifyId === raw.id;

    if (sameTrack) {
      player.applyRemoteState(state, this.currentTrack);
      return;
    }

    const track = spotifyTrackToMoodSyncTrack(raw, {
      liked: false,
      genres: this.cachedGenresFor(raw)
    });

    this.currentTrack = track;
    this.lastTrackId = track.id;
    player.applyRemoteState(state, track);

    // These two enrich the track after it is already on screen, so the
    // turntable never waits on the network.
    this.hydrateLikedState(track);
    this.hydrateGenres(raw, track);
  }

  async hydrateLikedState(track) {
    if (!spotifyAuth.hasScope('user-library-read')) return;
    try {
      const [saved] = await spotifyApi.libraryContains([track.uri]);
      if (this.currentTrack && this.currentTrack.id === track.id) {
        this.currentTrack.liked = Boolean(saved);
        document.dispatchEvent(new CustomEvent('moodsync:likechange', {
          detail: { trackId: track.id, liked: Boolean(saved), track: this.currentTrack, silent: true }
        }));
      }
    } catch (err) {
      /* Liked state is a nicety; never surface a failure for it. */
    }
  }

  cachedGenresFor(rawTrack) {
    const artistId = rawTrack.artists && rawTrack.artists[0] && rawTrack.artists[0].id;
    return artistId && this.genreCache.has(artistId) ? this.genreCache.get(artistId) : [];
  }

  /**
   * Genres are the only genuine signal behind a Mood Sync Estimate, so they
   * are fetched once per artist and only when an estimate could actually use
   * them (a library match already has real values).
   */
  async hydrateGenres(rawTrack, track) {
    if (track.moodSource === 'library') return;
    const artistId = rawTrack.artists && rawTrack.artists[0] && rawTrack.artists[0].id;
    if (!artistId || this.genreCache.has(artistId)) return;

    try {
      const artist = await spotifyApi.getArtist(artistId);
      const genres = (artist && artist.genres) || [];
      this.genreCache.set(artistId, genres);

      if (this.currentTrack && this.currentTrack.id === track.id) {
        applyMood(this.currentTrack, genres);
        player.broadcastTrackChange();
      }
    } catch (err) {
      this.genreCache.set(artistId, []);
    }
  }

  /** Re-derives mood for the on-screen track, e.g. after the estimate toggle. */
  refreshCurrentMood() {
    if (!this.currentTrack) return;
    const artistId = this.currentTrack.artists && this.currentTrack.artists[0] && this.currentTrack.artists[0].id;
    const genres = artistId ? this.genreCache.get(artistId) || [] : [];
    applyMood(this.currentTrack, genres);
    player.broadcastTrackChange();
  }

  async loadProfile() {
    try {
      const me = await spotifyApi.getMe();
      this.profile = spotifyProfileToMoodSync(me);
      spotifyAuth.setProfile(this.profile);
    } catch (err) {
      // A missing profile is cosmetic — playback sync can still work.
      this.profile = null;
    }
  }

  /* ==================================================================
     ERRORS — always translated, never raw
     ================================================================== */

  handleError(err) {
    const kind = err instanceof SpotifyError ? err.kind : 'unknown';
    const friendly = err instanceof SpotifyError ? err.friendly : 'Something went wrong talking to Spotify.';

    if (kind === 'no-device') {
      this.consecutiveFailures = 0;
      this.setState(SYNC_STATE.IDLE);
      return;
    }

    if (kind === 'rate-limited') {
      // Not a fault; just wait it out without alarming the user.
      this.setState(SYNC_STATE.SYNCING, 'Easing off — Spotify asked us to slow down.');
      return;
    }

    if (kind === 'no-token' || kind === 'unauthorized') {
      this.stop();
      this.setState(SYNC_STATE.DEMO, 'Spotify session ended. Back in Demo Mode.');
      return;
    }

    this.consecutiveFailures += 1;
    this.setState(SYNC_STATE.ERROR, friendly);
  }

  /* ==================================================================
     REMOTE INTERFACE — what player.js calls
     ================================================================== */

  async command(run, { optimistic = null } = {}) {
    if (optimistic) optimistic();
    try {
      await run();
      this.scheduleConfirm();
      return true;
    } catch (err) {
      this.handleError(err);
      // Put the UI back in step with reality rather than leaving it guessing.
      this.scheduleConfirm(200);
      return false;
    }
  }

  togglePlay(isPlaying) {
    return isPlaying ? this.pause() : this.play();
  }

  play() {
    return this.command(() => spotifyApi.play());
  }

  pause() {
    return this.command(() => spotifyApi.pause());
  }

  next() {
    return this.command(() => spotifyApi.next());
  }

  previous() {
    return this.command(() => spotifyApi.previous());
  }

  seek(positionMs) {
    return this.command(() => spotifyApi.seek(positionMs));
  }

  setShuffle(on) {
    return this.command(() => spotifyApi.setShuffle(on));
  }

  setRepeat(mode) {
    return this.command(() => spotifyApi.setRepeat(mode));
  }

  setVolume(percent) {
    if (this.device && this.device.supportsVolume === false) {
      this.setState(this.state, 'This Spotify device does not accept volume changes.');
      return Promise.resolve(false);
    }
    // Volume slides fire continuously; skip the confirmation poll for them.
    return spotifyApi.setVolume(percent).catch((err) => this.handleError(err));
  }

  /* ==================================================================
     STATE BROADCAST
     ================================================================== */

  setState(state, message = '') {
    this.state = state;
    this.message = message;
    document.dispatchEvent(new CustomEvent('moodsync:syncstate', {
      detail: {
        state,
        message,
        profile: this.profile,
        device: this.device,
        track: this.currentTrack
      }
    }));
  }
}

export const spotifySync = new SpotifySync();
