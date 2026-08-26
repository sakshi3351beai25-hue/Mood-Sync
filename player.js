/**
 * Mood Sync — Core Playback Controller
 * ====================================
 * One player, two sources of truth:
 *
 *   DEMO MODE        → the local Web Audio engine and the built-in track list
 *   SPOTIFY CONNECTED → the user's real Spotify playback, mirrored here
 *
 * Everything downstream still listens to the same four events
 * (trackchange / playstate / timeupdate / likechange), so the turntable, mood
 * engine, mini-player and overlays never needed to learn about Spotify.
 *
 * The player never talks to the network itself. When a remote source is
 * attached via setRemote(), transport actions are forwarded to it and the
 * resulting state comes back through applyRemoteState().
 */

import { TRACKS } from './data.js';
import { audioEngine } from './audio.js';

export const SOURCE = { DEMO: 'demo', SPOTIFY: 'spotify' };

/** Stand-in so every consumer can rely on currentTrack being an object. */
const IDLE_TRACK = {
  id: 'spotify-idle',
  source: 'spotify',
  title: 'Nothing playing',
  artist: 'Open Spotify to start listening',
  album: '',
  year: null,
  artwork: null,
  duration: 0,
  liked: false,
  energy: null,
  valence: null,
  tempo: null,
  mood: null,
  description: '',
  moodSource: 'unavailable',
  moodSourceLabel: 'Mood analysis unavailable',
  accentColor: 'rgb(163, 163, 128)',
  isIdle: true
};

class PlayerController {
  constructor() {
    this.tracks = [...TRACKS];
    this.currentTrackIndex = 0;
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = this.tracks[0].duration;
    this.isShuffle = false;
    this.repeatMode = 'all'; // 'off', 'all', 'one'
    this.volume = 0.8;
    this.timer = null;

    /* ---- Spotify-connected state ---- */
    this.source = SOURCE.DEMO;
    this.remote = null;
    this.spotifyTrack = null;
    this.device = null;
    this.hasActivePlayback = false;
  }

  get currentTrack() {
    if (this.source === SOURCE.SPOTIFY) {
      return this.spotifyTrack || IDLE_TRACK;
    }
    return this.tracks[this.currentTrackIndex];
  }

  get isSpotify() {
    return this.source === SOURCE.SPOTIFY;
  }

  init() {
    this.duration = this.currentTrack.duration;
    this.broadcastTrackChange();
    this.broadcastTimeUpdate();
  }

  /* ==================================================================
     SOURCE SWITCHING
     ================================================================== */

  /** Attaches the Spotify sync layer. Keeps player.js free of any fetch(). */
  setRemote(remote) {
    this.remote = remote;
  }

  /**
   * Flips between Demo Mode and Spotify. Local synthesis is always stopped on
   * the way into Spotify so the two can never sound at once.
   */
  setSource(source) {
    if (this.source === source) return;

    this.stopTimer();

    if (source === SOURCE.SPOTIFY) {
      // Spotify becomes the source of truth; silence the local engine.
      audioEngine.pause();
      this.isPlaying = false;
      this.spotifyTrack = null;
      this.hasActivePlayback = false;
      this.currentTime = 0;
      this.duration = 0;
    } else {
      // Back to Demo Mode: resume the local library exactly where it was.
      this.spotifyTrack = null;
      this.device = null;
      this.hasActivePlayback = false;
      this.isPlaying = false;
      this.currentTime = 0;
      this.duration = this.tracks[this.currentTrackIndex].duration;
    }

    this.source = source;

    document.dispatchEvent(new CustomEvent('moodsync:sourcechange', {
      detail: { source, track: this.currentTrack }
    }));

    this.broadcastTrackChange();
    this.broadcastPlayState();
    this.broadcastTimeUpdate();
  }

