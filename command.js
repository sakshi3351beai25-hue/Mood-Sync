/**
 * Mood Sync — Command Palette (Cmd + K)
 * Keyboard-driven navigation and action launcher.
 */

import { player } from './player.js';
import { queueController } from './queue.js';
import { searchController } from './search.js';
import { focusController } from './focus.js';

class CommandController {
  constructor() {
    this.modal = document.getElementById('commandModal');
    this.input = document.getElementById('commandInput');
    this.resultsList = document.getElementById('commandResultsList');
    this.btnOpen = document.getElementById('btnOpenCommandPalette');
    this.selectedIndex = 0;

    this.commands = [
      { id: 'play_pause', title: 'Play / Pause Turntable', shortcut: 'Space', action: () => player.togglePlay() },
      { id: 'next_track', title: 'Next Record', shortcut: '→', action: () => player.next() },
      { id: 'prev_track', title: 'Previous Record', shortcut: '←', action: () => player.prev() },
      { id: 'open_queue', title: 'Open Playback Queue', shortcut: 'Q', action: () => queueController.open() },
      { id: 'open_search', title: 'Search Music Archive', shortcut: 'M', action: () => searchController.open() },
      { id: 'enter_focus', title: 'Start Focus Mode (25 min)', shortcut: 'F', action: () => focusController.open() },
      { id: 'open_customizer', title: 'Customize Turntable Finish', shortcut: '', action: () => document.getElementById('btnThemeCustomizer')?.click() },
      { id: 'open_share', title: 'Create Shareable Mood Card', shortcut: '', action: () => document.getElementById('btnShareMood')?.click() },
      { id: 'nav_turntable', title: 'Scroll to Turntable Hero', shortcut: '', action: () => document.getElementById('hero-turntable')?.scrollIntoView({ behavior: 'smooth' }) },
      { id: 'nav_mood', title: 'Scroll to Mood Intelligence', shortcut: '', action: () => document.getElementById('mood-experience')?.scrollIntoView({ behavior: 'smooth' }) },
      { id: 'nav_collection', title: 'Scroll to Record Shelf', shortcut: '', action: () => document.getElementById('collection-section')?.scrollIntoView({ behavior: 'smooth' }) },
      { id: 'nav_artists', title: 'Scroll to Artists', shortcut: '', action: () => document.getElementById('artists-section')?.scrollIntoView({ behavior: 'smooth' }) },
      { id: 'nav_personality', title: 'View Listening Personality', shortcut: '', action: () => document.getElementById('history-personality')?.scrollIntoView({ behavior: 'smooth' }) }
    ];
  }

  init() {
    this.setupEventListeners();
  }

  setupEventListeners() {
    if (this.btnOpen) {
      this.btnOpen.addEventListener('click', () => this.open());
    }

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    if (this.input) {
      this.input.addEventListener('input', (e) => this.render(e.target.value));
      this.input.addEventListener('keydown', (e) => this.handleKeydown(e));
    }
  }

  open() {
    if (!this.modal) return;
    this.modal.classList.add('is-active');
    this.selectedIndex = 0;
    if (this.input) {
      this.input.value = '';
      this.input.focus();
    }
    this.render('');
  }

  close() {
    if (this.modal) {
      this.modal.classList.remove('is-active');
    }
  }

  handleKeydown(e) {
    const items = this.resultsList ? this.resultsList.querySelectorAll('.palette-item') : [];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.selectedIndex = (this.selectedIndex + 1) % items.length;
      this.updateSelection(items);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.selectedIndex = (this.selectedIndex - 1 + items.length) % items.length;
      this.updateSelection(items);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[this.selectedIndex]) {
        items[this.selectedIndex].click();
      }
    } else if (e.key === 'Escape') {
      this.close();
    }
  }

  updateSelection(items) {
    items.forEach((item, idx) => {
      item.classList.toggle('is-selected', idx === this.selectedIndex);
      if (idx === this.selectedIndex) {
        item.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  render(query = '') {
    if (!this.resultsList) return;
    const q = query.trim().toLowerCase();
    const matches = q === '' ? this.commands : this.commands.filter(c => c.title.toLowerCase().includes(q));

    this.resultsList.innerHTML = '';
    this.selectedIndex = 0;

    if (matches.length === 0) {
      this.resultsList.innerHTML = `<li style="padding: 16px; font-style: italic; color: var(--color-text-muted); text-align: center;">No command found for "${query}"</li>`;
      return;
    }

    matches.forEach((cmd, idx) => {
      const li = document.createElement('li');
      li.className = `palette-item ${idx === 0 ? 'is-selected' : ''}`;
      li.setAttribute('role', 'option');

      li.innerHTML = `
        <span>${cmd.title}</span>
        ${cmd.shortcut ? `<span class="palette-shortcut-badge">${cmd.shortcut}</span>` : ''}
      `;

      li.addEventListener('click', () => {
        this.close();
        cmd.action();
      });

      this.resultsList.appendChild(li);
    });
  }
}

export const commandController = new CommandController();
