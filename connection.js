/**
 * Mood Sync — Connection Surface
 * ==============================
 * The small status chip in the header and the panel behind it. This is the
 * only place the user sees anything about Spotify plumbing, and it stays
 * deliberately quiet: one dot, two words, and a panel on demand.
 *
 * States rendered here:
 *   DEMO MODE · CONNECTING TO SPOTIFY… · SPOTIFY CONNECTED
 *   SYNCING PLAYBACK · NOTHING PLAYING · SPOTIFY CONNECTION LOST
 */

import {
  SPOTIFY_SCOPE_DETAILS,
  getRedirectUri,
  isClientIdHardcoded,
  isSpotifyConfigured,
  setClientIdOverride
} from './spotify-config.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifySync, SYNC_STATE } from './spotify-sync.js';
import { areEstimatesEnabled, setEstimatesEnabled } from './spotify-adapter.js';

const STATE_COPY = {
  [SYNC_STATE.DEMO]: { label: 'Demo Mode', sub: 'Local playback' },
  [SYNC_STATE.CONNECTING]: { label: 'Connecting…', sub: 'Connecting to Spotify' },
  [SYNC_STATE.CONNECTED]: { label: 'Spotify Connected', sub: 'Mirroring your playback' },
  [SYNC_STATE.SYNCING]: { label: 'Syncing…', sub: 'Syncing playback' },
  [SYNC_STATE.IDLE]: { label: 'Nothing Playing', sub: 'Open Spotify to start listening' },
  [SYNC_STATE.ERROR]: { label: 'Connection Lost', sub: 'Spotify connection lost' }
};

class ConnectionController {
  constructor() {
    this.chip = document.getElementById('connectionChip');
    this.chipDot = document.getElementById('connectionDot');
    this.chipLabel = document.getElementById('connectionChipLabel');
    this.chipAvatar = document.getElementById('connectionAvatar');

    this.modal = document.getElementById('connectionModal');
    this.btnClose = document.getElementById('btnCloseConnection');
    this.body = document.getElementById('connectionPanelBody');

    this.heroNotice = document.getElementById('playbackSourceNotice');
    this.heroNoticeTitle = document.getElementById('playbackNoticeTitle');
    this.heroNoticeText = document.getElementById('playbackNoticeText');
    this.heroNoticeAction = document.getElementById('playbackNoticeAction');

    this.state = SYNC_STATE.DEMO;
    this.message = '';
    this.profile = null;
    this.device = null;
  }

  init() {
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    if (this.chip) this.chip.addEventListener('click', () => this.open());
    if (this.btnClose) this.btnClose.addEventListener('click', () => this.close());
    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    document.addEventListener('moodsync:syncstate', (e) => {
      this.state = e.detail.state;
      this.message = e.detail.message || '';
      this.profile = e.detail.profile || this.profile;
      this.device = e.detail.device || null;
      this.render();
    });

    document.addEventListener('moodsync:authchange', (e) => {
      const { status, message, profile } = e.detail;
      if (profile) this.profile = profile;
      if (status === 'connecting') this.state = SYNC_STATE.CONNECTING;
      else if (status === 'error') this.state = SYNC_STATE.ERROR;
      else if (status === 'demo') this.state = SYNC_STATE.DEMO;
      if (message) this.message = message;
      this.render();
    });

    // Delegated so the panel can be re-rendered freely.
    if (this.body) {
      this.body.addEventListener('click', (e) => this.handlePanelClick(e));
      this.body.addEventListener('change', (e) => this.handlePanelChange(e));
      this.body.addEventListener('submit', (e) => this.handlePanelSubmit(e));
    }
  }

  /* ==================================================================
     PANEL ACTIONS
     ================================================================== */

