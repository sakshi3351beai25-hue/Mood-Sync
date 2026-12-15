/**
 * Mood Sync — Core Playback Controller
 * Manages playback state, timer intervals, next/prev navigation, seeking, and custom events.
 * Sound goes to one of two outputs: the demo synthesizer, or Spotify's Web Playback SDK for
 * records from the listener's Spotify library. The player's own clock drives the deck either way.
 */

import { audioEngine } from './audio.js';
import { library } from './library.js';
import { spotifyOutput } from './spotify-playback.js';

// The demo records' output: composed as they play, plus vinyl crackle
const synthOutput = {
  playTrack: (track, position) => audioEngine.playTrack(track, position),
  pause: () => audioEngine.pause(),
  seek: (seconds) => audioEngine.seek(seconds),
  setVolume: (volume) => audioEngine.setVolume(volume)
};

class PlayerController {
  constructor() {
    this.currentTrackIndex = 0;
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = library.tracks[0].duration;
    this.activeOutput = null;
    this.isShuffle = false;
    this.repeatMode = 'all'; // 'off', 'all', 'one'
    this.volume = 0.8;
    this.timer = null;
    this.nextProvider = null; // queue.js supplies "Up next"
    this.backStack = [];      // indexes of records left behind, so Previous retraces what played
  }

  setNextProvider(fn) {
    this.nextProvider = fn;
  }

  get tracks() {
    return library.tracks;
  }

  get currentTrack() {
    return this.tracks[this.currentTrackIndex];
  }

  outputFor(track) {
    return track && track.source === 'spotify' ? spotifyOutput : synthOutput;
  }

  // Start (or resume) sound for the current record at the clock's position
  startOutput() {
    const output = this.outputFor(this.currentTrack);
    if (this.activeOutput && this.activeOutput !== output) this.activeOutput.pause();
    this.activeOutput = output;
    Promise.resolve()
      .then(() => output.playTrack(this.currentTrack, this.currentTime))
      .catch((err) => {
        this.pause();
        document.dispatchEvent(new CustomEvent('moodsync:playback-error', {
          detail: { message: err.message || 'That record couldn’t play.', code: err.code }
        }));
      });
  }

  // A new library (demo ↔ Spotify) puts its first record on the platter, paused
  resetForLibrary() {
    this.currentTrackIndex = 0;
    this.resetOnPlatter();
  }

  resetOnPlatter() {
    this.pause();
    this.backStack = [];
    this.lastLoadedIndex = this.currentTrackIndex;
    this.currentTime = 0;
    this.duration = this.currentTrack.duration;
    this.broadcastTrackChange();
    this.broadcastTimeUpdate();
  }

