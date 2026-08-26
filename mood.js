/**
 * Mood Sync — Realtime Mood Intelligence & 2D Mood Map
 * ====================================================
 * Manages the mood gauges, dynamic ambient lighting, the interactive 2D
 * valence/energy plane, the session journey curve and the rule-based mood
 * recommendations.
 *
 * The one rule that governs this module: a number is only ever shown when
 * Mood Sync genuinely has it. Demo tracks carry hand-authored values; Spotify
 * tracks either match the local library, carry a clearly-labelled Mood Sync
 * Estimate, or read "Mood analysis unavailable". Nothing is invented, and
 * nothing here is ever attributed to Spotify.
 */

import { TRACKS } from './data.js';
import { player } from './player.js';
import { hasMoodData, MOOD_SOURCE } from './spotify-adapter.js';

const UNKNOWN = '—';

class MoodController {
  constructor() {
    this.sessionHistory = [];

    // DOM Elements
    this.gaugeEnergyVal = document.getElementById('gaugeEnergyVal');
    this.gaugeEnergyFill = document.getElementById('gaugeEnergyFill');
    this.gaugeValenceVal = document.getElementById('gaugeValenceVal');
    this.gaugeValenceFill = document.getElementById('gaugeValenceFill');
    this.gaugeTempoVal = document.getElementById('gaugeTempoVal');
    this.gaugeTempoFill = document.getElementById('gaugeTempoFill');

    this.heroMoodPill = document.getElementById('heroMoodPill');
    this.heroMoodName = document.getElementById('heroMoodName');
    this.heroMoodDesc = document.getElementById('heroMoodDesc');
    this.heroMoodSource = document.getElementById('heroMoodSource');

    this.moodSourceNote = document.getElementById('moodSourceNote');
    this.mapNodesContainer = document.getElementById('mapNodesContainer');
    this.recommendationsRow = document.getElementById('recommendationsRow');
    this.journeySvg = document.getElementById('journeySvg');
    this.journeyLinePath = document.getElementById('journeyLinePath');
    this.journeyAreaPath = document.getElementById('journeyAreaPath');
    this.sessionTracksCount = document.getElementById('sessionTracksCount');
  }

  init() {
    this.renderMoodMap();
    this.setupEventListeners();
    this.updateMoodDisplay(player.currentTrack);
    // player.init() broadcasts before this controller subscribes, so seed the
    // journey with whatever is already on the platter.
    this.recordSessionPoint(player.currentTrack);
  }