  handlePanelClick(e) {
    const action = e.target.closest('[data-connection-action]');
    if (!action) return;

    switch (action.dataset.connectionAction) {
      case 'connect':
        spotifyAuth.login();
        break;
      case 'disconnect':
        // Clear credentials before stopping the sync, so the sourcechange
        // event that follows is seen by an already-disconnected app.
        spotifyAuth.logout('Disconnected from Spotify. Demo Mode is back.');
        spotifySync.stop();
        this.renderPanel();
        break;
      case 'retry':
        spotifySync.poll();
        break;
      case 'clear-id':
        setClientIdOverride('');
        this.render();
        break;
      default:
        break;
    }
  }

  handlePanelChange(e) {
    if (e.target.id === 'moodEstimateToggle') {
      setEstimatesEnabled(e.target.checked);
      spotifySync.refreshCurrentMood();
      this.render();
    }
  }

  handlePanelSubmit(e) {
    if (e.target.id !== 'clientIdForm') return;
    e.preventDefault();
    const input = e.target.querySelector('#clientIdInput');
    if (input && input.value.trim()) {
      setClientIdOverride(input.value);
      this.render();
      spotifyAuth.login();
    }
  }

  open() {
    if (!this.modal) return;
    // Always rebuild: the panel may have been rendered in a different
    // connection state the last time it was open.
    this.renderPanel();
    this.modal.classList.add('is-active');
  }

  close() {
    if (this.modal) this.modal.classList.remove('is-active');
  }

  /* ==================================================================
     RENDER
     ================================================================== */

  render() {
    this.renderChip();
    this.renderHeroNotice();
    if (this.modal && this.modal.classList.contains('is-active')) this.renderPanel();
    else if (this.body && !this.body.childElementCount) this.renderPanel();
  }

  renderChip() {
    if (!this.chip) return;
    const copy = STATE_COPY[this.state] || STATE_COPY[SYNC_STATE.DEMO];

    if (this.chipLabel) this.chipLabel.textContent = copy.label;
    if (this.chipDot) this.chipDot.dataset.state = this.state;
    this.chip.setAttribute('aria-label', `${copy.sub}. Open connection settings.`);
    this.chip.dataset.state = this.state;

    const connected = this.state !== SYNC_STATE.DEMO && this.state !== SYNC_STATE.CONNECTING;
    if (this.chipAvatar) {
      if (connected && this.profile && this.profile.image) {
        this.chipAvatar.src = this.profile.image;
        this.chipAvatar.alt = `${this.profile.displayName} on Spotify`;
        this.chipAvatar.hidden = false;
      } else {
        this.chipAvatar.hidden = true;
        this.chipAvatar.removeAttribute('src');
      }
    }
  }

  /**
   * The one place the hero speaks about connection: an intentional empty
   * state instead of a player pretending to have a track.
   */
  renderHeroNotice() {
    if (!this.heroNotice) return;

    let title = '';
    let text = '';
    let action = null;

    if (this.state === SYNC_STATE.IDLE) {
      title = 'Nothing playing';
      text = this.message || 'Start a track in Spotify and the deck will pick it up.';
      action = { label: 'Open Spotify', href: 'https://open.spotify.com' };
    } else if (this.state === SYNC_STATE.ERROR) {
      title = 'Spotify connection lost';
      text = this.message || 'Mood Sync could not reach Spotify.';
      action = { label: 'Retry', retry: true };
    } else if (this.state === SYNC_STATE.SYNCING) {
      title = 'Syncing playback';
      text = this.message || 'Catching up with your Spotify player…';
    }

    if (!title) {
      this.heroNotice.hidden = true;
      return;
    }

    this.heroNotice.hidden = false;
    this.heroNotice.dataset.state = this.state;
    if (this.heroNoticeTitle) this.heroNoticeTitle.textContent = title;
    if (this.heroNoticeText) this.heroNoticeText.textContent = text;

    if (this.heroNoticeAction) {
      if (!action) {
        this.heroNoticeAction.hidden = true;
      } else if (action.href) {
        this.heroNoticeAction.hidden = false;
        this.heroNoticeAction.textContent = action.label;
        this.heroNoticeAction.href = action.href;
        this.heroNoticeAction.target = '_blank';
        this.heroNoticeAction.rel = 'noopener noreferrer';
        this.heroNoticeAction.onclick = null;
      } else {
        this.heroNoticeAction.hidden = false;
        this.heroNoticeAction.textContent = action.label;
        this.heroNoticeAction.removeAttribute('href');
        this.heroNoticeAction.onclick = (ev) => {
          ev.preventDefault();
          spotifySync.poll();
        };
      }
    }
  }