  init() {
    this.lastLoadedIndex = this.currentTrackIndex;
    this.duration = this.currentTrack.duration;
    this.broadcastTrackChange();
    this.broadcastTimeUpdate();
  }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.startOutput();
    this.startTimer();
    this.broadcastPlayState();
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    (this.activeOutput || this.outputFor(this.currentTrack)).pause();
    this.stopTimer();
    this.broadcastPlayState();
  }

  togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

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
      this.startOutput();
    } else if (this.repeatMode === 'all') {
      this.next();
    } else {
      // Repeat off: Up next runs dry once every record has had its turn, and the deck stops
      const queued = this.nextProvider ? this.nextProvider() : null;
      if (queued) {
        this.loadTrackById(queued.id, true);
        return;
      }
      this.pause();
      this.currentTime = 0;
      this.broadcastTimeUpdate();
      document.dispatchEvent(new CustomEvent('moodsync:runend'));
    }
  }

  seekToRatio(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    this.currentTime = Math.floor(clamped * this.duration);
    this.broadcastTimeUpdate();
    if (this.isPlaying) this.outputFor(this.currentTrack).seek(this.currentTime);
  }

  seekToSeconds(seconds) {
    this.currentTime = Math.max(0, Math.min(this.duration, seconds));
    this.broadcastTimeUpdate();
    if (this.isPlaying) this.outputFor(this.currentTrack).seek(this.currentTime);
  }

  next() {
    const queued = this.nextProvider ? this.nextProvider() : null;
    const queuedIndex = queued ? this.tracks.findIndex(t => t.id === queued.id) : -1;
    if (queuedIndex !== -1) {
      this.currentTrackIndex = queuedIndex;
    } else if (this.isShuffle) {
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
    // Like a deck: past the first few seconds, Previous returns the needle to the lead-in
    if (this.currentTime > 4) {
      this.currentTime = 0;
      this.broadcastTimeUpdate();
      return;
    }
    // Next follows Up next, so Previous follows the records actually played
    if (this.backStack.length > 0) {
      this.currentTrackIndex = this.backStack.pop();
    } else {
      this.currentTrackIndex = (this.currentTrackIndex - 1 + this.tracks.length) % this.tracks.length;
    }
    this.loadCurrentTrack(this.isPlaying, { goingBack: true });
  }

  loadTrackById(id, shouldPlay = true) {
    const idx = this.tracks.findIndex(t => String(t.id) === String(id));
    if (idx !== -1) {
      this.currentTrackIndex = idx;
      this.loadCurrentTrack(shouldPlay);
    }
  }

  // Last visit's record goes back on the platter, paused, with no history behind it
  restoreTrack(id) {
    const idx = this.tracks.findIndex(t => t.id === id);
    if (idx === -1) return;
    this.currentTrackIndex = idx;
    this.resetOnPlatter();
  }

  loadCurrentTrack(shouldPlay = true, { goingBack = false } = {}) {
    if (!goingBack && this.lastLoadedIndex !== undefined && this.lastLoadedIndex !== this.currentTrackIndex) {
      this.backStack = [...this.backStack, this.lastLoadedIndex].slice(-50);
    }
    this.lastLoadedIndex = this.currentTrackIndex;
    this.currentTime = 0;
    this.duration = this.currentTrack.duration;
    this.broadcastTrackChange();
    this.broadcastTimeUpdate();

    if (shouldPlay) {
      this.isPlaying = true;
      this.startOutput();
      this.startTimer();
      this.broadcastPlayState();
    } else {
      this.pause();
    }
  }

  toggleLike(trackId = null) {
    const target = trackId ? this.tracks.find(t => t.id === trackId) : this.currentTrack;
    if (target) {
      target.liked = !target.liked;
      document.dispatchEvent(new CustomEvent('moodsync:likechange', {
        detail: { trackId: target.id, liked: target.liked, track: target }
      }));
    }
  }

  toggleShuffle() {
    this.isShuffle = !this.isShuffle;
    this.broadcastModeChange('shuffle');
    return this.isShuffle;
  }

  toggleRepeat() {
    if (this.repeatMode === 'all') this.repeatMode = 'one';
    else if (this.repeatMode === 'one') this.repeatMode = 'off';
    else this.repeatMode = 'all';
    this.broadcastModeChange('repeat');
    return this.repeatMode;
  }

  setVolume(val) {
    this.volume = val;
    synthOutput.setVolume(val);
    spotifyOutput.setVolume(val);
  }

  // Format seconds to mm:ss
  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  broadcastTrackChange() {
    document.dispatchEvent(new CustomEvent('moodsync:trackchange', {
      detail: { track: this.currentTrack, index: this.currentTrackIndex }
    }));
  }

  broadcastModeChange(mode) {
    document.dispatchEvent(new CustomEvent('moodsync:modechange', { detail: { mode } }));
  }

  broadcastPlayState() {
    document.dispatchEvent(new CustomEvent('moodsync:playstate', {
      detail: { isPlaying: this.isPlaying }
    }));
  }

  broadcastTimeUpdate() {
    const progressPercent = (this.currentTime / this.duration) * 100;
    document.dispatchEvent(new CustomEvent('moodsync:timeupdate', {
      detail: {
        currentTime: this.currentTime,
        duration: this.duration,
        progressPercent: isNaN(progressPercent) ? 0 : progressPercent,
        formattedCurrent: this.formatTime(this.currentTime),
        formattedDuration: this.formatTime(this.duration)
      }
    }));
  }
}

export const player = new PlayerController();

// Registered at module load, before any view: the player moves to the new library's first
// record before the queue, shelf and map redraw from it
document.addEventListener('moodsync:library', () => player.resetForLibrary());
// Spotify can fail mid-record (account, network, device): the deck stops and shows Standby
// rather than spinning over silence
document.addEventListener('moodsync:playback-error', () => player.pause());