  /**
   * Applies a snapshot from Spotify. Called by spotify-sync.js on every poll
   * and on every local interpolation tick.
   *
   * @param {object} state see spotifyPlaybackToState()
   * @param {object|null} track adapted Mood Sync track, or null when idle
   */
  applyRemoteState(state, track) {
    if (this.source !== SOURCE.SPOTIFY) return;

    const previousId = this.spotifyTrack ? this.spotifyTrack.id : null;
    const nextId = track ? track.id : null;
    const trackChanged = previousId !== nextId;
    const playStateChanged = this.isPlaying !== state.isPlaying;

    this.spotifyTrack = track;
    this.hasActivePlayback = Boolean(state.hasPlayback);
    this.isPlaying = Boolean(state.isPlaying);
    this.device = state.device || null;
    this.currentTime = Math.round((state.positionMs || 0) / 1000);
    this.duration = Math.round((state.durationMs || (track && track.durationMs) || 0) / 1000);

    if (typeof state.shuffle === 'boolean') this.isShuffle = state.shuffle;
    if (state.repeat) {
      // Spotify's vocabulary → Mood Sync's.
      this.repeatMode = state.repeat === 'context' ? 'all' : state.repeat === 'track' ? 'one' : 'off';
    }
    if (state.device && typeof state.device.volumePercent === 'number') {
      this.volume = state.device.volumePercent / 100;
    }

    if (trackChanged) this.broadcastTrackChange();
    if (playStateChanged || trackChanged) this.broadcastPlayState();
    this.broadcastTimeUpdate();
  }

  /** Local second-by-second advance between network polls. */
  advanceRemoteClock(seconds = 1) {
    if (this.source !== SOURCE.SPOTIFY || !this.isPlaying) return;
    if (!this.duration) return;
    this.currentTime = Math.min(this.duration, this.currentTime + seconds);
    this.broadcastTimeUpdate();
  }

  /* ==================================================================
     TRANSPORT — branches on source, identical surface either way
     ================================================================== */

  play() {
    if (this.isSpotify) {
      this.remote && this.remote.play();
      return;
    }
    if (this.isPlaying) return;
    this.isPlaying = true;
    audioEngine.playTrack(this.currentTrack);
    this.startTimer();
    this.broadcastPlayState();
  }

  pause() {
    if (this.isSpotify) {
      this.remote && this.remote.pause();
      return;
    }
    if (!this.isPlaying) return;
    this.isPlaying = false;
    audioEngine.pause();
    this.stopTimer();
    this.broadcastPlayState();
  }

  togglePlay() {
    if (this.isSpotify) {
      this.remote && this.remote.togglePlay(this.isPlaying);
      return;
    }
    if (this.isPlaying) this.pause();
    else this.play();
  }

  next() {
    if (this.isSpotify) {
      this.remote && this.remote.next();
      return;
    }
    if (this.isShuffle) {
      let randomIndex;
      do {
        randomIndex = Math.floor(Math.random() * this.tracks.length);
      } while (randomIndex === this.currentTrackIndex && this.tracks.length > 1);
      this.currentTrackIndex = randomIndex;
    } else {
      this.currentTrackIndex = (this.currentTrackIndex + 1) % this.tracks.length;
    }
    this.loadCurrentTrack(this.isPlaying);
  }

  prev() {
    if (this.isSpotify) {
      this.remote && this.remote.previous();
      return;
    }
    if (this.currentTime > 4) {
      this.currentTime = 0;
      this.broadcastTimeUpdate();
      return;
    }
    this.currentTrackIndex = (this.currentTrackIndex - 1 + this.tracks.length) % this.tracks.length;
    this.loadCurrentTrack(this.isPlaying);
  }

  seekToRatio(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (this.isSpotify) {
      if (!this.duration) return;
      const seconds = Math.floor(clamped * this.duration);
      this.currentTime = seconds;          // optimistic, so the UI feels instant
      this.broadcastTimeUpdate();
      this.remote && this.remote.seek(seconds * 1000);
      return;
    }
    this.currentTime = Math.floor(clamped * this.duration);
    this.broadcastTimeUpdate();
  }

  seekToSeconds(seconds) {
    if (this.isSpotify) {
      this.seekToRatio(this.duration ? seconds / this.duration : 0);
      return;
    }
    this.currentTime = Math.max(0, Math.min(this.duration, seconds));
    this.broadcastTimeUpdate();
  }

