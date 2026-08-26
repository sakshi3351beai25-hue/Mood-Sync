/**
 * Mood Sync — Listening History & Personality Archetype Engine
 * ============================================================
 * In Demo Mode this records the session as you play and derives an archetype
 * from the local mood values — exactly as before.
 *
 * When Spotify is connected the same timeline is filled from
 * GET /me/player/recently-played, and the Listening Personality is enriched
 * (never replaced) with real top tracks, top artists and genres from
 * GET /me/top/{type} across Spotify's three time ranges.
 */

import { player } from './player.js';
import { spotifyAuth } from './spotify-auth.js';
import { spotifyApi } from './spotify-api.js';
import {
  recentlyPlayedToHistory,
  spotifyArtistToMoodSyncArtist,
  spotifyTrackToMoodSyncTrack,
  hasMoodData
} from './spotify-adapter.js';

const TIME_RANGES = [
  { id: 'short_term', label: 'Last 4 weeks' },
  { id: 'medium_term', label: 'Last 6 months' },
  { id: 'long_term', label: 'All time' }
];

class HistoryController {
  constructor() {
    this.history = [];
    this.mode = 'demo';
    this.timeRange = 'medium_term';
    this.topTracks = [];
    this.topArtists = [];
    this.refreshTimer = null;

    this.listContainer = document.getElementById('historyTimelineList');
    this.timelineSourceLabel = document.getElementById('timelineSourceLabel');
    this.rangeTabs = document.getElementById('historyRangeTabs');
    this.spotifyBlock = document.getElementById('personalitySpotifyBlock');

    // Personality DOM elements
    this.pTitle = document.getElementById('personalityTitle');
    this.pSummary = document.getElementById('personalitySummary');
    this.pEnergy = document.getElementById('pstatEnergy');
    this.pValence = document.getElementById('pstatValence');
    this.pMood = document.getElementById('pstatMood');
    this.pDiversity = document.getElementById('pstatDiversity');
  }

  init() {
    this.recordTrack(player.currentTrack);
    this.setupEventListeners();
    this.renderRangeTabs();
  }

