/**
 * Mood Sync — Playback Queue Manager
 * ==================================
 * The Mood Sync queue is the user's own running order and stays exactly as it
 * was: add, remove, reorder, clear.
 *
 * When Spotify is connected a second, clearly separated tab shows the real
 * Spotify queue (GET /me/player/queue). The two are never assumed to be the
 * same list and are never silently merged — pushing tracks across is an
 * explicit "Sync to Spotify Queue" action that appends, never overwrites.
 */

import { TRACKS } from './data.js';
import { player } from './player.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi } from './spotify-api.js';
import { spotifyTrackToMoodSyncTrack, hasMoodData } from './spotify-adapter.js';

class QueueController {
  constructor() {
    this.queue = [...TRACKS.slice(1, 6)]; // Initial default upcoming queue
    this.tab = 'moodsync';                 // 'moodsync' | 'spotify'
    this.spotifyQueue = [];
    this.spotifyQueueError = '';
    this.isSyncing = false;

    this.modal = document.getElementById('queueModal');
    this.listContainer = document.getElementById('queueList');
    this.tabsContainer = document.getElementById('queueTabs');
    this.btnClose = document.getElementById('btnCloseQueue');
    this.btnClear = document.getElementById('btnClearQueue');
    this.btnSyncSpotify = document.getElementById('btnSyncSpotifyQueue');
  }

  init() {
    this.setupEventListeners();
    this.render();
  }

