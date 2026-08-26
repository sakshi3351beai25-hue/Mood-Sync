/**
 * Mood Sync — Turntable Theme & Player Customizer
 * Allows changing vinyl disc finish and center label aesthetics within the 5 brand colors.
 */

class ThemeController {
  constructor() {
    this.modal = document.getElementById('themeModal');
    this.btnOpen = document.getElementById('btnThemeCustomizer');
    this.btnClose = document.getElementById('btnCloseTheme');
    this.btnSave = document.getElementById('btnSaveTheme');

    this.vinylGrid = document.getElementById('vinylFinishGrid');
    this.labelGrid = document.getElementById('labelStyleGrid');
    this.vinylDisc = document.getElementById('vinylRecord');

    this.currentVinyl = 'obsidian';
    this.currentLabel = 'artwork';
  }

  init() {
    this.loadSavedTheme();
    this.setupEventListeners();
  }

  setupEventListeners() {
    if (this.btnOpen) {
      this.btnOpen.addEventListener('click', () => this.open());
    }

    if (this.btnClose) {
      this.btnClose.addEventListener('click', () => this.close());
    }

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.close();
      });
    }

    if (this.vinylGrid) {
      this.vinylGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.theme-preset-btn');
        if (!btn) return;
        this.vinylGrid.querySelectorAll('.theme-preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentVinyl = btn.dataset.vinyl;
        this.applyTheme();
      });
    }

    if (this.labelGrid) {
      this.labelGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.theme-preset-btn');
        if (!btn) return;
        this.labelGrid.querySelectorAll('.theme-preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentLabel = btn.dataset.label;
        this.applyTheme();
      });
    }

    if (this.btnSave) {
      this.btnSave.addEventListener('click', () => {
        this.saveTheme();
        this.close();
      });
    }
  }

  open() {
    if (this.modal) this.modal.classList.add('is-active');
  }

  close() {
    if (this.modal) this.modal.classList.remove('is-active');
  }

  applyTheme() {
    this.applyLabelStyle();
    if (!this.vinylDisc) return;

    if (this.currentVinyl === 'obsidian') {
      this.vinylDisc.style.background = 'radial-gradient(circle, #1b1b19 0%, #252522 18%, #181816 20%, #2c2c28 35%, #181816 37%, #2a2a26 55%, #181816 57%, #282824 75%, #141412 100%)';
    } else if (this.currentVinyl === 'olive') {
      this.vinylDisc.style.background = 'radial-gradient(circle, #2d3326 0%, #3e4435 18%, #20241a 20%, #48503e 35%, #1c2016 37%, #3a4232 55%, #181c14 100%)';
    } else if (this.currentVinyl === 'golden') {
      this.vinylDisc.style.background = 'radial-gradient(circle, #3d3923 0%, #524d30 18%, #292616 20%, #5c5636 35%, #242213 37%, #454026 55%, #1f1d10 100%)';
    } else if (this.currentVinyl === 'rose') {
      this.vinylDisc.style.background = 'radial-gradient(circle, #3d2a26 0%, #543934 18%, #291a17 20%, #5e413b 35%, #241513 37%, #47302c 55%, #1f110f 100%)';
    }
  }

  /**
   * The centre label finish. The picker offered three options but only the
   * disc finish was ever applied; this makes the label choice real.
   */
  applyLabelStyle() {
    const label = document.getElementById('vinylCenterLabel');
    if (!label) return;
    label.dataset.labelStyle = this.currentLabel;
  }

  saveTheme() {
    try {
      localStorage.setItem('moodsync_theme_settings', JSON.stringify({
        vinyl: this.currentVinyl,
        label: this.currentLabel
      }));
    } catch (e) {
      console.warn('LocalStorage unavailable for theme', e);
    }
  }

  loadSavedTheme() {
    try {
      const saved = localStorage.getItem('moodsync_theme_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        this.currentVinyl = parsed.vinyl || 'obsidian';
        this.currentLabel = parsed.label || 'artwork';
      }
    } catch (e) {
      console.warn('Theme restore error', e);
    }

    this.applyTheme();
    this.markActivePresets();
  }

  /** Reflects the restored choice in the picker, not just on the deck. */
  markActivePresets() {
    if (this.vinylGrid) {
      this.vinylGrid.querySelectorAll('.theme-preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.vinyl === this.currentVinyl);
      });
    }
    if (this.labelGrid) {
      this.labelGrid.querySelectorAll('.theme-preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.label === this.currentLabel);
      });
    }
  }
}

export const themeController = new ThemeController();
