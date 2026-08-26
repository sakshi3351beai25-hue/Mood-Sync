/**
 * Mood Sync — Main Application Orchestrator & Lifecycle
 * =====================================================
 * Connects player, turntable, mood engine, queue, collection, artists,
 * history, search, focus mode, command palette, theme and the Spotify
 * connection into one app.
 *
 * Spotify enters through the existing systems, never beside them:
 *
 *     Spotify API → Spotify Adapter → Player State
 *                                        ↓
 *          existing Player UI → Turntable → Mood UI
 *
 * There is no OAuth logic in this file. Authentication lives in
 * spotify-auth.js, requests in spotify-api.js, translation in
 * spotify-adapter.js, and the live loop in spotify-sync.js.
 */

import { player } from './player.js';
import { turntable } from './turntable.js';
import { moodController } from './mood.js';
import { queueController } from './queue.js';
import { collectionController } from './collection.js';
import { artistsController } from './artists.js';
import { historyController } from './history.js';
import { searchController } from './search.js';
import { focusController } from './focus.js';
import { commandController } from './command.js';
import { themeController } from './theme.js';
import { storageManager } from './storage.js';

import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi } from './spotify-api.js';
import { spotifySync } from './spotify-sync.js';
import { connectionController } from './connection.js';
import { hasMoodData } from './spotify-adapter.js';

class App {
  constructor() {
    // Hero Controls
    this.btnPlayPause = document.getElementById('btnPlayPause');
    this.playIcon = document.getElementById('playIcon');
    this.pauseIcon = document.getElementById('pauseIcon');
    this.btnPrev = document.getElementById('btnPrevTrack');
    this.btnNext = document.getElementById('btnNextTrack');
    this.btnShuffle = document.getElementById('btnShuffle');
    this.btnRepeat = document.getElementById('btnRepeat');
    this.btnLike = document.getElementById('btnLikeTrack');
    this.likeHeartIcon = document.getElementById('likeHeartIcon');
    this.btnQueue = document.getElementById('btnToggleQueue');
    this.btnShare = document.getElementById('btnShareMood');

    // Hero Track Meta
    this.trackTitle = document.getElementById('trackTitle');
    this.trackArtist = document.getElementById('trackArtist');
    this.trackAlbum = document.getElementById('trackAlbum');
    this.trackTechMeta = document.getElementById('trackTechMeta');
    this.metaBpm = document.getElementById('metaBpm');
    this.metaEnergy = document.getElementById('metaEnergy');
    this.metaValence = document.getElementById('metaValence');
    this.timeElapsed = document.getElementById('timeElapsed');
    this.timeTotal = document.getElementById('timeTotal');
    this.scrubBarContainer = document.getElementById('scrubBarContainer');
    this.scrubBarFill = document.getElementById('scrubBarFill');
    this.scrubBarHandle = document.getElementById('scrubBarHandle');

    // Album artwork tile (Spotify artwork, shown whole and unmodified)
    this.albumTile = document.getElementById('albumArtTile');
    this.albumTileImg = document.getElementById('albumArtImage');
    this.albumTileLink = document.getElementById('albumArtLink');

    // Volume
    this.volumeSlider = document.getElementById('volumeSlider');
    this.btnMute = document.getElementById('btnMuteToggle');

    // Mini Player
    this.miniThumb = document.getElementById('miniThumb');
    this.miniThumbEmpty = document.getElementById('miniThumbEmpty');
    this.miniTitle = document.getElementById('miniTitle');
    this.miniArtist = document.getElementById('miniArtist');
    this.miniBtnPlay = document.getElementById('miniBtnPlay');
    this.miniPlayIcon = document.getElementById('miniPlayIcon');
    this.miniPauseIcon = document.getElementById('miniPauseIcon');
    this.miniBtnPrev = document.getElementById('miniBtnPrev');
    this.miniBtnNext = document.getElementById('miniBtnNext');
    this.miniBtnLike = document.getElementById('miniBtnLike');
    this.miniBtnQueue = document.getElementById('miniBtnQueue');
    this.miniScrubFill = document.getElementById('miniScrubFill');
    this.miniScrubBar = document.getElementById('miniScrubBar');

    // Modals
    this.shareModal = document.getElementById('shareModal');
    this.btnCloseShare = document.getElementById('btnCloseShare');
    this.btnNativeShare = document.getElementById('btnNativeShare');
    this.btnCopyShare = document.getElementById('btnCopyShareText');

    this.shortcutsModal = document.getElementById('shortcutsModal');
    this.btnShortcuts = document.getElementById('btnShortcutsHelp');
    this.btnCloseShortcuts = document.getElementById('btnCloseShortcuts');

    // Header utility menu
    this.btnUtility = document.getElementById('btnUtilityMenu');
    this.utilityMenu = document.getElementById('utilityMenu');
  }

