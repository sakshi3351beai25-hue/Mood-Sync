/**
 * Mood Sync — Featured Artists Discovery & Artist Profiles
 * ========================================================
 * The four Mood Sync artist profiles are always here — they are part of the
 * local library and the Demo Mode story.
 *
 * When Spotify is connected, a row of the listener's own top artists is added
 * above them (fed by the /me/top/artists call history.js already makes, so no
 * extra request is issued). The local profiles are enriched, never replaced.
 */

import { ARTISTS, TRACKS } from './data.js';
import { player } from './player.js';

class ArtistsController {
  constructor() {
    this.grid = document.getElementById('artistsGrid');
    this.spotifyRow = document.getElementById('spotifyTopArtistsRow');
    this.spotifyRowTitle = document.getElementById('spotifyTopArtistsTitle');
    this.topArtists = [];
  }

  init() {
    this.render();
    this.setupEventListeners();
  }

  setupEventListeners() {
    // Re-uses the top-items fetch made by the Listening Personality section.
    document.addEventListener('moodsync:topitems', (e) => {
      this.topArtists = e.detail.artists || [];
      this.renderSpotifyRow(e.detail.timeRange);
    });

    document.addEventListener('moodsync:sourcechange', (e) => {
      if (e.detail.source !== 'spotify') {
        this.topArtists = [];
        this.renderSpotifyRow();
      }
    });
  }

  /* ==================================================================
     LOCAL ARTIST PROFILES (unchanged)
     ================================================================== */

  render() {
    if (!this.grid) return;
    this.grid.innerHTML = '';

    ARTISTS.forEach((artist) => {
      const artistTracks = TRACKS.filter((t) => t.artist.toLowerCase() === artist.name.toLowerCase());
      const card = document.createElement('article');
      card.className = 'artist-profile-card';

      card.innerHTML = `
        <div class="artist-card-header">
          <img src="${artist.avatar}" alt="${artist.name}" class="artist-avatar">
          <div class="artist-name-wrap">
            <h3>${artist.name}</h3>
            <span class="artist-genre-tag">${artist.genre}</span>
            <span class="badge-mood artist-mood-badge">${artist.dominantMood}</span>
          </div>
        </div>
        <p class="artist-bio">${artist.bio}</p>
        <div>
          <div class="artist-releases-label">Top Releases</div>
          <ul class="artist-top-tracks-list" id="artistTracks_${artist.id}"></ul>
        </div>
      `;

      const list = card.querySelector(`#artistTracks_${artist.id}`);
      artistTracks.slice(0, 3).forEach((track) => {
        const item = document.createElement('li');
        item.className = 'artist-track-item';
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.innerHTML = `
          <span>${track.title}</span>
          <span class="artist-track-duration">${player.formatTime(track.duration)}</span>
        `;
        const play = () => player.loadTrackById(track.id, true);
        item.addEventListener('click', play);
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            play();
          }
        });
        list.appendChild(item);
      });

      this.grid.appendChild(card);
    });
  }

  /* ==================================================================
     SPOTIFY TOP ARTISTS
     ================================================================== */

  renderSpotifyRow(timeRange = '') {
    if (!this.spotifyRow) return;

    if (!this.topArtists.length) {
      this.spotifyRow.hidden = true;
      this.spotifyRow.innerHTML = '';
      if (this.spotifyRowTitle) this.spotifyRowTitle.hidden = true;
      return;
    }

    const rangeLabel = {
      short_term: 'last 4 weeks',
      medium_term: 'last 6 months',
      long_term: 'all time'
    }[timeRange] || '';

    if (this.spotifyRowTitle) {
      this.spotifyRowTitle.hidden = false;
      this.spotifyRowTitle.textContent = rangeLabel
        ? `Your most played on Spotify · ${rangeLabel}`
        : 'Your most played on Spotify';
    }

    this.spotifyRow.hidden = false;
    this.spotifyRow.innerHTML = this.topArtists.slice(0, 6).map((artist) => `
      <a class="spotify-artist-card" href="${artist.externalUrl || 'https://open.spotify.com'}"
         target="_blank" rel="noopener noreferrer">
        <span class="spotify-artist-rank">${String(artist.rank).padStart(2, '0')}</span>
        ${artist.avatar
          ? `<img src="${artist.avatar}" alt="${artist.name}" class="spotify-artist-avatar is-spotify-art" loading="lazy">`
          : '<span class="spotify-artist-avatar spotify-artist-avatar--empty" aria-hidden="true"></span>'}
        <span class="spotify-artist-meta">
          <span class="spotify-artist-name">${artist.name}</span>
          <span class="spotify-artist-genre">${artist.genre}</span>
        </span>
      </a>
    `).join('');
  }
}

export const artistsController = new ArtistsController();
