/**
 * Mood Sync — Digital Vinyl Record Shelf & Album Detail View
 * ==========================================================
 * The shelf itself is unchanged: tactile sleeves, sliding vinyl, album modal.
 *
 * The "Liked" filter gains a third state when Spotify is connected — the
 * user's real saved library, read through the Web API and rendered as the
 * same record sleeves rather than as a generic list.
 */

import { ALBUMS, TRACKS } from './data.js';
import { player } from './player.js';
import { queueController } from './queue.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi } from './spotify-api.js';
import { spotifyTrackToMoodSyncTrack, hasMoodData } from './spotify-adapter.js';

class CollectionController {
  constructor() {
    this.grid = document.getElementById('collectionGrid');
    this.filterAll = document.getElementById('filterAllRecords');
    this.filterLiked = document.getElementById('filterLikedRecords');
    this.filterSpotify = document.getElementById('filterSpotifyLibrary');
    this.currentFilter = 'all';

    this.savedTracks = [];
    this.savedError = '';
    this.savedLoaded = false;

    // Album Modal Elements
    this.modal = document.getElementById('albumModal');
    this.modalTitle = document.getElementById('albumModalTitle');
    this.modalSubtitle = document.getElementById('albumModalSubtitle');
    this.modalContent = document.getElementById('albumModalContent');
    this.btnCloseModal = document.getElementById('btnCloseAlbum');
  }

  init() {
    this.setupEventListeners();
    this.render();
    this.updateFilterVisibility();
  }