  async init() {
    // 1. Restore persistent state
    storageManager.restoreLikedTracks();

    // 2. Initialize all subsystems
    player.init();
    turntable.init();
    moodController.init();
    queueController.init();
    collectionController.init();
    artistsController.init();
    historyController.init();
    searchController.init();
    focusController.init();
    commandController.init();
    themeController.init();
    connectionController.init();

    // 3. Bind UI handlers
    this.bindHeroControls();
    this.bindMiniPlayer();
    this.bindModals();
    this.bindUtilityMenu();
    this.bindGlobalShortcuts();
    this.bindScrollObservers();
    this.bindSpotifyBridges();

    // 4. Initial Track UI Sync
    this.syncTrackUI(player.currentTrack);

    // 5. Spotify last, so a slow or failing network never delays Demo Mode
    this.bootSpotify();
  }

  /* ==================================================================
     SPOTIFY BOOTSTRAP
     ================================================================== */

  async bootSpotify() {
    if (!spotifyAuth.isConfigured()) {
      spotifyAuth.setStatus('demo');
      return;
    }

    try {
      const connected = await spotifyAuth.init();
      if (connected) await spotifySync.start();
    } catch (err) {
      // Any failure here simply means Demo Mode, which is a complete app.
      spotifyAuth.logout('Could not restore your Spotify session. Demo Mode is active.');
    }
  }

  /**
   * Cross-module intents. Keeping them here means search, history and the
   * collection can ask for Spotify playback without importing the API.
   */
  bindSpotifyBridges() {
    document.addEventListener('moodsync:playspotifyuri', async (e) => {
      const { uri, track } = e.detail;
      if (!uri || !spotifyAuth.isConnected()) return;

      try {
        await spotifyApi.play({ uris: [uri] });
        spotifySync.scheduleConfirm(500);
      } catch (err) {
        if (err.kind === 'no-device') {
          queueController.showToast('No active Spotify device. Start playback in Spotify first.');
        } else {
          queueController.showToast(err.friendly || 'Spotify could not start that track.');
        }
        // Offer the queue as a fallback so the intent is not simply lost.
        if (err.kind === 'no-device' && track) {
          queueController.addUriToSpotifyQueue(uri, track.title);
        }
      }
    });

    // A local record was chosen while Spotify was connected.
    document.addEventListener('moodsync:demorequest', (e) => {
      spotifySync.stop();
      queueController.showToast('Switched to Demo Mode for the Mood Sync library.');
      player.loadTrackById(e.detail.trackId, true);
    });
  }

  /* ==================================================================
     HERO CONTROLS
     ================================================================== */

  bindHeroControls() {
    if (this.btnPlayPause) this.btnPlayPause.addEventListener('click', () => player.togglePlay());
    if (this.btnPrev) this.btnPrev.addEventListener('click', () => player.prev());
    if (this.btnNext) this.btnNext.addEventListener('click', () => player.next());

    if (this.btnShuffle) {
      this.btnShuffle.addEventListener('click', () => {
        const isShuffle = player.toggleShuffle();
        this.btnShuffle.classList.toggle('active', isShuffle);
        this.btnShuffle.setAttribute('aria-pressed', String(isShuffle));
      });
    }

    if (this.btnRepeat) {
      this.btnRepeat.addEventListener('click', () => {
        const mode = player.toggleRepeat();
        this.btnRepeat.classList.toggle('active', mode !== 'off');
        this.btnRepeat.setAttribute('aria-pressed', String(mode !== 'off'));
        this.btnRepeat.title = `Repeat: ${mode.toUpperCase()}`;
      });
    }

    if (this.btnLike) this.btnLike.addEventListener('click', () => this.handleLike());
    if (this.btnQueue) this.btnQueue.addEventListener('click', () => queueController.open());
    if (this.btnShare) this.btnShare.addEventListener('click', () => this.openShareModal());

    this.bindScrubber();
    this.bindVolume();

    document.addEventListener('moodsync:trackchange', (e) => this.syncTrackUI(e.detail.track));
    document.addEventListener('moodsync:playstate', (e) => this.syncPlayState(e.detail.isPlaying));
    document.addEventListener('moodsync:timeupdate', (e) => this.syncTime(e.detail));
    document.addEventListener('moodsync:likechange', (e) => this.syncLike(e.detail.liked));
    document.addEventListener('moodsync:sourcechange', (e) => this.syncSourceUI(e.detail.source));
  }

