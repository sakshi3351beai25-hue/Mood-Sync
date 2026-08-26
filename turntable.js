/**
 * Mood Sync — Virtual Turntable & Interactive Tonearm
 * ===================================================
 * Platter rotation, needle drop and lift, and pointer-driven seeking.
 *
 * Tonearm motion is treated as a physical object rather than a slider:
 *   • a critically-damped spring integrates toward the target angle
 *   • the arm lifts fractionally off the record before it travels, and
 *     settles back down when it arrives (the `is-lifted` class)
 *   • dragging is 1:1 and undamped, because your hand is the physics
 *   • returning to the rest stand is a slower, heavier movement than a seek
 *
 * All of it is CSS transitions plus a requestAnimationFrame integrator —
 * no animation library.
 */

import { player } from './player.js';

class TurntableController {
  constructor() {
    this.deck = document.getElementById('turntableDeck');
    this.platter = document.getElementById('turntablePlatter');
    this.vinyl = document.getElementById('vinylRecord');
    this.tonearm = document.getElementById('tonearmAssembly');
    this.tooltip = document.getElementById('tonearmTooltip');
    this.led = document.getElementById('deckLed');
    this.ledText = document.getElementById('deckLedText');
    this.labelTitle = document.getElementById('labelTrackTitle');
    this.labelArtist = document.getElementById('labelTrackArtist');
    this.labelArtBg = document.getElementById('labelArtBg');
    this.labelSide = document.getElementById('labelSideText');

    // Angle mapping
    this.REST_ANGLE = 0;        // Parked on the tonearm stand
    this.LEAD_IN_ANGLE = 16;    // Outer edge of the vinyl (0% progress)
    this.RUNOUT_ANGLE = 35;     // Inner runout groove (100% progress)

    this.isDragging = false;
    this.currentAngle = this.REST_ANGLE;
    this.targetAngle = this.REST_ANGLE;
    this.velocity = 0;
    this.wasPlayingBeforeDrag = false;
    this.rafId = null;
    this.liftTimer = null;
    this.springDeadline = 0;

    // Spring constants. Chosen so a seek lands in ~450ms without overshoot.
    this.STIFFNESS = 110;
    this.DAMPING = 21;
    this.SETTLE_EPSILON = 0.02;
  }

  init() {
    this.setupEventListeners();
    this.updateTrackLabel(player.currentTrack);
    this.setAngleImmediate(this.REST_ANGLE);
  }

  setupEventListeners() {
    document.addEventListener('moodsync:trackchange', (e) => {
      this.updateTrackLabel(e.detail.track);
    });

    document.addEventListener('moodsync:playstate', (e) => {
      this.updatePlayState(e.detail.isPlaying);
    });

    document.addEventListener('moodsync:timeupdate', (e) => {
      if (this.isDragging || !player.isPlaying) return;
      const progress = e.detail.progressPercent / 100;
      // Tracking the groove is a slow drift, not a spring; follow it directly.
      this.glideTo(this.calculateAngleFromProgress(progress));
    });

    // Interactive pointer dragging on the tonearm
    this.tonearm.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this.onPointerUp(e));

    // Keyboard seeking, since the tonearm is exposed as a slider
    this.tonearm.addEventListener('keydown', (e) => this.onKeyDown(e));