  renderPanel() {
    if (!this.body) return;
    const connected = spotifyAuth.isConnected();
    this.body.innerHTML = connected ? this.connectedMarkup() : this.disconnectedMarkup();
  }

  /* ---- panel: not connected ---- */

  disconnectedMarkup() {
    const configured = isSpotifyConfigured();
    const copy = STATE_COPY[this.state] || STATE_COPY[SYNC_STATE.DEMO];

    return `
      <div class="conn-state-row">
        <span class="connection-dot" data-state="${this.state}"></span>
        <div>
          <strong class="conn-state-title">${copy.label}</strong>
          <span class="conn-state-sub">${this.message || 'Everything runs from the local Mood Sync library.'}</span>
        </div>
      </div>

      <p class="conn-para">
        Mood Sync works fully without an account — the twelve records, the mood
        engine and the Web Audio deck are all local. Connecting Spotify swaps the
        deck onto your real playback and fills History, Personality and Search
        with your own listening.
      </p>

      ${configured ? '' : this.clientIdFormMarkup()}

      <div class="conn-section">
        <h4 class="conn-section-title">What Mood Sync will ask for</h4>
        <ul class="conn-scope-list">
          ${SPOTIFY_SCOPE_DETAILS.map((s) => `
            <li class="conn-scope">
              <span class="conn-scope-label">${s.label}</span>
              <span class="conn-scope-reason">${s.reason}</span>
              <code class="conn-scope-code">${s.scope}</code>
            </li>
          `).join('')}
        </ul>
      </div>

      ${this.estimateToggleMarkup()}

      <div class="conn-actions">
        ${configured
          ? `<button type="button" class="btn-primary btn-spotify" data-connection-action="connect">
               ${this.spotifyGlyph()} Connect Spotify
             </button>`
          : '<span class="conn-hint">Add a Client ID above to enable the connection.</span>'}
      </div>

      ${this.attributionMarkup()}
    `;
  }

  clientIdFormMarkup() {
    return `
      <form class="conn-section conn-form" id="clientIdForm">
        <h4 class="conn-section-title">Spotify Client ID</h4>
        <p class="conn-para conn-para--tight">
          Create an app at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">developer.spotify.com/dashboard</a>,
          add this exact redirect URI, then paste the Client ID.
          For a permanent setup, put it in <code>js/spotify-config.js</code> instead.
        </p>
        <div class="conn-redirect-row">
          <span class="conn-redirect-label">Redirect URI</span>
          <code class="conn-redirect-value">${getRedirectUri()}</code>
        </div>
        <div class="conn-input-row">
          <input type="text" id="clientIdInput" class="conn-input"
                 placeholder="Paste your Client ID" autocomplete="off" spellcheck="false"
                 aria-label="Spotify Client ID">
          <button type="submit" class="btn-primary">Save &amp; Connect</button>
        </div>
        <p class="conn-note">Stored in this browser only. Never sent anywhere but Spotify.</p>
      </form>
    `;
  }

  /* ---- panel: connected ---- */