  setupEventListeners() {
    document.addEventListener('moodsync:trackchange', (e) => {
      if (this.mode === 'spotify') {
        // Spotify owns the history list; just refresh it once things settle.
        this.scheduleSpotifyRefresh();
        return;
      }
      this.recordTrack(e.detail.track);
    });

    document.addEventListener('moodsync:sourcechange', (e) => {
      this.setMode(e.detail.source === 'spotify' ? 'spotify' : 'demo');
    });

    if (this.rangeTabs) {
      this.rangeTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-range]');
        if (!btn) return;
        this.timeRange = btn.dataset.range;
        this.renderRangeTabs();
        this.loadTopItems();
      });
    }
  }

  /* ==================================================================
     MODE
     ================================================================== */

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;

    if (mode === 'spotify') {
      this.history = [];
      this.render();
      this.loadRecentlyPlayed();
      this.loadTopItems();
    } else {
      this.topTracks = [];
      this.topArtists = [];
      this.history = [];
      this.recordTrack(player.currentTrack);
    }

    this.renderRangeTabs();
    this.renderSpotifyBlock();
    this.updateSourceLabel();
  }

  updateSourceLabel() {
    if (!this.timelineSourceLabel) return;
    this.timelineSourceLabel.textContent = this.mode === 'spotify'
      ? 'From your Spotify listening history'
      : 'From this Mood Sync session';
  }

  /* ==================================================================
     DEMO MODE RECORDING (unchanged behaviour)
     ================================================================== */

  recordTrack(track) {
    if (!track || track.isIdle) return;

    this.history.unshift({
      track,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timestamp: Date.now(),
      source: 'demo'
    });

    if (this.history.length > 20) this.history.pop();

    this.render();
    this.computePersonality();
  }

  /* ==================================================================
     SPOTIFY HISTORY
     ================================================================== */

  scheduleSpotifyRefresh() {
    clearTimeout(this.refreshTimer);
    // Spotify only logs a play once it has progressed, so wait before asking.
    this.refreshTimer = setTimeout(() => this.loadRecentlyPlayed(), 15000);
  }

  async loadRecentlyPlayed() {
    if (!spotifyAuth.hasScope('user-read-recently-played')) {
      this.renderMessage('Mood Sync was not granted access to your recently played tracks.');
      return;
    }

    try {
      const payload = await spotifyApi.getRecentlyPlayed(20);
      this.history = recentlyPlayedToHistory(payload);
      this.render();
      this.computePersonality();
    } catch (err) {
      this.renderMessage(err.friendly || 'Could not load your Spotify history right now.');
    }
  }

  async loadTopItems() {
    if (!spotifyAuth.hasScope('user-top-read')) return;

    try {
      const [tracks, artists] = await Promise.all([
        spotifyApi.getTopItems('tracks', this.timeRange, 10),
        spotifyApi.getTopItems('artists', this.timeRange, 10)
      ]);

      this.topTracks = ((tracks && tracks.items) || [])
        .map((t) => spotifyTrackToMoodSyncTrack(t))
        .filter(Boolean);
      this.topArtists = ((artists && artists.items) || [])
        .map((a, i) => spotifyArtistToMoodSyncArtist(a, i))
        .filter(Boolean);
    } catch (err) {
      this.topTracks = [];
      this.topArtists = [];
    }

    this.renderSpotifyBlock();
    this.computePersonality();

    document.dispatchEvent(new CustomEvent('moodsync:topitems', {
      detail: { tracks: this.topTracks, artists: this.topArtists, timeRange: this.timeRange }
    }));
  }

  /* ==================================================================
     RENDER — timeline
     ================================================================== */

  renderMessage(message) {
    if (!this.listContainer) return;
    this.listContainer.innerHTML = `<p class="empty-note">${message}</p>`;
  }

  render() {
    if (!this.listContainer) return;
    this.listContainer.innerHTML = '';

    if (!this.history.length) {
      this.renderMessage(this.mode === 'spotify'
        ? 'No recent Spotify plays yet. Play something and it will appear here.'
        : 'Nothing played yet this session.');
      return;
    }

    this.history.forEach((item) => {
      const track = item.track;
      const row = document.createElement('article');
      row.className = 'history-item';
      row.setAttribute('role', 'listitem');
      row.tabIndex = 0;

      const moodBadge = hasMoodData(track)
        ? `<span class="badge-mood history-mood">${track.mood}</span>`
        : '<span class="badge-mood history-mood is-unavailable" title="Mood analysis unavailable">—</span>';

      row.innerHTML = `
        ${track.artwork
          ? `<img src="${track.artwork}" alt="${track.artworkAlt || track.title}" class="history-thumb${track.source === 'spotify' ? ' is-spotify-art' : ''}" loading="lazy">`
          : '<span class="history-thumb history-thumb--empty" aria-hidden="true"></span>'}
        <div class="history-meta">
          <span class="history-title">${track.title}</span>
          <span class="history-sub">${track.artist}${track.album ? ` • <em>${track.album}</em>` : ''}</span>
        </div>
        ${moodBadge}
        <span class="history-duration">${player.formatTime(track.duration)}</span>
        <span class="history-time">${item.time}</span>
      `;

      const activate = () => this.playHistoryItem(track);
      row.addEventListener('click', activate);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') activate();
      });

      this.listContainer.appendChild(row);
    });
  }

  playHistoryItem(track) {
    if (track.source === 'spotify' && track.uri) {
      document.dispatchEvent(new CustomEvent('moodsync:playspotifyuri', {
        detail: { uri: track.uri, track }
      }));
      return;
    }
    player.loadTrackById(track.id, true);
  }

  /* ==================================================================
     RENDER — Spotify enrichment inside Listening Personality
     ================================================================== */

  renderRangeTabs() {
    if (!this.rangeTabs) return;
    this.rangeTabs.hidden = this.mode !== 'spotify';
    if (this.mode !== 'spotify') return;

    this.rangeTabs.innerHTML = TIME_RANGES.map((range) => `
      <button type="button" class="btn-mood-filter${range.id === this.timeRange ? ' active' : ''}" data-range="${range.id}">
        ${range.label}
      </button>
    `).join('');
  }

  renderSpotifyBlock() {
    if (!this.spotifyBlock) return;

    if (this.mode !== 'spotify' || (!this.topArtists.length && !this.topTracks.length)) {
      this.spotifyBlock.hidden = true;
      this.spotifyBlock.innerHTML = '';
      return;
    }

    const rangeLabel = (TIME_RANGES.find((r) => r.id === this.timeRange) || {}).label || '';

    this.spotifyBlock.hidden = false;
    this.spotifyBlock.innerHTML = `
      <div class="top-items-head">
        <span class="eyebrow">Grounded in your Spotify listening</span>
        <span class="top-items-range">${rangeLabel}</span>
      </div>

      ${this.topArtists.length ? `
        <div class="top-artists-row">
          ${this.topArtists.slice(0, 8).map((artist) => `
            <a class="top-artist-chip" href="${artist.externalUrl || '#'}" target="_blank" rel="noopener noreferrer" title="${artist.name} on Spotify">
              ${artist.avatar
                ? `<img src="${artist.avatar}" alt="${artist.name}" class="is-spotify-art" loading="lazy">`
                : '<span class="top-artist-initial" aria-hidden="true">' + artist.name.charAt(0) + '</span>'}
              <span class="top-artist-name">${artist.name}</span>
            </a>
          `).join('')}
        </div>` : ''}

      ${this.topTracks.length ? `
        <ol class="top-tracks-list">
          ${this.topTracks.slice(0, 5).map((track, i) => `
            <li class="top-track-row">
              <span class="top-track-rank">${String(i + 1).padStart(2, '0')}</span>
              <span class="top-track-meta">
                <span class="top-track-title">${track.title}</span>
                <span class="top-track-artist">${track.artist}</span>
              </span>
              ${hasMoodData(track)
                ? `<span class="badge-mood">${track.mood}</span>`
                : '<span class="badge-mood is-unavailable" title="Mood analysis unavailable">—</span>'}
            </li>
          `).join('')}
        </ol>` : ''}
    `;
  }

  /* ==================================================================
     PERSONALITY — mood insights first, Spotify evidence layered on
     ================================================================== */

  computePersonality() {
    const analysed = this.history.map((h) => h.track).filter(hasMoodData);

    if (!analysed.length) {
      this.renderUnknownPersonality();
      return;
    }

    const avgEnergy = Math.round(analysed.reduce((a, t) => a + t.energy, 0) / analysed.length);
    const avgValence = Math.round(analysed.reduce((a, t) => a + t.valence, 0) / analysed.length);

    const moodCounts = {};
    analysed.forEach((t) => {
      moodCounts[t.mood] = (moodCounts[t.mood] || 0) + 1;
    });

    let topMood = 'Dreamy';
    let maxCount = 0;
    Object.entries(moodCounts).forEach(([mood, count]) => {
      if (count > maxCount) {
        maxCount = count;
        topMood = mood;
      }
    });

    const uniqueIds = new Set(analysed.map((t) => t.id));
    const diversity = Math.min(100, Math.round((uniqueIds.size / analysed.length) * 80 + 20));

    if (this.pEnergy) this.pEnergy.textContent = `${avgEnergy}%`;
    if (this.pValence) this.pValence.textContent = `${avgValence}%`;
    if (this.pMood) this.pMood.textContent = topMood;
    if (this.pDiversity) this.pDiversity.textContent = `${diversity}/100`;

    const { archetype, summary } = this.deriveArchetype(avgEnergy, avgValence);
    if (this.pTitle) this.pTitle.textContent = archetype;
    if (this.pSummary) this.pSummary.textContent = `“${summary}${this.spotifyEvidence()}”`;
  }

  /**
   * When mood values exist for none of the tracks on screen, say so rather
   * than computing an archetype from nothing.
   */
  renderUnknownPersonality() {
    if (this.pEnergy) this.pEnergy.textContent = '—';
    if (this.pValence) this.pValence.textContent = '—';
    if (this.pMood) this.pMood.textContent = '—';
    if (this.pDiversity) this.pDiversity.textContent = '—';

    const genreLine = this.topGenres().slice(0, 3).join(', ');

    if (this.pTitle) {
      this.pTitle.textContent = this.topArtists.length ? 'Your Spotify Signature' : 'Awaiting Mood Data';
    }
    if (this.pSummary) {
      this.pSummary.textContent = this.topArtists.length
        ? `“Built from your real Spotify listening${genreLine ? ` — ${genreLine}` : ''}. Mood Sync's energy and valence readings need tracks from its own library, or the Mood Sync Estimate switched on in the connection panel.”`
        : '“Play a few records and Mood Sync will read the emotional shape of your session.”';
    }
  }

  deriveArchetype(avgEnergy, avgValence) {
    if (avgEnergy > 75 && avgValence > 70) {
      return {
        archetype: 'The Sunlit Optimist',
        summary: 'Your listening sessions are filled with radiant tempo, uplifting acoustic textures, and celebratory harmonic resonance.'
      };
    }
    if (avgValence < 45 && avgEnergy < 50) {
      return {
        archetype: 'The Midnight Wanderer',
        summary: 'You find deep sanctuary in minor-key acoustics, introspective nocturnal pianos, and tape-saturated warmth.'
      };
    }
    if (avgEnergy > 70 && avgValence <= 60) {
      return {
        archetype: 'The Kinetic Architect',
        summary: 'You seek driving polyrhythms and structured analog modular momentum that fuels creative focus.'
      };
    }
    if (avgEnergy < 45 && avgValence >= 60) {
      return {
        archetype: 'The Botanical Meditator',
        summary: 'You immerse in quiet acoustic woodwinds, gentle harp glides, and the calm cadence of natural stillness.'
      };
    }
    return {
      archetype: 'The Velvet Dreamer',
      summary: 'You gravitate toward atmospheric, harmonic arrangements with a soothing tempo and an emotionally evocative, nostalgic edge.'
    };
  }

  /** One clause of real Spotify evidence appended to the mood-derived summary. */
  spotifyEvidence() {
    if (this.mode !== 'spotify') return '';
    const genres = this.topGenres().slice(0, 2);
    const artist = this.topArtists[0];
    if (!genres.length && !artist) return '';

    const parts = [];
    if (artist) parts.push(`${artist.name} leads your rotation`);
    if (genres.length) parts.push(`${genres.join(' and ')} run through it`);
    return ` On Spotify, ${parts.join(', and ')}.`;
  }

  topGenres() {
    const counts = {};
    this.topArtists.forEach((artist) => {
      (artist.genres || []).forEach((g) => {
        counts[g] = (counts[g] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([genre]) => genre);
  }
}

export const historyController = new HistoryController();