  setupEventListeners() {
    if (this.filterAll) this.filterAll.addEventListener('click', () => this.setFilter('all'));
    if (this.filterLiked) this.filterLiked.addEventListener('click', () => this.setFilter('liked'));
    if (this.filterSpotify) this.filterSpotify.addEventListener('click', () => this.setFilter('spotify'));

    if (this.btnCloseModal) this.btnCloseModal.addEventListener('click', () => this.closeAlbumModal());

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.closeAlbumModal();
      });
    }

    document.addEventListener('moodsync:likechange', () => {
      if (this.currentFilter === 'liked') this.render();
    });

    ['moodsync:sourcechange', 'moodsync:authchange'].forEach((evt) => {
      document.addEventListener(evt, () => {
        this.savedLoaded = false;
        this.updateFilterVisibility();
        if (this.currentFilter === 'spotify' && !spotifyAuth.isConnected()) this.setFilter('all');
      });
    });

    document.addEventListener('moodsync:librarychange', () => {
      this.savedLoaded = false;
      if (this.currentFilter === 'spotify') this.loadSavedTracks();
    });
  }

  updateFilterVisibility() {
    if (this.filterSpotify) this.filterSpotify.hidden = !spotifyAuth.isConnected();
  }

  setFilter(filter) {
    this.currentFilter = filter;
    if (this.filterAll) this.filterAll.classList.toggle('active', filter === 'all');
    if (this.filterLiked) this.filterLiked.classList.toggle('active', filter === 'liked');
    if (this.filterSpotify) this.filterSpotify.classList.toggle('active', filter === 'spotify');

    if (filter === 'spotify' && !this.savedLoaded) this.loadSavedTracks();
    else this.render();
  }

  /* ==================================================================
     SPOTIFY LIBRARY
     ================================================================== */

  async loadSavedTracks() {
    if (!spotifyAuth.hasScope('user-library-read')) {
      this.savedError = 'Mood Sync was not granted access to your Spotify library.';
      this.savedLoaded = true;
      this.render();
      return;
    }

    this.savedError = '';
    this.renderLoading('Reading your Spotify library…');

    try {
      const payload = await spotifyApi.getSavedTracks(24);
      const items = (payload && payload.items) || [];
      this.savedTracks = items
        .map((entry) => spotifyTrackToMoodSyncTrack(entry.track, { liked: true }))
        .filter(Boolean);
    } catch (err) {
      this.savedTracks = [];
      this.savedError = err.friendly || 'Could not read your Spotify library right now.';
    }

    this.savedLoaded = true;
    this.render();
  }

  /* ==================================================================
     RENDER
     ================================================================== */

  renderLoading(message) {
    if (!this.grid) return;
    this.grid.innerHTML = `<p class="empty-note grid-span">${message}</p>`;
  }

  render() {
    if (!this.grid) return;
    this.grid.innerHTML = '';

    if (this.currentFilter === 'liked') return this.renderLikedTracks();
    if (this.currentFilter === 'spotify') return this.renderSpotifyLibrary();
    return this.renderAlbums();
  }

  renderLikedTracks() {
    const likedTracks = TRACKS.filter((t) => t.liked);

    if (!likedTracks.length) {
      this.grid.innerHTML = '<p class="empty-note grid-span">No liked records saved yet. Press the heart on the deck to collect tracks.</p>';
      return;
    }

    likedTracks.forEach((track) => {
      this.grid.appendChild(this.buildSleeve(track, () => player.loadTrackById(track.id, true)));
    });
  }

  renderSpotifyLibrary() {
    if (this.savedError) {
      this.grid.innerHTML = `<p class="empty-note grid-span">${this.savedError}</p>`;
      return;
    }

    if (!this.savedTracks.length) {
      this.grid.innerHTML = '<p class="empty-note grid-span">Nothing saved in your Spotify library yet.</p>';
      return;
    }

    this.savedTracks.forEach((track) => {
      this.grid.appendChild(this.buildSleeve(track, () => {
        document.dispatchEvent(new CustomEvent('moodsync:playspotifyuri', { detail: { uri: track.uri, track } }));
      }));
    });
  }

  renderAlbums() {
    ALBUMS.forEach((album) => {
      const card = document.createElement('article');
      card.className = 'record-sleeve-card';
      card.setAttribute('role', 'listitem');
      card.tabIndex = 0;

      card.innerHTML = `
        <div class="sleeve-visual-wrap">
          <img src="${album.artwork}" alt="${album.title} cover" class="sleeve-cover-img">
          <div class="sleeve-sliding-vinyl" aria-hidden="true">
            <div class="sleeve-vinyl-label"></div>
          </div>
        </div>
        <div class="sleeve-card-info">
          <h3 class="sleeve-album-title">${album.title}</h3>
          <span class="sleeve-album-artist">${album.artist} • ${album.year}</span>
          <span class="sleeve-album-meta">${album.tracksCount} Tracks • ${album.totalDuration}</span>
        </div>
      `;

      const open = () => this.openAlbumModal(album);
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') open();
      });

      this.grid.appendChild(card);
    });
  }

  buildSleeve(track, onActivate) {
    const card = document.createElement('article');
    card.className = 'record-sleeve-card';
    card.setAttribute('role', 'listitem');
    card.tabIndex = 0;

    card.innerHTML = `
      <div class="sleeve-visual-wrap">
        ${track.artwork
          ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="sleeve-cover-img${track.source === 'spotify' ? ' is-spotify-art' : ''}" loading="lazy">`
          : '<div class="sleeve-cover-img sleeve-cover-img--empty" aria-hidden="true"></div>'}
        <div class="sleeve-sliding-vinyl" aria-hidden="true">
          <div class="sleeve-vinyl-label"></div>
        </div>
      </div>
      <div class="sleeve-card-info">
        <h3 class="sleeve-album-title">${track.title}</h3>
        <span class="sleeve-album-artist">${track.artist}</span>
        ${hasMoodData(track)
          ? `<span class="badge-mood sleeve-badge">${track.mood}</span>`
          : '<span class="badge-mood sleeve-badge is-unavailable" title="Mood analysis unavailable">Mood n/a</span>'}
      </div>
    `;

    card.addEventListener('click', onActivate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') onActivate();
    });

    return card;
  }

  /* ==================================================================
     ALBUM MODAL
     ================================================================== */

  openAlbumModal(album) {
    if (!this.modal) return;
    this.modalTitle.textContent = album.title;
    this.modalSubtitle.textContent = `${album.artist} • ${album.year} • ${album.totalDuration}`;

    const albumTracks = TRACKS.filter((t) => t.album.toLowerCase() === album.title.toLowerCase());

    this.modalContent.innerHTML = `
      <div class="album-modal-head">
        <img src="${album.artwork}" alt="${album.title} cover" class="album-modal-cover">
        <div>
          <p class="album-modal-desc">${album.description}</p>
          <button type="button" class="btn-primary" id="btnPlayFullAlbum">Play entire album</button>
        </div>
      </div>
      <div class="queue-list" id="albumTracksList"></div>
    `;

    const list = this.modalContent.querySelector('#albumTracksList');

    albumTracks.forEach((track, idx) => {
      const row = document.createElement('div');
      row.className = 'queue-item';
      row.innerHTML = `
        <span class="queue-index">${String(idx + 1).padStart(2, '0')}</span>
        <img src="${track.artwork}" alt="${track.title}" class="queue-thumb">
        <div class="queue-meta album-track-meta" role="button" tabindex="0">
          <span class="queue-title">${track.title}</span>
          <span class="queue-sub">${track.mood} • ${player.formatTime(track.duration)}</span>
        </div>
        <div class="queue-row-actions">
          <button type="button" class="btn-ghost btn-add-q" title="Add to Mood Sync queue">+Q</button>
          <button type="button" class="btn-ghost btn-play-track" title="Play now">▶</button>
        </div>
      `;

      const play = () => {
        player.loadTrackById(track.id, true);
        this.closeAlbumModal();
      };

      const meta = row.querySelector('.album-track-meta');
      meta.addEventListener('click', play);
      meta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          play();
        }
      });
      row.querySelector('.btn-play-track').addEventListener('click', play);
      row.querySelector('.btn-add-q').addEventListener('click', () => queueController.addTrack(track));

      list.appendChild(row);
    });

    this.modalContent.querySelector('#btnPlayFullAlbum').addEventListener('click', () => {
      if (!albumTracks.length) return;
      player.loadTrackById(albumTracks[0].id, true);
      albumTracks.slice(1).forEach((t) => queueController.addTrack(t));
      this.closeAlbumModal();
    });

    this.modal.classList.add('is-active');
  }

  closeAlbumModal() {
    if (this.modal) this.modal.classList.remove('is-active');
  }
}

export const collectionController = new CollectionController();