  bindScrubber() {
    if (!this.scrubBarContainer) return;
    let isScrubbing = false;

    const handleScrub = (e) => {
      const rect = this.scrubBarContainer.getBoundingClientRect();
      const clientX = e.clientX || (e.touches && e.touches[0].clientX);
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      player.seekToRatio(ratio);
    };

    this.scrubBarContainer.addEventListener('pointerdown', (e) => {
      if (!player.duration) return;
      isScrubbing = true;
      handleScrub(e);
      this.scrubBarContainer.setPointerCapture(e.pointerId);
    });
    this.scrubBarContainer.addEventListener('pointermove', (e) => {
      if (isScrubbing) handleScrub(e);
    });
    this.scrubBarContainer.addEventListener('pointerup', () => {
      isScrubbing = false;
    });

    this.scrubBarContainer.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 30 : 5;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        player.seekToSeconds(player.currentTime + step);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        player.seekToSeconds(player.currentTime - step);
      }
    });
  }

  bindVolume() {
    if (this.volumeSlider) {
      this.volumeSlider.addEventListener('input', (e) => {
        player.setVolume(parseFloat(e.target.value));
      });
    }

    if (this.btnMute) {
      this.btnMute.addEventListener('click', () => {
        if (player.volume > 0) {
          this.previousVol = player.volume;
          player.setVolume(0);
          if (this.volumeSlider) this.volumeSlider.value = 0;
        } else {
          const restore = this.previousVol || 0.8;
          player.setVolume(restore);
          if (this.volumeSlider) this.volumeSlider.value = restore;
        }
      });
    }
  }

  /* ==================================================================
     LIKE — local always, Spotify library when connected
     ================================================================== */

  async handleLike() {
    const track = player.currentTrack;
    if (!track || track.isIdle) return;

    const updated = player.toggleLike();
    if (!updated) return;

    if (track.source === 'spotify' && track.uri) {
      if (!spotifyAuth.hasScope('user-library-modify')) {
        queueController.showToast('Mood Sync was not granted permission to save to your Spotify library.');
        return;
      }

      try {
        if (updated.liked) await spotifyApi.librarySave([track.uri]);
        else await spotifyApi.libraryRemove([track.uri]);

        queueController.showToast(updated.liked
          ? `Saved “${track.title}” to your Spotify library`
          : `Removed “${track.title}” from your Spotify library`);
        document.dispatchEvent(new CustomEvent('moodsync:librarychange'));
      } catch (err) {
        // Put the heart back — the save did not happen.
        updated.liked = !updated.liked;
        this.syncLike(updated.liked);
        queueController.showToast(err.friendly || 'Could not update your Spotify library.');
      }
      return;
    }

    storageManager.persistLikes();
  }

  /* ==================================================================
     MINI PLAYER
     ================================================================== */

  bindMiniPlayer() {
    if (this.miniBtnPlay) this.miniBtnPlay.addEventListener('click', () => player.togglePlay());
    if (this.miniBtnPrev) this.miniBtnPrev.addEventListener('click', () => player.prev());
    if (this.miniBtnNext) this.miniBtnNext.addEventListener('click', () => player.next());
    if (this.miniBtnLike) this.miniBtnLike.addEventListener('click', () => this.handleLike());
    if (this.miniBtnQueue) this.miniBtnQueue.addEventListener('click', () => queueController.open());

    if (this.miniScrubBar) {
      this.miniScrubBar.addEventListener('click', (e) => {
        if (!player.duration) return;
        const rect = this.miniScrubBar.getBoundingClientRect();
        player.seekToRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
      });
    }
  }

  /* ==================================================================
     HEADER UTILITY MENU — keeps low-priority actions out of the way
     ================================================================== */

  bindUtilityMenu() {
    if (!this.btnUtility || !this.utilityMenu) return;

    const close = () => {
      this.utilityMenu.classList.remove('is-open');
      this.btnUtility.setAttribute('aria-expanded', 'false');
    };

    this.btnUtility.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = this.utilityMenu.classList.toggle('is-open');
      this.btnUtility.setAttribute('aria-expanded', String(open));
    });

    // Every item in the menu is an action; close behind it.
    this.utilityMenu.addEventListener('click', (e) => {
      if (e.target.closest('button')) close();
    });

    document.addEventListener('click', (e) => {
      if (!this.utilityMenu.contains(e.target) && e.target !== this.btnUtility) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  /* ==================================================================
     MODALS
     ================================================================== */

  bindModals() {
    if (this.btnCloseShare) this.btnCloseShare.addEventListener('click', () => this.closeShareModal());

    if (this.shareModal) {
      this.shareModal.addEventListener('click', (e) => {
        if (e.target === this.shareModal) this.closeShareModal();
      });
    }

    if (this.btnNativeShare) this.btnNativeShare.addEventListener('click', () => this.handleNativeShare());
    if (this.btnCopyShare) this.btnCopyShare.addEventListener('click', () => this.handleCopyShare());

    if (this.btnShortcuts) {
      this.btnShortcuts.addEventListener('click', () => {
        if (this.shortcutsModal) this.shortcutsModal.classList.add('is-active');
      });
    }
    if (this.btnCloseShortcuts) {
      this.btnCloseShortcuts.addEventListener('click', () => {
        if (this.shortcutsModal) this.shortcutsModal.classList.remove('is-active');
      });
    }
    if (this.shortcutsModal) {
      this.shortcutsModal.addEventListener('click', (e) => {
        if (e.target === this.shortcutsModal) this.shortcutsModal.classList.remove('is-active');
      });
    }

    // One Escape handler for every overlay in the app.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.modal-overlay.is-active').forEach((m) => m.classList.remove('is-active'));
      const focus = document.getElementById('focusOverlay');
      if (focus && focus.classList.contains('is-active')) focusController.close();
    });
  }

  openShareModal() {
    const track = player.currentTrack;
    if (!this.shareModal || !track || track.isIdle) return;

    const known = hasMoodData(track);
    const dash = '—';

    document.getElementById('shareCardMood').textContent = known ? track.mood : 'Mood n/a';
    document.getElementById('shareTrackTitle').textContent = track.title;
    document.getElementById('shareTrackArtist').textContent = track.artist;
    document.getElementById('shareEnergy').textContent = known ? `${track.energy}%` : dash;
    document.getElementById('shareValence').textContent = known ? `${track.valence}%` : dash;
    document.getElementById('shareTempo').textContent = track.tempo ? `${track.tempo} BPM` : dash;

    const art = document.getElementById('shareArtworkImg');
    const artEmpty = document.getElementById('shareArtworkEmpty');
    if (track.artwork) {
      art.src = track.artwork;
      art.alt = track.artworkAlt || `${track.album || track.title} artwork`;
      art.hidden = false;
      if (artEmpty) artEmpty.hidden = true;
    } else {
      art.hidden = true;
      art.removeAttribute('src');
      if (artEmpty) artEmpty.hidden = false;
    }

    const note = document.getElementById('shareMoodSourceNote');
    if (note) {
      if (track.source === 'spotify' && track.moodSourceLabel) {
        note.hidden = false;
        note.textContent = track.moodSourceLabel;
      } else {
        note.hidden = true;
      }
    }

    this.shareModal.classList.add('is-active');
  }

  closeShareModal() {
    if (this.shareModal) this.shareModal.classList.remove('is-active');
  }

  shareText() {
    const track = player.currentTrack;
    const moodLine = hasMoodData(track)
      ? `Mood: ${track.mood} | Energy: ${track.energy}% | Valence: ${track.valence}%`
      : 'Mood analysis unavailable for this track.';
    return `Mood Sync • Now Playing: "${track.title}" by ${track.artist}\n${moodLine}\nSee the mood behind your music.`;
  }

  async handleNativeShare() {
    const track = player.currentTrack;
    const shareData = {
      title: `${track.title} — Mood Sync`,
      text: this.shareText(),
      url: window.location.href
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        if (err.name !== 'AbortError') this.handleCopyShare();
      }
    } else {
      this.handleCopyShare();
    }
  }

  handleCopyShare() {
    navigator.clipboard.writeText(this.shareText())
      .then(() => {
        queueController.showToast('Copied mood summary to clipboard');
        this.closeShareModal();
      })
      .catch(() => queueController.showToast('Could not copy to the clipboard.'));
  }

  /* ==================================================================
     KEYBOARD
     ================================================================== */

  bindGlobalShortcuts() {
    window.addEventListener('keydown', (e) => {
      const tag = e.target.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        commandController.open();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        player.togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        player.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        player.prev();
      } else if (e.key.toLowerCase() === 'l') {
        this.handleLike();
      } else if (e.key.toLowerCase() === 'q') {
        queueController.open();
      } else if (e.key.toLowerCase() === 'm') {
        searchController.open();
      } else if (e.key.toLowerCase() === 'f') {
        focusController.open();
      } else if (e.key === '?') {
        if (this.shortcutsModal) this.shortcutsModal.classList.toggle('is-active');
      }
    });
  }

  /* ==================================================================
     NAVIGATION & SECTION TRANSITIONS
     ================================================================== */

  /**
   * One throttled scroll pass drives both the nav highlight and the section
   * reveals. IntersectionObserver was tempting here, but its callbacks are
   * suspended while a document is hidden — a page opened in a background tab
   * would come back with its sections still invisible. A rAF-throttled pass
   * over a handful of elements is cheap and behaves the same everywhere.
   */
  bindScrollObservers() {
    this.spySections = Array.from(document.querySelectorAll('main section[id]'));
    this.navLinks = Array.from(document.querySelectorAll('.nav-link'));
    this.revealTargets = Array.from(document.querySelectorAll('[data-reveal]'));

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      this.revealTargets.forEach((el) => el.classList.add('is-revealed'));
      this.revealTargets = [];
    }

    // Throttled with a timer rather than rAF: rAF is suspended while the
    // document is hidden, and this pass must still be correct when it returns.
    let queued = false;
    const onScroll = () => {
      if (queued) return;
      queued = true;
      setTimeout(() => {
        queued = false;
        this.updateScrollState();
      }, 16);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    // Coming back to the tab re-runs the pass, since nothing ran while hidden.
    document.addEventListener('visibilitychange', () => this.updateScrollState());

    this.updateScrollState();
    // A second pass after layout settles (fonts, images, late renders).
    setTimeout(() => this.updateScrollState(), 400);
  }

  updateScrollState() {
    const viewportHeight = window.innerHeight;

    // Reveal anything that has entered the viewport, then stop tracking it.
    if (this.revealTargets.length) {
      this.revealTargets = this.revealTargets.filter((el) => {
        const box = el.getBoundingClientRect();
        const entered = box.top < viewportHeight - 60 && box.bottom > 0;
        if (entered) el.classList.add('is-revealed');
        return !entered;
      });
    }

    // Highlight the section occupying the middle of the screen.
    if (!this.spySections.length) return;
    const midpoint = viewportHeight * 0.45;
    let currentId = this.spySections[0].id;

    this.spySections.forEach((section) => {
      const box = section.getBoundingClientRect();
      if (box.top <= midpoint) currentId = section.id;
    });

    this.navLinks.forEach((link) => {
      const active = link.getAttribute('href') === `#${currentId}`;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  }

  /* ==================================================================
     UI SYNC
     ================================================================== */

  syncSourceUI(source) {
    document.body.dataset.playbackSource = source;
    // Volume is the user's own Spotify device volume when connected.
    if (this.volumeSlider) {
      this.volumeSlider.value = player.volume;
    }
  }

  syncTrackUI(track) {
    if (!track) return;

    if (this.trackTitle) this.trackTitle.textContent = track.title;
    if (this.trackArtist) this.trackArtist.textContent = track.artist;

    if (this.trackAlbum) {
      if (track.isIdle) {
        this.trackAlbum.textContent = '';
        this.trackAlbum.hidden = true;
      } else if (track.album) {
        this.trackAlbum.hidden = false;
        this.trackAlbum.innerHTML = `From the album <em>${track.album}</em>${track.year ? ` <span class="album-year">${track.year}</span>` : ''}`;
      } else {
        this.trackAlbum.hidden = true;
      }
    }

    this.syncTechMeta(track);
    this.syncAlbumTile(track);

    // Mini Player
    if (this.miniThumb) {
      if (track.artwork) {
        this.miniThumb.src = track.artwork;
        this.miniThumb.alt = track.artworkAlt || `${track.title} artwork`;
        this.miniThumb.hidden = false;
        this.miniThumb.classList.toggle('is-spotify-art', track.source === 'spotify');
        if (this.miniThumbEmpty) this.miniThumbEmpty.hidden = true;
      } else {
        this.miniThumb.hidden = true;
        this.miniThumb.removeAttribute('src');
        if (this.miniThumbEmpty) this.miniThumbEmpty.hidden = false;
      }
    }
    if (this.miniTitle) this.miniTitle.textContent = track.title;
    if (this.miniArtist) this.miniArtist.textContent = track.artist;

    this.syncLike(track.liked);
  }

  /** BPM / energy / valence: small technical metadata, monospace, tertiary. */
  syncTechMeta(track) {
    if (!this.trackTechMeta) return;

    if (track.isIdle) {
      this.trackTechMeta.hidden = true;
      return;
    }

    const dash = '—';
    this.trackTechMeta.hidden = false;
    if (this.metaBpm) this.metaBpm.textContent = track.tempo ? `${track.tempo} BPM` : dash;
    if (this.metaEnergy) this.metaEnergy.textContent = track.energy != null ? `${track.energy}% ENE` : dash;
    if (this.metaValence) this.metaValence.textContent = track.valence != null ? `${track.valence}% VAL` : dash;
    this.trackTechMeta.classList.toggle('is-unknown', !hasMoodData(track));
  }

  /**
   * Spotify artwork is displayed here in full — square, uncropped and
   * unmodified — with a link back to the track on Spotify.
   */
  syncAlbumTile(track) {
    if (!this.albumTile) return;

    const show = track.source === 'spotify' && Boolean(track.artworkLarge || track.artwork);
    this.albumTile.hidden = !show;
    if (!show) return;

    if (this.albumTileImg) {
      this.albumTileImg.src = track.artworkLarge || track.artwork;
      this.albumTileImg.alt = track.artworkAlt || `${track.album || track.title} artwork`;
    }
    if (this.albumTileLink) {
      this.albumTileLink.href = track.externalUrl || track.albumUrl || 'https://open.spotify.com';
    }
  }

  syncPlayState(isPlaying) {
    if (this.playIcon && this.pauseIcon) {
      this.playIcon.style.display = isPlaying ? 'none' : 'block';
      this.pauseIcon.style.display = isPlaying ? 'block' : 'none';
    }
    if (this.btnPlayPause) {
      this.btnPlayPause.setAttribute('aria-label', isPlaying ? 'Pause (Spacebar)' : 'Play (Spacebar)');
    }

    if (this.miniPlayIcon && this.miniPauseIcon) {
      this.miniPlayIcon.style.display = isPlaying ? 'none' : 'block';
      this.miniPauseIcon.style.display = isPlaying ? 'block' : 'none';
    }

    const pulse = document.getElementById('playbackPulse');
    const statusText = document.getElementById('playbackStatusText');
    if (pulse) pulse.style.animationPlayState = isPlaying ? 'running' : 'paused';

    if (statusText) {
      if (player.isSpotify) {
        statusText.textContent = isPlaying ? 'Playing on Spotify' : 'Paused on Spotify';
      } else {
        statusText.textContent = isPlaying ? 'Pressing Analog Vinyl' : 'Turntable Standby';
      }
    }
  }

  syncTime(data) {
    if (this.timeElapsed) this.timeElapsed.textContent = data.formattedCurrent;
    if (this.timeTotal) this.timeTotal.textContent = data.formattedDuration;
    if (this.scrubBarFill) this.scrubBarFill.style.width = `${data.progressPercent}%`;
    if (this.scrubBarHandle) this.scrubBarHandle.style.left = `${data.progressPercent}%`;
    if (this.miniScrubFill) this.miniScrubFill.style.width = `${data.progressPercent}%`;
    if (this.scrubBarContainer) {
      this.scrubBarContainer.setAttribute('aria-valuenow', Math.round(data.progressPercent));
    }
  }

  syncLike(liked) {
    if (this.likeHeartIcon) {
      this.likeHeartIcon.setAttribute('fill', liked ? 'var(--rose-blush)' : 'none');
      this.likeHeartIcon.setAttribute('stroke', liked ? 'var(--rose-blush)' : 'currentColor');
    }
    if (this.btnLike) {
      this.btnLike.classList.toggle('active', Boolean(liked));
      this.btnLike.setAttribute('aria-pressed', String(Boolean(liked)));
    }
    if (this.miniBtnLike) {
      const svg = this.miniBtnLike.querySelector('svg');
      if (svg) {
        svg.setAttribute('fill', liked ? 'var(--rose-blush)' : 'none');
        svg.setAttribute('stroke', liked ? 'var(--rose-blush)' : 'currentColor');
      }
      this.miniBtnLike.setAttribute('aria-pressed', String(Boolean(liked)));
    }
  }
}

// Boot application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const app = new App();
  app.init();
});
