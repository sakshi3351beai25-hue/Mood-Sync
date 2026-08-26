/**
 * Mood Sync — Search
 * ==================
 * One search surface, two catalogues. Demo Mode filters the local record
 * archive; when Spotify is connected the same modal also queries GET /search
 * for tracks, artists, albums and playlists.
 *
 * Development Mode caps `limit` at 10, so "Load more" pages through offsets
 * rather than asking for a bigger page.
 */

import { TRACKS } from './data.js';
import { player } from './player.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi } from './spotify-api.js';
import { searchResultsToMoodSync, hasMoodData } from './spotify-adapter.js';
import { SPOTIFY_SEARCH_PAGE_SIZE } from './spotify-config.js';

const DEBOUNCE_MS = 320;

class SearchController {
  constructor() {
    this.modal = document.getElementById('searchModal');
    this.input = document.getElementById('searchInput');
    this.resultsList = document.getElementById('searchResultsList');
    this.scopeTabs = document.getElementById('searchScopeTabs');
    this.statusLine = document.getElementById('searchStatus');
    this.btnClose = document.getElementById('btnCloseSearch');
    this.btnOpen = document.getElementById('btnOpenSearch');

    this.scope = 'library';       // 'library' | 'spotify'
    this.query = '';
    this.offset = 0;
    this.spotifyResults = { tracks: [], artists: [], albums: [], playlists: [] };
    this.debounceTimer = null;
    this.requestId = 0;
  }

  init() {
    this.setupEventListeners();
    this.renderScopeTabs();
  }

