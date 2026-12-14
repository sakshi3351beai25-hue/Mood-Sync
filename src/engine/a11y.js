/**
 * Mood Sync — Accessibility Primitives
 * Modal dialog stack (inert background, Esc, focus restore), polite live announcer,
 * and the shared keyboard model for the tonearm and scrubber seek sliders.
 */

import { player } from './player.js';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

class DialogManager {
  constructor() {
    this.stack = []; // [{ el, opener, onEscape }]
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.stack.length === 0) return;
      e.preventDefault();
      this.stack[this.stack.length - 1].onEscape();
    });
  }

  isOpen() {
    return this.stack.length > 0;
  }

  // onEscape should run the owning controller's close(), which calls dialogs.close(el)
  open(el, { initialFocus = null, onEscape } = {}) {
    if (!el || this.stack.some(entry => entry.el === el)) return;
    this.stack.push({ el, opener: document.activeElement, onEscape: onEscape || (() => this.close(el)) });
    this.syncInert();
    el.classList.add('is-active');
    const target = initialFocus || el.querySelector(FOCUSABLE);
    if (target) target.focus();
  }

  close(el) {
    const idx = this.stack.findIndex(entry => entry.el === el);
    if (idx === -1) return;
    const [entry] = this.stack.splice(idx, 1);
    el.classList.remove('is-active');
    this.syncInert();
    if (entry.opener && entry.opener.isConnected && typeof entry.opener.focus === 'function') {
      entry.opener.focus();
    }
  }

  // Only the top-most dialog stays interactive; everything else on the page goes inert
  syncInert() {
    const top = this.stack.length ? this.stack[this.stack.length - 1].el : null;
    Array.from(document.body.children).forEach(child => {
      if (child.tagName === 'SCRIPT' || child.id === 'liveAnnouncer') return;
      const isDialog = child.matches('.modal-overlay, .focus-overlay');
      child.inert = top ? child !== top : isDialog;
    });
  }
}

export const dialogs = new DialogManager();

// Polite screen-reader announcements (track changes, toasts, completion states)
export function announce(message) {
  const region = document.getElementById('liveAnnouncer');
  if (!region) return;
  region.textContent = '';
  setTimeout(() => { region.textContent = message; }, 60);
}

// Keyboard seeking shared by the tonearm and the scrubber (ARIA slider pattern)
const SEEK_STEP = 5;
const SEEK_PAGE = 30;

export function handleSeekKeys(e) {
  // Shift+arrows belong to the global "next/previous record" shortcut, even from a slider
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  const now = player.currentTime;
  let target = null;

  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      target = now + SEEK_STEP; break;
    case 'ArrowLeft':
    case 'ArrowDown':
      target = now - SEEK_STEP; break;
    case 'PageUp':
      target = now + SEEK_PAGE; break;
    case 'PageDown':
      target = now - SEEK_PAGE; break;
    case 'Home':
      target = 0; break;
    case 'End':
      target = Math.max(0, player.duration - 1); break;
    case ' ':
    case 'Enter':
      e.preventDefault();
      player.togglePlay();
      return true;
    default:
      return false;
  }

  e.preventDefault();
  player.seekToSeconds(target);
  return true;
}

export function seekValueText(seconds, { lifted = false } = {}) {
  const position = `${player.formatTime(Math.floor(seconds))} of ${player.formatTime(player.duration)}`;
  return lifted ? `Needle lifted, ${position}` : position;
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