    // requestAnimationFrame is suspended in background tabs. Without this the
    // arm would freeze mid-travel — and stay lifted — until the tab returned.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.finishSpring();
    });

    // Platter click-to-seek fallback
    this.platter.addEventListener('click', (e) => {
      if (this.isDragging) return;
      const rect = this.platter.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      player.seekToRatio(ratio);
      if (!player.isPlaying) player.play();
    });

    // RPM speed switches
    const btn33 = document.getElementById('speed33');
    const btn45 = document.getElementById('speed45');
    if (btn33 && btn45) {
      btn33.addEventListener('click', () => this.setSpeed(btn33, btn45, '2.4s', '33⅓'));
      btn45.addEventListener('click', () => this.setSpeed(btn45, btn33, '1.7s', '45'));
    }
  }

  setSpeed(active, inactive, duration, label) {
    active.classList.add('active');
    active.setAttribute('aria-pressed', 'true');
    inactive.classList.remove('active');
    inactive.setAttribute('aria-pressed', 'false');
    this.vinyl.style.animationDuration = duration;
    this.rpmLabel = label;
    if (this.labelSide) this.labelSide.textContent = `SIDE A • ${label}`;
    if (player.isPlaying && this.ledText) this.ledText.textContent = `Spinning (${label})`;
  }

  /* ==================================================================
     LABEL
     ================================================================== */

  updateTrackLabel(track) {
    if (!track) return;
    if (this.labelTitle) this.labelTitle.textContent = track.title;
    if (this.labelArtist) this.labelArtist.textContent = track.artist;

    if (this.labelArtBg) {
      // Spotify artwork is shown whole elsewhere in the playback area. The
      // circular label would crop it, so Spotify tracks get the typographic
      // Mood Sync label instead of a cropped cover.
      const useArtwork = track.artwork && track.source !== 'spotify';
      this.labelArtBg.style.backgroundImage = useArtwork ? `url("${track.artwork}")` : 'none';
      this.labelArtBg.classList.toggle('is-typographic', !useArtwork);
    }

    if (this.vinyl) {
      this.vinyl.setAttribute('aria-label', `Vinyl record: ${track.title} by ${track.artist}`);
    }
  }

  /* ==================================================================
     PLAY STATE
     ================================================================== */

  updatePlayState(isPlaying) {
    const rpm = this.rpmLabel || '33⅓';

    if (isPlaying) {
      this.vinyl.classList.add('is-spinning');
      this.vinyl.classList.remove('is-paused');
      if (this.led) this.led.classList.add('playing');
      if (this.ledText) this.ledText.textContent = `Spinning (${rpm})`;

      const progress = player.duration ? player.currentTime / player.duration : 0;
      this.springTo(this.calculateAngleFromProgress(progress));
    } else {
      this.vinyl.classList.add('is-paused');
      if (this.led) this.led.classList.remove('playing');
      if (this.ledText) this.ledText.textContent = 'Paused';

      // Only park the arm when the record is genuinely back at the start.
      if (player.currentTime === 0) this.returnToRest();
    }
  }

  /* ==================================================================
     TONEARM PHYSICS
     ================================================================== */

  /** Instant placement, used for the initial paint. */
  setAngleImmediate(angle) {
    this.cancelSpring();
    this.currentAngle = angle;
    this.targetAngle = angle;
    this.velocity = 0;
    this.applyAngle(angle);
  }

  /**
   * Slow continuous tracking as the groove spirals inward. A CSS transition
   * is enough here and stays smooth at one update per second.
   */
  glideTo(angle) {
    this.targetAngle = angle;

    // A spring already in flight simply chases the newer target rather than
    // being cancelled or blocking the update.
    if (this.rafId) return;

    this.tonearm.classList.add('is-tracking');
    this.currentAngle = angle;
    this.applyAngle(angle);
  }

  /** Snaps to the target and tidies up — used whenever rAF cannot be trusted. */
  finishSpring() {
    this.cancelSpring();
    this.currentAngle = this.targetAngle;
    this.velocity = 0;
    this.applyAngle(this.currentAngle);
    this.setDown();
  }

  /** True when a spring cannot run: hidden tab, or reduced-motion preference. */
  shouldSkipAnimation() {
    return document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Deliberate movement — a seek, a needle drop. The arm lifts, travels under
   * spring damping, then sets back down.
   */
  springTo(angle, { lift = true } = {}) {
    this.targetAngle = angle;
    this.tonearm.classList.remove('is-tracking');

    if (this.shouldSkipAnimation()) {
      this.finishSpring();
      return;
    }

    if (lift) this.lift();

    // Refresh the deadline so a retarget mid-flight gets its full travel time.
    this.springDeadline = performance.now() + 1400;
    if (this.rafId) return;

    let lastTime = performance.now();

    const step = (now) => {
      // Clamp dt so a stalled frame does not fling the arm across the record.
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const displacement = this.targetAngle - this.currentAngle;
      const acceleration = displacement * this.STIFFNESS - this.velocity * this.DAMPING;

      this.velocity += acceleration * dt;
      this.currentAngle += this.velocity * dt;

      const settled = Math.abs(displacement) < this.SETTLE_EPSILON && Math.abs(this.velocity) < 0.1;

      // The deadline is a safety net: the arm always arrives, even if the
      // integrator is starved of frames.
      if (settled || now > this.springDeadline) {
        this.rafId = null;
        this.finishSpring();
        return;
      }

      this.applyAngle(this.currentAngle);
      this.rafId = requestAnimationFrame(step);
    };

    this.rafId = requestAnimationFrame(step);
  }

  /** Parking is heavier and slower than a seek — it is a different gesture. */
  returnToRest() {
    this.tonearm.classList.add('is-returning');
    this.springTo(this.REST_ANGLE);
    setTimeout(() => this.tonearm.classList.remove('is-returning'), 900);
  }

  cancelSpring() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  lift() {
    clearTimeout(this.liftTimer);
    this.tonearm.classList.add('is-lifted');
  }

  setDown() {
    clearTimeout(this.liftTimer);
    // A beat of hesitation before the stylus meets the groove.
    this.liftTimer = setTimeout(() => this.tonearm.classList.remove('is-lifted'), 90);
  }

  applyAngle(angle) {
    this.currentAngle = angle;
    this.tonearm.style.setProperty('--tonearm-angle', `${angle.toFixed(3)}deg`);
    this.tonearm.setAttribute('aria-valuenow', Math.round(this.calculateProgressFromAngle(angle) * 100));
  }

  calculateProgressFromAngle(angle) {
    if (angle <= this.LEAD_IN_ANGLE) return 0;
    if (angle >= this.RUNOUT_ANGLE) return 1;
    return (angle - this.LEAD_IN_ANGLE) / (this.RUNOUT_ANGLE - this.LEAD_IN_ANGLE);
  }

  calculateAngleFromProgress(progress) {
    return this.LEAD_IN_ANGLE + progress * (this.RUNOUT_ANGLE - this.LEAD_IN_ANGLE);
  }

  /* ==================================================================
     POINTER INTERACTION
     ================================================================== */

  onPointerDown(e) {
    e.preventDefault();
    this.cancelSpring();
    this.isDragging = true;
    this.velocity = 0;
    this.wasPlayingBeforeDrag = player.isPlaying;
    this.tonearm.classList.add('is-dragging', 'is-lifted');
    this.tonearm.classList.remove('is-tracking');
    this.tonearm.setPointerCapture(e.pointerId);
  }

  onPointerMove(e) {
    if (!this.isDragging) return;

    const rect = this.tonearm.getBoundingClientRect();
    const pivotX = rect.left + 55;
    const pivotY = rect.top + 45;

    const deltaX = e.clientX - pivotX;
    const deltaY = e.clientY - pivotY;

    let deg = Math.atan2(deltaX, deltaY) * (180 / Math.PI) * -1 + 180;
    if (deg > 180) deg -= 360;

    const clampedAngle = Math.max(this.REST_ANGLE, Math.min(this.RUNOUT_ANGLE + 3, deg));
    this.applyAngle(clampedAngle);

    const progress = this.calculateProgressFromAngle(clampedAngle);
    if (this.tooltip) {
      const onRest = clampedAngle <= this.LEAD_IN_ANGLE - 4;
      this.tooltip.textContent = onRest
        ? 'Release to lift the needle'
        : `Seek to ${player.formatTime(Math.floor(progress * player.duration))}`;
    }
  }

  onPointerUp() {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.tonearm.classList.remove('is-dragging');

    if (this.currentAngle <= this.LEAD_IN_ANGLE - 4) {
      // Set back on the rest stand — stop the record.
      player.pause();
      this.returnToRest();
      if (this.tooltip) this.tooltip.textContent = 'Drag needle to seek';
      return;
    }

    // Snap onto the nearest groove, then drop the stylus.
    const progress = this.calculateProgressFromAngle(this.currentAngle);
    player.seekToRatio(progress);
    this.springTo(this.calculateAngleFromProgress(progress), { lift: false });
    this.setDown();

    if (!player.isPlaying) player.play();
    if (this.tooltip) this.tooltip.textContent = 'Drag needle to seek';
  }

  onKeyDown(e) {
    const stepSeconds = e.shiftKey ? 30 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      player.seekToSeconds(player.currentTime + stepSeconds);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      player.seekToSeconds(player.currentTime - stepSeconds);
    } else if (e.key === 'Home') {
      e.preventDefault();
      player.seekToRatio(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      player.seekToRatio(0.99);
    }
  }
}

export const turntable = new TurntableController();
