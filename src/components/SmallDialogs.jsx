import { useEffect } from 'react';
import { sceneNames } from '../engine/scenes.js';
import { hasMood } from '../engine/library.js';
import { useAccount } from '../state/accountStore.js';
import { usePlayer } from '../state/engineStores.js';
import { setAppearance, ui, useTheme, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';
import { SECTIONS } from './Header.jsx';

const SHORTCUTS = [
  ['Play or pause', 'Space'],
  ['Next record', '⇧ →'],
  ['Previous record', '⇧ ←'],
  ['Like record', 'L'],
  ['Edit Up next', 'Q'],
  ['Search records', 'M'],
  ['Focus Mode', 'F'],
  ['Light or dark', 'D'],
  ['Commands', '⌘K / Ctrl+K'],
  ['Keyboard shortcuts', '?'],
  ['Close any panel', 'Esc']
];
const SEEK_SHORTCUTS = [
  ['Seek 5 seconds', '← →'],
  ['Seek 30 seconds', 'PgUp / PgDn'],
  ['Start or end of side', 'Home / End'],
  ['Drop or lift the needle', 'Space']
];

export function ShortcutsDialog() {
  const { open } = useUI();
  const close = () => ui.close('shortcuts');
  const rows = (list) => (
    <div className="shortcut-list">
      {list.map(([what, key]) => (
        <div className="shortcut-row" key={what}><span>{what}</span><span className="kbd-hint">{key}</span></div>
      ))}
    </div>
  );
  return (
    <Dialog open={open.shortcuts} onClose={close} labelledBy="shortcutsTitle">
      <div className="modal-dialog modal-sm">
        <div className="modal-header">
          <h2 id="shortcutsTitle" className="modal-title">Keyboard shortcuts</h2>
          <CloseButton label="Close shortcuts" onClick={close} />
        </div>
        <div className="modal-body">
          {rows(SHORTCUTS)}
          <h3 className="shortcuts-subhead">On the tonearm or scrubber</h3>
          {rows(SEEK_SHORTCUTS)}
        </div>
      </div>
    </Dialog>
  );
}

// Phones: section links, plus the header actions this sheet replaces
export function MenuSheet() {
  const { open } = useUI();
  const close = () => ui.close('menu');
  const { user, available } = useAccount();
  const then = (name) => () => { close(); ui.open(name); };
  return (
    <Dialog open={open.menu} onClose={close} labelledBy="menuSheetTitle">
      <div className="modal-dialog menu-sheet-dialog">
        <div className="modal-header">
          <h2 id="menuSheetTitle" className="modal-title">Menu</h2>
          <CloseButton label="Close menu" onClick={close} />
        </div>
        <div className="modal-body">
          <nav aria-label="Sections">
            <ul className="menu-sheet-list">
              {SECTIONS.map(({ id, menu }) => (
                <li key={id}><a href={`#${id}`} className="menu-sheet-item" onClick={close}>{menu}</a></li>
              ))}
            </ul>
          </nav>
          <ul className="menu-sheet-list">
            {(available || user) && (
              <li><button type="button" className="menu-sheet-item" onClick={then('account')}>{user ? 'Your account' : 'Log in or sign up'}</button></li>
            )}
            <li><button type="button" className="menu-sheet-item" onClick={then('command')}>Commands</button></li>
            <li><button type="button" className="menu-sheet-item" onClick={then('focus')}>Focus Mode</button></li>
            <li><button type="button" className="menu-sheet-item" onClick={then('theme')}>Appearance</button></li>
            <li><button type="button" className="menu-sheet-item" onClick={then('shortcuts')}>Keyboard shortcuts</button></li>
          </ul>
        </div>
      </div>
    </Dialog>
  );
}

const FINISHES = [
  ['obsidian', 'Obsidian'],
  ['olive', 'Olive Tint'],
  ['golden', 'Golden Amber'],
  ['rose', 'Rose Mist']
];

const MODES = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match device']];
const SCENES = [['mood', 'Follow the music'], ['valley', 'Summer valley']];

function Choice({ label, options, value, onChange }) {
  return (
    <div className="flow-switch appearance-choice" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" className="flow-btn" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  );
}

// Everything here applies to the page behind it as soon as it's picked, and is remembered
export function ThemeDialog() {
  const { open } = useUI();
  const { vinyl, mode, scene } = useTheme();
  const { track } = usePlayer();
  const close = () => ui.close('theme');

  useEffect(() => {
    // The finish shows on the deck, so bring the deck into view behind the panel
    if (open.theme) document.getElementById('turntableDeck')?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [open.theme]);

  const sceneNote = scene === 'valley'
    ? 'The valley keeps its summer afternoon, whatever plays.'
    : hasMood(track)
      ? `Light and weather change with each record. ${track.title} is ${track.mood}: ${sceneNames[track.mood.toLowerCase()]}.`
      : 'Light and weather change with each record. This one has no mood data, so the valley stays as it is.';

  return (
    <Dialog id="themeModal" open={open.theme} onClose={close} labelledBy="themeModalTitle">
      <div className="modal-dialog" id="themeModalDialog">
        <div className="modal-header">
          <div>
            <h2 id="themeModalTitle" className="modal-title">Appearance</h2>
            <p className="modal-subtitle">Changes apply straight away and are remembered.</p>
          </div>
          <CloseButton label="Close appearance" onClick={close} />
        </div>
        <div className="modal-body">
          <h3 className="theme-group-title">Light or dark</h3>
          <Choice label="Light or dark" options={MODES} value={mode} onChange={(id) => setAppearance({ mode: id })} />
          <h3 className="theme-group-title">Background</h3>
          <Choice label="Background" options={SCENES} value={scene} onChange={(id) => setAppearance({ scene: id })} />
          <p className="modal-subtitle" aria-live="polite">{sceneNote}</p>
          <h3 className="theme-group-title">Vinyl finish</h3>
          <div className="theme-picker-grid" role="group" aria-label="Vinyl finish">
            {FINISHES.map(([value, name]) => (
              <button
                key={value}
                type="button"
                className={`theme-preset-btn${vinyl === value ? ' active' : ''}`}
                aria-pressed={vinyl === value}
                onClick={() => setAppearance({ vinyl: value })}
              >
                <div className={`theme-swatch is-${value}`} />
                <span className="theme-swatch-name">{name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