  setupEventListeners() {
    document.addEventListener('moodsync:trackchange', (e) => {
      this.updateMoodDisplay(e.detail.track);
      this.highlightActiveMapNode(e.detail.track.id);
      this.recordSessionPoint(e.detail.track);
    });

    // Recommendations chip click handlers
    if (this.recommendationsRow) {
      this.recommendationsRow.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-mood-filter');
        if (!btn) return;

        this.recommendationsRow.querySelectorAll('.btn-mood-filter').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        this.handleRecommendation(btn.dataset.recom);
      });
    }
  }

  /* ==================================================================
     GAUGES & HERO PILL
     ================================================================== */

  updateMoodDisplay(track) {
    if (!track) return;

    const known = hasMoodData(track);
    const isEstimate = track.moodSource === MOOD_SOURCE.ESTIMATE;

    this.setGauge(this.gaugeEnergyVal, this.gaugeEnergyFill, track.energy, (v) => `${v}%`, (v) => v);
    this.setGauge(this.gaugeValenceVal, this.gaugeValenceFill, track.valence, (v) => `${v}%`, (v) => v);

    // Tempo is never estimated — an unmatched Spotify track simply has none.
    this.setGauge(
      this.gaugeTempoVal,
      this.gaugeTempoFill,
      track.tempo,
      (v) => `${v}<span class="gauge-unit">BPM</span>`,
      (v) => Math.min(100, Math.max(0, ((v - 60) / 100) * 100)),
      true
    );

    if (this.heroMoodName) {
      this.heroMoodName.textContent = known ? track.mood : 'Mood unavailable';
    }

    if (this.heroMoodDesc) {
      this.heroMoodDesc.textContent = known
        ? `“${track.description}”`
        : track.moodBasis || 'Mood data is not available for this track.';
    }

    if (this.heroMoodSource) {
      if (track.source === 'spotify' && track.moodSourceLabel) {
        this.heroMoodSource.hidden = false;
        this.heroMoodSource.textContent = track.moodSourceLabel;
        this.heroMoodSource.dataset.moodSource = track.moodSource;
      } else {
        this.heroMoodSource.hidden = true;
      }
    }

    if (this.heroMoodPill) {
      this.heroMoodPill.classList.toggle('is-unavailable', !known);
      this.heroMoodPill.classList.toggle('is-estimate', isEstimate);
    }

    if (this.moodSourceNote) {
      if (!known && track.source === 'spotify') {
        this.moodSourceNote.hidden = false;
        this.moodSourceNote.textContent = track.moodBasis || 'Mood analysis unavailable for this track.';
      } else if (isEstimate) {
        this.moodSourceNote.hidden = false;
        this.moodSourceNote.textContent = track.moodBasis;
      } else {
        this.moodSourceNote.hidden = true;
      }
    }

    this.updateAmbientAura(track);
  }

  /** Writes one gauge, rendering an em dash rather than a zero when unknown. */
  setGauge(valueEl, fillEl, value, formatValue, toPercent, allowHtml = false) {
    const known = value != null;
    if (valueEl) {
      if (known && allowHtml) valueEl.innerHTML = formatValue(value);
      else valueEl.textContent = known ? formatValue(value) : UNKNOWN;
      valueEl.classList.toggle('is-unknown', !known);
    }
    if (fillEl) {
      fillEl.style.width = known ? `${toPercent(value)}%` : '0%';
      fillEl.parentElement && fillEl.parentElement.classList.toggle('is-unknown', !known);
    }
  }

  /** Ambient room lighting reacts to mood; a neutral wash when there is none. */
  updateAmbientAura(track) {
    const root = document.documentElement;

    if (!hasMoodData(track)) {
      root.style.setProperty('--mood-aura-1', 'rgba(163, 163, 128, 0.14)');
      root.style.setProperty('--mood-aura-2', 'rgba(239, 235, 224, 0.18)');
      return;
    }

    const accent = track.accentColor || 'rgb(216, 164, 143)';
    const opacity1 = (track.energy / 100) * 0.25 + 0.1;
    const opacity2 = (track.valence / 100) * 0.25 + 0.1;

    root.style.setProperty('--mood-aura-1', accent.replace('rgb', 'rgba').replace(')', `, ${opacity1})`));
    root.style.setProperty('--mood-aura-2', `rgba(215, 206, 147, ${opacity2})`);
  }

  /* ==================================================================
     2D MOOD MAP
     ================================================================== */

  renderMoodMap() {
    if (!this.mapNodesContainer) return;
    this.mapNodesContainer.innerHTML = '';

    TRACKS.forEach((track) => {
      this.mapNodesContainer.appendChild(this.buildMapNode(track));
    });
  }

  buildMapNode(track, isLive = false) {
    const xPercent = Math.max(6, Math.min(94, track.valence));
    const yPercent = Math.max(8, Math.min(92, 100 - track.energy));

    const node = document.createElement('div');
    node.className = `map-track-node ${track.id === player.currentTrack.id ? 'active-now' : ''} ${isLive ? 'is-live' : ''}`;
    node.id = `mapNode_${track.id}`;
    node.style.left = `${xPercent}%`;
    node.style.top = `${yPercent}%`;
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', `${track.title} by ${track.artist}`);

    node.innerHTML = `
      <div class="map-node-tooltip">
        <strong>${track.title}</strong>
        <span>${track.artist} • ${track.mood}</span>
        <span class="map-node-metrics">Energy ${track.energy}% · Valence ${track.valence}%</span>
      </div>
    `;

    if (!isLive) {
      const activate = () => player.loadTrackById(track.id, true);
      node.addEventListener('click', activate);
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });
    }

    return node;
  }

  highlightActiveMapNode(trackId) {
    if (!this.mapNodesContainer) return;
    this.mapNodesContainer.querySelectorAll('.map-track-node').forEach((n) => n.classList.remove('active-now'));

    // Drop any previous live Spotify marker before plotting a new one.
    const previousLive = this.mapNodesContainer.querySelector('.map-track-node.is-live');
    if (previousLive) previousLive.remove();

    const track = player.currentTrack;

    // A Spotify track that matched the local library is already on the plane;
    // light up that node rather than plotting the same song twice.
    const nodeId = track && track.localMatchId != null ? track.localMatchId : trackId;

    const active = document.getElementById(`mapNode_${nodeId}`);
    if (active) {
      active.classList.add('active-now');
      return;
    }

    // An unmatched Spotify track with usable values earns a temporary point.
    if (track && track.id === trackId && hasMoodData(track) && track.source === 'spotify') {
      const node = this.buildMapNode(track, true);
      node.classList.add('active-now');
      this.mapNodesContainer.appendChild(node);
    }
  }

  /* ==================================================================
     SESSION JOURNEY
     ================================================================== */

  recordSessionPoint(track) {
    // Only tracks with real mood values can sit on an emotional trajectory.
    if (!hasMoodData(track)) {
      this.updateSessionCount();
      return;
    }

    this.sessionHistory.push({
      title: track.title,
      energy: track.energy,
      valence: track.valence,
      timestamp: Date.now()
    });

    this.updateSessionCount();
    this.drawJourneyCurve();
  }

  updateSessionCount() {
    if (!this.sessionTracksCount) return;
    const n = this.sessionHistory.length;
    this.sessionTracksCount.textContent = n === 0
      ? 'Awaiting mood data'
      : `${n} Track${n === 1 ? '' : 's'} Analysed`;
  }

  drawJourneyCurve() {
    if (!this.journeyLinePath || !this.journeyAreaPath) return;

    const count = this.sessionHistory.length;

    if (count === 0) {
      this.journeyLinePath.setAttribute('d', 'M0,70 L800,70');
      this.journeyAreaPath.setAttribute('d', 'M0,120 L0,70 L800,70 L800,120 Z');
      return;
    }

    if (count < 2) {
      const initialY = 110 - (this.sessionHistory[0].energy / 100) * 80;
      this.journeyLinePath.setAttribute('d', `M0,${initialY} L800,${initialY}`);
      this.journeyAreaPath.setAttribute('d', `M0,120 L0,${initialY} L800,${initialY} L800,120 Z`);
      return;
    }

    const points = this.sessionHistory.map((item, idx) => ({
      x: (idx / (count - 1)) * 800,
      y: 110 - (item.energy / 100) * 80
    }));

    let d = `M${points[0].x},${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev.x + curr.x) / 2;
      d += ` C${midX},${prev.y} ${midX},${curr.y} ${curr.x},${curr.y}`;
    }

    this.journeyLinePath.setAttribute('d', d);
    this.journeyAreaPath.setAttribute('d', `${d} L800,120 L0,120 Z`);
  }

  /* ==================================================================
     RULE-BASED MOOD FLOW
     ================================================================== */

  handleRecommendation(type) {
    const current = player.currentTrack;
    // Without mood values there is no "here" to move from; use the library median.
    const reference = hasMoodData(current) ? current : { id: null, energy: 55, valence: 60, mood: 'Dreamy' };

    let candidates = TRACKS.filter((t) => t.id !== reference.id);

    if (type === 'stay') {
      candidates.sort((a, b) => Math.abs(a.energy - reference.energy) - Math.abs(b.energy - reference.energy));
    } else if (type === 'energy-up') {
      const higher = candidates.filter((t) => t.energy > reference.energy);
      candidates = higher.length ? higher : candidates;
      candidates.sort((a, b) => b.energy - a.energy);
    } else if (type === 'mellow') {
      const lower = candidates.filter((t) => t.energy < reference.energy);
      candidates = lower.length ? lower : candidates;
      candidates.sort((a, b) => a.energy - b.energy);
    } else if (type === 'emotional') {
      const emotional = candidates.filter((t) => t.mood === 'Melancholic' || t.mood === 'Dreamy');
      candidates = emotional.length ? emotional : candidates;
    }

    if (candidates.length > 0) {
      player.loadTrackById(candidates[0].id, true);
    }
  }
}

export const moodController = new MoodController();