  setupEventListeners() {
    if (this.btnClose) this.btnClose.addEventListener('click', () => this.close());
    if (this.btnClear) this.btnClear.addEventListener('click', () => this.clear());
    if (this.btnSyncSpotify) this.btnSyncSpotify.addEventListener('click', () => this.syncToSpotify());

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    if (this.tabsContainer) {
      this.tabsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-queue-tab]');
        if (!btn) return;
        this.tab = btn.dataset.queueTab;
        if (this.tab === 'spotify') this.loadSpotifyQueue();
        this.render();
      });
    }

    document.addEventListener('moodsync:trackchange', () => this.render());
    ['moodsync:sourcechange', 'moodsync:authchange'].forEach((evt) => {
      document.addEventListener(evt, () => {
        if (!spotifyAuth.isConnected()) this.tab = 'moodsync';
        this.render();
      });
    });
  }

  open() {
    if (!this.modal) return;
    this.modal.classList.add('is-active');
    if (this.tab === 'spotify') this.loadSpotifyQueue();
    this.render();
  }

  close() {
    if (this.modal) this.modal.classList.remove('is-active');
  }

  /* ==================================================================
     MOOD SYNC QUEUE (unchanged mechanics)
     ================================================================== */

  addTrack(track) {
    this.queue.push(track);
    this.render();
    this.showToast(`Added “${track.title}” to the Mood Sync queue`);
  }

  removeTrack(index) {
    this.queue.splice(index, 1);
    this.render();
  }

  moveUp(index) {
    if (index <= 0) return;
    const item = this.queue.splice(index, 1)[0];
    this.queue.splice(index - 1, 0, item);
    this.render();
  }

  moveDown(index) {
    if (index >= this.queue.length - 1) return;
    const item = this.queue.splice(index, 1)[0];
    this.queue.splice(index + 1, 0, item);
    this.render();
  }

  clear() {
    if (this.tab !== 'moodsync') return;
    this.queue = [];
    this.render();
  }

  /* ==================================================================
     SPOTIFY QUEUE
     ================================================================== */

  async loadSpotifyQueue() {
    if (!spotifyAuth.isConnected()) return;

    try {
      const payload = await spotifyApi.getQueue();
      const items = (payload && payload.queue) || [];
      this.spotifyQueue = items
        .filter((item) => item && item.type !== 'episode')
        .map((item) => spotifyTrackToMoodSyncTrack(item))
        .filter(Boolean);
      this.spotifyQueueError = '';
    } catch (err) {
      this.spotifyQueue = [];
      this.spotifyQueueError = err.friendly || 'Could not read your Spotify queue.';
    }
    this.render();
  }

  /**
   * Appends the Mood Sync queue onto the user's Spotify queue, one deliberate
   * action, one track at a time. Spotify has no "replace queue" call and we
   * would not want one — the user's existing queue is left untouched.
   */
  async syncToSpotify() {
    if (!spotifyAuth.isConnected() || this.isSyncing) return;

    const playable = this.queue.filter((t) => t.uri);
    if (!playable.length) {
      this.showToast('Mood Sync records are local, so they cannot be queued on Spotify.');
      return;
    }

    this.isSyncing = true;
    this.render();

    let sent = 0;
    let failure = '';

    for (const track of playable) {
      try {
        await spotifyApi.addToQueue(track.uri);
        sent += 1;
      } catch (err) {
        failure = err.friendly || 'Spotify refused the queue update.';
        break;
      }
    }

    this.isSyncing = false;

    if (sent && !failure) this.showToast(`Added ${sent} track${sent === 1 ? '' : 's'} to your Spotify queue`);
    else if (sent) this.showToast(`Added ${sent}, then stopped: ${failure}`);
    else this.showToast(failure || 'Nothing could be added to your Spotify queue.');

    this.loadSpotifyQueue();
  }

  async addUriToSpotifyQueue(uri, title) {
    try {
      await spotifyApi.addToQueue(uri);
      this.showToast(`Queued “${title}” on Spotify`);
      if (this.tab === 'spotify') this.loadSpotifyQueue();
      return true;
    } catch (err) {
      this.showToast(err.friendly || 'Could not add that to your Spotify queue.');
      return false;
    }
  }

  /* ==================================================================
     RENDER
     ================================================================== */

  render() {
    if (!this.listContainer) return;

    this.renderTabs();
    this.listContainer.innerHTML = '';
    this.listContainer.appendChild(this.buildNowPlayingBlock());

    if (this.tab === 'spotify') this.renderSpotifyQueue();
    else this.renderMoodSyncQueue();

    this.renderFooterActions();
  }

  renderTabs() {
    if (!this.tabsContainer) return;
    const connected = spotifyAuth.isConnected();
    this.tabsContainer.hidden = !connected;
    if (!connected) {
      this.tab = 'moodsync';
      return;
    }

    this.tabsContainer.innerHTML = `
      <button type="button" class="btn-mood-filter${this.tab === 'moodsync' ? ' active' : ''}" data-queue-tab="moodsync">Mood Sync Queue</button>
      <button type="button" class="btn-mood-filter${this.tab === 'spotify' ? ' active' : ''}" data-queue-tab="spotify">Spotify Queue</button>
    `;
  }

  buildNowPlayingBlock() {
    const track = player.currentTrack;
    const wrap = document.createElement('div');
    wrap.className = 'queue-now-block';

    if (!track || track.isIdle) {
      wrap.innerHTML = `
        <div class="queue-group-label">Now Spinning</div>
        <p class="empty-note empty-note--tight">Nothing is playing right now.</p>
      `;
      return wrap;
    }

    wrap.innerHTML = `
      <div class="queue-group-label">Now Spinning</div>
      <div class="queue-item is-current">
        <span class="queue-now-glyph" aria-hidden="true">▶</span>
        ${track.artwork
          ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="queue-thumb${track.source === 'spotify' ? ' is-spotify-art' : ''}">`
          : '<span class="queue-thumb queue-thumb--empty" aria-hidden="true"></span>'}
        <div class="queue-meta">
          <span class="queue-title">${track.title}</span>
          <span class="queue-sub">${track.artist}</span>
        </div>
        ${hasMoodData(track)
          ? `<span class="badge-mood">${track.mood}</span>`
          : '<span class="badge-mood is-unavailable" title="Mood analysis unavailable">—</span>'}
        <span class="queue-duration">${player.formatTime(track.duration)}</span>
      </div>
    `;
    return wrap;
  }

  renderMoodSyncQueue() {
    const label = document.createElement('div');
    label.className = 'queue-group-label';
    label.textContent = `Next Up · Mood Sync (${this.queue.length})`;
    this.listContainer.appendChild(label);

    if (!this.queue.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-note';
      empty.textContent = 'Queue is empty. Select any record to press it next.';
      this.listContainer.appendChild(empty);
      return;
    }

    this.queue.forEach((track, idx) => {
      const item = document.createElement('div');
      item.className = 'queue-item';

      item.innerHTML = `
        <div class="queue-reorder-btns">
          <button type="button" class="btn-reorder btn-up" aria-label="Move ${track.title} up" ${idx === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="btn-reorder btn-down" aria-label="Move ${track.title} down" ${idx === this.queue.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
        ${track.artwork
          ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="queue-thumb${track.source === 'spotify' ? ' is-spotify-art' : ''}">`
          : '<span class="queue-thumb queue-thumb--empty" aria-hidden="true"></span>'}
        <div class="queue-meta queue-track-meta" role="button" tabindex="0">
          <span class="queue-title">${track.title}</span>
          <span class="queue-sub">${track.artist}</span>
        </div>
        <button type="button" class="btn-ghost btn-remove" aria-label="Remove ${track.title} from queue">✕</button>
      `;

      item.querySelector('.btn-up').addEventListener('click', () => this.moveUp(idx));
      item.querySelector('.btn-down').addEventListener('click', () => this.moveDown(idx));
      item.querySelector('.btn-remove').addEventListener('click', () => this.removeTrack(idx));

      const activate = () => {
        if (track.uri && player.isSpotify) {
          document.dispatchEvent(new CustomEvent('moodsync:playspotifyuri', { detail: { uri: track.uri, track } }));
        } else {
          player.loadTrackById(track.id, true);
        }
        this.removeTrack(idx);
        this.close();
      };

      const meta = item.querySelector('.queue-track-meta');
      meta.addEventListener('click', activate);
      meta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });

      this.listContainer.appendChild(item);
    });
  }

  renderSpotifyQueue() {
    const label = document.createElement('div');
    label.className = 'queue-group-label';
    label.textContent = `Next Up · Spotify (${this.spotifyQueue.length})`;
    this.listContainer.appendChild(label);

    const note = document.createElement('p');
    note.className = 'queue-scope-note';
    note.textContent = 'This is your real Spotify queue, read from your account. Mood Sync only ever appends to it.';
    this.listContainer.appendChild(note);

    if (this.spotifyQueueError) {
      const err = document.createElement('p');
      err.className = 'empty-note';
      err.textContent = this.spotifyQueueError;
      this.listContainer.appendChild(err);
      return;
    }

    if (!this.spotifyQueue.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-note';
      empty.textContent = 'Your Spotify queue is empty.';
      this.listContainer.appendChild(empty);
      return;
    }

    this.spotifyQueue.forEach((track) => {
      const item = document.createElement('div');
      item.className = 'queue-item';
      item.innerHTML = `
        ${track.artwork
          ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="queue-thumb is-spotify-art" loading="lazy">`
          : '<span class="queue-thumb queue-thumb--empty" aria-hidden="true"></span>'}
        <div class="queue-meta">
          <span class="queue-title">${track.title}</span>
          <span class="queue-sub">${track.artist}</span>
        </div>
        <span class="queue-duration">${player.formatTime(track.duration)}</span>
      `;
      this.listContainer.appendChild(item);
    });
  }

  renderFooterActions() {
    if (!this.btnSyncSpotify) return;

    const canSync = spotifyAuth.isConnected() && this.tab === 'moodsync';
    this.btnSyncSpotify.hidden = !canSync;
    this.btnSyncSpotify.disabled = this.isSyncing;
    this.btnSyncSpotify.textContent = this.isSyncing ? 'Syncing…' : 'Sync to Spotify Queue';

    if (this.btnClear) this.btnClear.hidden = this.tab !== 'moodsync';
  }

  /* ==================================================================
     TOAST
     ================================================================== */

  showToast(msg) {
    const existing = document.querySelector('.moodsync-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'moodsync-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('is-visible'));

    setTimeout(() => {
      toast.classList.remove('is-visible');
      setTimeout(() => toast.remove(), 320);
    }, 2800);
  }
}

export const queueController = new QueueController();
