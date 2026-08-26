/**
 * Mood Sync — Focus Mode Timer & Wind Down Experience
 * Distraction-free countdown listening timer with circular SVG progress ring.
 */

import { player } from './player.js';
import { queueController } from './queue.js';

class FocusController {
  constructor() {
    this.overlay = document.getElementById('focusOverlay');
    this.btnOpen = document.getElementById('btnFocusMode');
    this.btnClose = document.getElementById('btnCloseFocus');
    this.timeDisplay = document.getElementById('focusTimeDisplay');
    this.progressRing = document.getElementById('focusTimerProgress');
    this.focusTrackTitle = document.getElementById('focusTrackTitle');
    this.focusTrackArtist = document.getElementById('focusTrackArtist');

    // Controls inside focus mode
    this.btnPlay = document.getElementById('btnFocusPlay');
    this.btnPrev = document.getElementById('btnFocusPrev');
    this.btnNext = document.getElementById('btnFocusNext');

    // Timer state
    this.totalSeconds = 25 * 60;
    this.remainingSeconds = 25 * 60;
    this.timerInterval = null;
    this.isTimerRunning = false;
    this.CIRCUMFERENCE = 2 * Math.PI * 130; // 816.81
  }

  init() {
    this.setupEventListeners();
    this.updateTrackInfo(player.currentTrack);
  }

  setupEventListeners() {
    if (this.btnOpen) {
      this.btnOpen.addEventListener('click', () => this.open());
    }

    if (this.btnClose) {
      this.btnClose.addEventListener('click', () => this.close());
    }

    // Preset buttons (15, 25, 45, 60 min)
    const presetButtons = document.querySelectorAll('.focus-presets-row .btn-mood-filter');
    presetButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        presetButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const mins = parseInt(btn.dataset.minutes, 10);
        this.setDuration(mins);
      });
    });

    // Transport buttons in focus mode
    if (this.btnPlay) this.btnPlay.addEventListener('click', () => player.togglePlay());
    if (this.btnPrev) this.btnPrev.addEventListener('click', () => player.prev());
    if (this.btnNext) this.btnNext.addEventListener('click', () => player.next());

    document.addEventListener('moodsync:trackchange', (e) => {
      this.updateTrackInfo(e.detail.track);
    });

    // Wind Down mode button
    const btnWindDown = document.getElementById('btnWindDownToggle');
    if (btnWindDown) {
      btnWindDown.addEventListener('click', () => {
        document.body.classList.toggle('wind-down-active');
        btnWindDown.classList.toggle('active');
        const isActive = document.body.classList.contains('wind-down-active');
        btnWindDown.querySelector('span').textContent = isActive ? '✓ Wind Down Active' : 'Wind Down Mode';
      });
    }
  }

  open() {
    if (!this.overlay) return;
    this.overlay.classList.add('is-active');
    this.startTimer();
    if (!player.isPlaying) player.play();
  }

  close() {
    if (!this.overlay) return;
    this.overlay.classList.remove('is-active');
    this.pauseTimer();
  }

  setDuration(minutes) {
    this.totalSeconds = minutes * 60;
    this.remainingSeconds = this.totalSeconds;
    this.updateDisplay();
  }

  startTimer() {
    this.pauseTimer();
    this.isTimerRunning = true;
    this.timerInterval = setInterval(() => {
      if (this.remainingSeconds > 0) {
        this.remainingSeconds -= 1;
        this.updateDisplay();
      } else {
        this.pauseTimer();
        player.pause();
        // A toast rather than a blocking alert — this is a calm listening app.
        queueController.showToast('Focus session complete. Take a mindful breath.');
      }
    }, 1000);
  }

  pauseTimer() {
    this.isTimerRunning = false;
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  updateDisplay() {
    const mins = Math.floor(this.remainingSeconds / 60);
    const secs = this.remainingSeconds % 60;
    if (this.timeDisplay) {
      this.timeDisplay.textContent = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    if (this.progressRing) {
      const fraction = this.remainingSeconds / this.totalSeconds;
      const offset = this.CIRCUMFERENCE * (1 - fraction);
      this.progressRing.style.strokeDashoffset = offset;
    }
  }

  updateTrackInfo(track) {
    if (!track) return;
    if (this.focusTrackTitle) this.focusTrackTitle.textContent = track.title;
    if (this.focusTrackArtist) this.focusTrackArtist.textContent = track.artist;
  }
}

export const focusController = new FocusController();