  setupEventListeners() {
    if (this.btnOpen) this.btnOpen.addEventListener('click', () => this.open());
    if (this.btnClose) this.btnClose.addEventListener('click', () => this.close());

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    if (this.input) {
      this.input.addEventListener('input', (e) => {
        this.query = e.target.value;
        this.offset = 0;
        clearTimeout(this.debounceTimer);
        // Local filtering is instant; only network searches wait.
        if (this.scope === 'library') this.handleSearch();
        else this.debounceTimer = setTimeout(() => this.handleSearch(), DEBOUNCE_MS);
      });
    }

    if (this.scopeTabs) {
      this.scopeTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-scope]');
        if (!btn) return;
        this.scope = btn.dataset.scope;
        this.offset = 0;
        this.renderScopeTabs();
        this.handleSearch();
      });
    }

    // Both events matter: authchange tells us whether Spotify is available,
    // sourcechange tells us which engine is driving playback.
    ['moodsync:sourcechange', 'moodsync:authchange'].forEach((evt) => {
      document.addEventListener(evt, () => {
        // Connecting mid-search should not strand the user on a hidden tab.
        if (this.scope === 'spotify' && !spotifyAuth.isConnected()) this.scope = 'library';
        this.renderScopeTabs();
        if (this.modal && this.modal.classList.contains('is-active')) this.handleSearch();
      });
    });
  }

  open() {
    if (!this.modal) return;
    clearTimeout(this.debounceTimer);
    this.modal.classList.add('is-active');
    this.renderScopeTabs();
    if (this.input) {
      this.input.value = '';
      this.input.focus();
    }
    this.query = '';
    this.offset = 0;
    this.handleSearch();
  }

  close() {
    if (this.modal) this.modal.classList.remove('is-active');
  }

  renderScopeTabs() {
    if (!this.scopeTabs) return;
    const connected = spotifyAuth.isConnected();
    this.scopeTabs.hidden = !connected;
    if (!connected) {
      this.scope = 'library';
      return;
    }

    this.scopeTabs.innerHTML = `
      <button type="button" class="btn-mood-filter${this.scope === 'library' ? ' active' : ''}" data-scope="library">Mood Sync library</button>
      <button type="button" class="btn-mood-filter${this.scope === 'spotify' ? ' active' : ''}" data-scope="spotify">Spotify</button>
    `;
  }

  setStatus(text, isError = false) {
    if (!this.statusLine) return;
    this.statusLine.textContent = text || '';
    this.statusLine.hidden = !text;
    this.statusLine.classList.toggle('is-error', isError);
  }

  /* ==================================================================
     DISPATCH
     ================================================================== */

  handleSearch() {
    if (this.scope === 'spotify' && spotifyAuth.isConnected()) {
      this.searchSpotify();
    } else {
      this.searchLibrary();
    }
  }

  /* ---- local archive ---- */

  searchLibrary() {
    if (!this.resultsList) return;
    const q = this.query.trim().toLowerCase();

    const matches = q === ''
      ? TRACKS
      : TRACKS.filter((t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.mood.toLowerCase().includes(q));

    this.resultsList.innerHTML = '';
    this.setStatus('');

    if (!matches.length) {
      this.resultsList.innerHTML = `<p class="empty-note">No records matched “${this.escape(this.query)}”. Try “Dreamy” or “Aura Veil”.</p>`;
      return;
    }

    matches.forEach((track) => {
      this.resultsList.appendChild(this.buildTrackRow(track, () => {
        player.loadTrackById(track.id, true);
        this.close();
      }));
    });
  }

  /* ---- Spotify ---- */

  async searchSpotify() {
    if (!this.resultsList) return;

    const q = this.query.trim();
    if (!q) {
      this.resultsList.innerHTML = '<p class="empty-note">Search Spotify for a track, artist, album or playlist.</p>';
      this.setStatus('');
      return;
    }

    const ticket = ++this.requestId;
    this.setStatus('Searching Spotify…');
    // Clear stale rows so results never sit under a "Searching…" label.
    if (this.offset === 0) this.resultsList.innerHTML = '';

    try {
      const payload = await spotifyApi.search(q, ['track', 'artist', 'album', 'playlist'], {
        offset: this.offset
      });
      if (ticket !== this.requestId) return; // a newer keystroke won

      const results = searchResultsToMoodSync(payload);
      if (this.offset === 0) {
        this.spotifyResults = results;
      } else {
        Object.keys(this.spotifyResults).forEach((key) => {
          this.spotifyResults[key] = this.spotifyResults[key].concat(results[key]);
        });
      }

      this.renderSpotifyResults();
    } catch (err) {
      if (ticket !== this.requestId) return;
      this.resultsList.innerHTML = '';
      this.setStatus(err.friendly || 'Spotify search is unavailable right now.', true);
    }
  }

  renderSpotifyResults() {
    const { tracks, artists, albums, playlists } = this.spotifyResults;
    this.resultsList.innerHTML = '';

    const total = tracks.length + artists.length + albums.length + playlists.length;
    if (!total) {
      this.resultsList.innerHTML = `<p class="empty-note">Spotify found nothing for “${this.escape(this.query)}”.</p>`;
      this.setStatus('');
      return;
    }

    this.setStatus(`Showing ${total} Spotify result${total === 1 ? '' : 's'}.`);

    if (tracks.length) {
      this.resultsList.appendChild(this.groupHeading('Tracks'));
      tracks.forEach((track) => {
        this.resultsList.appendChild(this.buildTrackRow(track, () => this.playSpotifyTrack(track)));
      });
    }

    if (artists.length) {
      this.resultsList.appendChild(this.groupHeading('Artists'));
      artists.forEach((artist) => this.resultsList.appendChild(this.buildSimpleRow({
        artwork: artist.avatar,
        title: artist.name,
        sub: artist.genre,
        href: artist.externalUrl,
        round: true
      })));
    }

    if (albums.length) {
      this.resultsList.appendChild(this.groupHeading('Albums'));
      albums.forEach((album) => this.resultsList.appendChild(this.buildSimpleRow({
        artwork: album.artwork,
        title: album.title,
        sub: `${album.artist}${album.year ? ` • ${album.year}` : ''}`,
        href: album.externalUrl
      })));
    }

    if (playlists.length) {
      this.resultsList.appendChild(this.groupHeading('Playlists'));
      playlists.forEach((pl) => this.resultsList.appendChild(this.buildSimpleRow({
        artwork: pl.artwork,
        title: pl.title,
        sub: pl.owner ? `by ${pl.owner}` : '',
        href: pl.externalUrl
      })));
    }

    // Development Mode returns at most 10 per page, so offer another page.
    if (tracks.length >= SPOTIFY_SEARCH_PAGE_SIZE) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'btn-secondary search-load-more';
      more.textContent = 'Load more results';
      more.addEventListener('click', () => {
        this.offset += SPOTIFY_SEARCH_PAGE_SIZE;
        this.searchSpotify();
      });
      this.resultsList.appendChild(more);
    }
  }

  playSpotifyTrack(track) {
    document.dispatchEvent(new CustomEvent('moodsync:playspotifyuri', {
      detail: { uri: track.uri, track }
    }));
    this.close();
  }

  /* ==================================================================
     ROW BUILDERS — one visual language for both catalogues
     ================================================================== */

  groupHeading(text) {
    const el = document.createElement('div');
    el.className = 'result-group-heading';
    el.textContent = text;
    return el;
  }

  buildTrackRow(track, onActivate) {
    const item = document.createElement('div');
    item.className = 'queue-item result-row';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', `Play ${track.title} by ${track.artist}`);

    const moodBadge = hasMoodData(track)
      ? `<span class="badge-mood">${track.mood}</span>`
      : '<span class="badge-mood is-unavailable" title="Mood analysis unavailable">—</span>';

    item.innerHTML = `
      <span class="result-play-glyph" aria-hidden="true">▶</span>
      ${track.artwork
        ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="result-thumb${track.source === 'spotify' ? ' is-spotify-art' : ''}" loading="lazy">`
        : '<span class="result-thumb result-thumb--empty" aria-hidden="true"></span>'}
      <div class="result-meta">
        <span class="result-title">${this.escape(track.title)}</span>
        <span class="result-sub">${this.escape(track.artist)}${track.album ? ` • <em>${this.escape(track.album)}</em>` : ''}</span>
      </div>
      ${moodBadge}
      <span class="result-duration">${player.formatTime(track.duration)}</span>
    `;

    item.addEventListener('click', onActivate);
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    });

    return item;
  }

  buildSimpleRow({ artwork, title, sub, href, round = false }) {
    const item = document.createElement(href ? 'a' : 'div');
    item.className = 'queue-item result-row result-row--link';
    if (href) {
      item.href = href;
      item.target = '_blank';
      item.rel = 'noopener noreferrer';
    }

    item.innerHTML = `
      ${artwork
        ? `<img src="${artwork}" alt="${this.escape(title)}" class="result-thumb is-spotify-art${round ? ' is-round' : ''}" loading="lazy">`
        : '<span class="result-thumb result-thumb--empty" aria-hidden="true"></span>'}
      <div class="result-meta">
        <span class="result-title">${this.escape(title)}</span>
        ${sub ? `<span class="result-sub">${this.escape(sub)}</span>` : ''}
      </div>
      <span class="result-open">Open ↗</span>
    `;

    return item;
  }

  escape(text) {
    const div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }
}

export const searchController = new SearchController();