  connectedMarkup() {
    const copy = STATE_COPY[this.state] || STATE_COPY[SYNC_STATE.CONNECTED];
    const name = (this.profile && this.profile.displayName) || 'Spotify listener';
    const avatar = this.profile && this.profile.image;

    return `
      <div class="conn-profile">
        ${avatar
          ? `<img class="conn-profile-avatar" src="${avatar}" alt="${name} on Spotify">`
          : `<span class="conn-profile-avatar conn-profile-avatar--empty" aria-hidden="true">${name.charAt(0).toUpperCase()}</span>`}
        <div class="conn-profile-meta">
          <strong class="conn-profile-name">${name}</strong>
          <span class="conn-state-row conn-state-row--inline">
            <span class="connection-dot" data-state="${this.state}"></span>
            <span class="conn-state-sub">${copy.sub}</span>
          </span>
        </div>
        ${this.profile && this.profile.externalUrl
          ? `<a class="btn-secondary conn-profile-link" href="${this.profile.externalUrl}" target="_blank" rel="noopener noreferrer">Profile</a>`
          : ''}
      </div>

      ${this.message ? `<p class="conn-message">${this.message}</p>` : ''}

      <div class="conn-section">
        <h4 class="conn-section-title">Playback device</h4>
        ${this.device
          ? `<p class="conn-para conn-para--tight">
               <strong>${this.device.name}</strong> · ${this.device.type}
               ${this.device.isActive ? '· active' : '· idle'}
             </p>`
          : `<p class="conn-para conn-para--tight">
               No active device. Start playing in any Spotify app and the deck will follow.
             </p>`}
        <a class="btn-secondary" href="https://open.spotify.com" target="_blank" rel="noopener noreferrer">Open Spotify</a>
      </div>

      ${this.estimateToggleMarkup()}

      <div class="conn-actions">
        <button type="button" class="btn-secondary" data-connection-action="retry">Refresh now</button>
        <button type="button" class="btn-ghost conn-disconnect" data-connection-action="disconnect">Disconnect</button>
        ${isClientIdHardcoded() ? '' : '<button type="button" class="btn-ghost" data-connection-action="clear-id">Forget Client ID</button>'}
      </div>

      ${this.attributionMarkup()}
    `;
  }

  /* ---- shared fragments ---- */

  estimateToggleMarkup() {
    const on = areEstimatesEnabled();
    return `
      <div class="conn-section conn-toggle-row">
        <label class="conn-toggle" for="moodEstimateToggle">
          <input type="checkbox" id="moodEstimateToggle" ${on ? 'checked' : ''}>
          <span class="conn-toggle-track" aria-hidden="true"><span class="conn-toggle-knob"></span></span>
          <span class="conn-toggle-copy">
            <strong>Mood Sync Estimate</strong>
            <span>
              For Spotify tracks that are not in the Mood Sync library, work out a
              rough energy and valence locally from genre and track length.
              Clearly labelled as an estimate — never presented as Spotify data, and
              tempo is left blank because it genuinely cannot be inferred.
              Off by default, in which case those tracks read
              “Mood analysis unavailable”.
            </span>
          </span>
        </label>
      </div>
    `;
  }

  attributionMarkup() {
    return `
      <p class="conn-attribution">
        Track metadata and artwork are provided by Spotify and shown unmodified.
        Mood Sync is an independent project and is not endorsed by or affiliated
        with Spotify. ${this.spotifyGlyph()}
        <a href="https://open.spotify.com" target="_blank" rel="noopener noreferrer">Spotify</a>
      </p>
    `;
  }

  spotifyGlyph() {
    return `<svg class="spotify-glyph" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.586 14.424a.623.623 0 0 1-.857.207c-2.348-1.435-5.304-1.76-8.785-.964a.623.623 0 1 1-.277-1.215c3.809-.871 7.077-.496 9.712 1.115a.623.623 0 0 1 .207.857zm1.223-2.722a.78.78 0 0 1-1.072.257c-2.687-1.652-6.785-2.131-9.965-1.166a.78.78 0 1 1-.452-1.492c3.632-1.102 8.147-.568 11.232 1.329a.78.78 0 0 1 .257 1.072zm.105-2.835c-3.223-1.914-8.54-2.09-11.617-1.156a.935.935 0 1 1-.542-1.79c3.532-1.072 9.404-.865 13.115 1.338a.935.935 0 1 1-.956 1.608z"/></svg>`;
  }
}

export const connectionController = new ConnectionController();