  toggleShuffle() {
    this.isShuffle = !this.isShuffle;
    if (this.isSpotify && this.remote) this.remote.setShuffle(this.isShuffle);
    return this.isShuffle;
  }

  toggleRepeat() {
    if (this.repeatMode === 'all') this.repeatMode = 'one';
    else if (this.repeatMode === 'one') this.repeatMode = 'off';
    else this.repeatMode = 'all';

    if (this.isSpotify && this.remote) {
      const spotifyMode = this.repeatMode === 'all' ? 'context' : this.repeatMode === 'one' ? 'track' : 'off';
      this.remote.setRepeat(spotifyMode);
    }
    return this.repeatMode;
  }

  setVolume(val) {
    this.volume = val;
    if (this.isSpotify) {
      this.remote && this.remote.setVolume(Math.round(val * 100));
      return;
    }
    audioEngine.setVolume(val);
  }

  /* ==================================================================
     DEMO-ONLY MECHANICS (untouched)
     ================================================================== */

  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => {
      if (this.currentTime >= this.duration) {
        this.handleTrackEnd();
      } else {
        this.currentTime += 1;
        this.broadcastTimeUpdate();
      }
    }, 1000);
  }

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  handleTrackEnd() {
    if (this.repeatMode === 'one') {
      this.currentTime = 0;
      this.broadcastTimeUpdate();
      audioEngine.playTrack(this.currentTrack);
    } else if (this.repeatMode === 'all' || this.currentTrackIndex < this.tracks.length - 1) {
      this.next();
    } else {
      this.pause();
      this.currentTime = 0;
      this.broadcastTimeUpdate();
    }
  }

  loadTrackById(id, shouldPlay = true) {
    const idx = this.tracks.findIndex((t) => t.id === Number(id));
    if (idx === -1) return;

    // Picking a local record while Spotify is connected is a deliberate
    // request for the demo experience, so hand control back to Demo Mode.
    if (this.isSpotify) {
      document.dispatchEvent(new CustomEvent('moodsync:demorequest', {
        detail: { trackId: Number(id) }
      }));
      return;
    }

    this.currentTrackIndex = idx;
    this.loadCurrentTrack(shouldPlay);
  }

  loadCurrentTrack(shouldPlay = true) {
    this.currentTime = 0;
    this.duration = this.currentTrack.duration;
    this.broadcastTrackChange();
    this.broadcastTimeUpdate();

    if (shouldPlay) {
      this.isPlaying = true;
      audioEngine.playTrack(this.currentTrack);
      this.startTimer();
      this.broadcastPlayState();
    } else {
      this.pause();
    }
  }

  /* ==================================================================
     LIKES
     ================================================================== */

  toggleLike(trackId = null) {
    const target = trackId
      ? this.tracks.find((t) => t.id === trackId) || this.currentTrack
      : this.currentTrack;

    if (!target || target.isIdle) return null;

    target.liked = !target.liked;
    document.dispatchEvent(new CustomEvent('moodsync:likechange', {
      detail: { trackId: target.id, liked: target.liked, track: target }
    }));
    return target;
  }

  /* ==================================================================
     BROADCAST
     ================================================================== */

  formatTime(seconds) {
    const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  broadcastTrackChange() {
    document.dispatchEvent(new CustomEvent('moodsync:trackchange', {
      detail: {
        track: this.currentTrack,
        index: this.currentTrackIndex,
        source: this.source
      }
    }));
  }

  broadcastPlayState() {
    document.dispatchEvent(new CustomEvent('moodsync:playstate', {
      detail: { isPlaying: this.isPlaying, source: this.source }
    }));
  }

  broadcastTimeUpdate() {
    const progressPercent = this.duration ? (this.currentTime / this.duration) * 100 : 0;
    document.dispatchEvent(new CustomEvent('moodsync:timeupdate', {
      detail: {
        currentTime: this.currentTime,
        duration: this.duration,
        progressPercent: Number.isFinite(progressPercent) ? progressPercent : 0,
        formattedCurrent: this.formatTime(this.currentTime),
        formattedDuration: this.formatTime(this.duration),
        source: this.source
      }
    }));
  }
}

export const player = new PlayerController();
