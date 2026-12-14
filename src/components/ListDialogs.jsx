import { useEffect, useRef, useState } from 'react';
import { announce } from '../engine/a11y.js';
import { actions, formatTime, useLibrary, usePlayer } from '../state/engineStores.js';
import { toggleDark, toggleMoodScene } from '../state/appearance.js';
import { queue, useQueue } from '../state/queueStore.js';
import { spotify } from '../state/spotifyStore.js';
import { ui, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';
import { SearchIcon, TerminalIcon } from './icons.jsx';
import { goTo } from './mood.js';
import { openShare } from './ShareDialog.jsx';

// ---------------------------------------------------------------------------
// Up next: reorder, remove, clear (undoable until the drawer closes)
// ---------------------------------------------------------------------------
export function QueueDialog() {
  const { open } = useUI();
  const { queue: items, lastCleared } = useQueue();
  const { track } = usePlayer();
  const firstRef = useRef(null);
  const closeRef = useRef(null);
  const clearRef = useRef(null);
  const close = () => {
    queue.forgetUndo();
    ui.close('queue');
  };

  return (
    // Land on the first upcoming record, never on the destructive Clear button
    <Dialog open={open.queue} onClose={close} labelledBy="queueTitle" initialFocus={items.length ? firstRef : closeRef}>
      <div className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="queueTitle" className="modal-title">Up next</h2>
            <p className="modal-subtitle">Plays after the current record, top first. Reorder or remove anything.</p>
          </div>
          <div className="modal-header-actions">
            <button
              type="button"
              className="btn-ghost btn-compact"
              ref={clearRef}
              onClick={() => { if (lastCleared) queue.undoClear(); else { queue.clear(); clearRef.current?.focus(); } }}
            >
              {lastCleared ? 'Undo clear' : 'Clear'}
            </button>
            <CloseButton label="Close Up next" onClick={close} ref={closeRef} />
          </div>
        </div>
        <div className="modal-body">
          <div className="queue-list">
            <div className="queue-group">
              <div className="queue-group-label is-current">On the platter</div>
              <div className="queue-item is-current">
                <span className="queue-now-mark" aria-hidden="true">▶</span>
                <img src={track.artwork} alt="" className="queue-thumb" />
                <div>
                  <div className="queue-item-title">{track.title}</div>
                  <div className="queue-item-sub">{track.artist}</div>
                </div>
                <span className="badge-mood">{track.mood}</span>
                <span className="queue-item-time">{formatTime(track.duration)}</span>
              </div>
            </div>

            <div className="queue-group-label">Up next ({items.length})</div>
            {items.length === 0 ? (
              <p className="queue-empty">Nothing queued. Next picks by “{queue.flowLabel()}”, or add records from an album.</p>
            ) : items.map((t, idx) => (
              <div className="queue-item" key={t.id}>
                <div className="queue-reorder-btns">
                  <button type="button" className="btn-reorder" aria-label={`Move ${t.title} up`} disabled={idx === 0} onClick={() => queue.move(idx, -1)}>▲</button>
                  <button type="button" className="btn-reorder" aria-label={`Move ${t.title} down`} disabled={idx === items.length - 1} onClick={() => queue.move(idx, 1)}>▼</button>
                </div>
                <img src={t.artwork} alt="" className="queue-thumb" />
                <button
                  type="button"
                  className="btn-row queue-track-meta"
                  ref={idx === 0 ? firstRef : undefined}
                  aria-label={`Play ${t.title} by ${t.artist} now`}
                  onClick={() => { actions.loadTrack(t.id, true); close(); }}
                >
                  <span className="queue-item-title">{t.title}</span>
                  <span className="queue-item-sub">{t.artist}</span>
                </button>
                <button type="button" className="btn-ghost btn-remove" aria-label={`Remove ${t.title} from queue`} onClick={() => queue.remove(idx)}>✕</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Search: listbox pattern; focus stays in the input, arrows move the active option
// ---------------------------------------------------------------------------
export function SearchDialog() {
  const { open } = useUI();
  const lib = useLibrary();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const close = () => ui.close('search');

  useEffect(() => { if (open.search) { setQuery(''); setSelected(0); } }, [open.search]);

  const q = query.trim().toLowerCase();
  const matches = q === '' ? lib.tracks : lib.tracks.filter((t) =>
    t.title.toLowerCase().includes(q) ||
    t.artist.toLowerCase().includes(q) ||
    t.album.toLowerCase().includes(q) ||
    t.mood.toLowerCase().includes(q));

  useEffect(() => {
    if (!open.search || q === '') return;
    announce(matches.length ? `${matches.length} record${matches.length === 1 ? '' : 's'} found` : 'No records found');
  }, [q, open.search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const play = (t) => {
    if (!t) return;
    actions.loadTrack(t.id, true);
    close();
  };

  const onKey = (e) => {
    if (matches.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => (s + 1) % matches.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => (s - 1 + matches.length) % matches.length); }
    else if (e.key === 'Enter') { e.preventDefault(); play(matches[selected]); }
  };

  const active = matches[Math.min(selected, matches.length - 1)];

  return (
    <Dialog open={open.search} onClose={close} labelledBy="searchModalTitle" initialFocus={inputRef}>
      <div className="modal-dialog">
        <div className="modal-header">
          <h2 id="searchModalTitle" className="modal-title">Search records</h2>
          <CloseButton label="Close search" onClick={close} />
        </div>
        <div className="palette-input-wrap">
          <SearchIcon size={20} />
          <input
            ref={inputRef}
            type="search"
            className="palette-input"
            placeholder="Song, artist, album or mood, e.g. Euphoric"
            aria-label="Search records"
            role="combobox"
            aria-expanded="true"
            aria-controls="searchResultsList"
            aria-autocomplete="list"
            aria-activedescendant={active ? `searchOption_${active.id}` : undefined}
            autoComplete="off"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
            onKeyDown={onKey}
          />
        </div>
        <div className="modal-body is-tight">
          <div className="queue-list" id="searchResultsList" role="listbox" aria-label="Matching records" ref={listRef}>
            {matches.length === 0 ? (
              <p className="search-empty">No records matched "{query.trim()}". Try searching for "Dreamy" or "Aura Veil".</p>
            ) : matches.map((t, idx) => (
              <div
                key={t.id}
                id={`searchOption_${t.id}`}
                className={`queue-item search-result${idx === selected ? ' is-selected' : ''}`}
                role="option"
                aria-selected={idx === selected}
                onClick={() => play(t)}
                onPointerMove={() => { if (selected !== idx) setSelected(idx); }}
              >
                <span className="queue-now-mark" aria-hidden="true">▶</span>
                <img src={t.artwork} alt="" className="queue-thumb" />
                <div className="search-track-meta">
                  <div className="queue-item-title">{t.title}</div>
                  <div className="queue-item-sub">{t.artist} • <em>{t.album}</em></div>
                </div>
                <span className="badge-mood">{t.mood}</span>
                <span className="queue-item-time">{formatTime(t.duration)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Commands (⌘K): every action and place, plus the Spotify source commands
// ---------------------------------------------------------------------------
const BASE_COMMANDS = [
  { id: 'play_pause', title: 'Play or pause', shortcut: 'Space', action: () => actions.togglePlay() },
  { id: 'next_track', title: 'Next record', shortcut: '⇧→', action: () => actions.next() },
  { id: 'prev_track', title: 'Previous record', shortcut: '⇧←', action: () => actions.prev() },
  { id: 'open_queue', title: 'Edit Up next', shortcut: 'Q', action: () => ui.open('queue') },
  { id: 'open_search', title: 'Search records', shortcut: 'M', action: () => ui.open('search') },
  { id: 'enter_focus', title: 'Start Focus Mode', shortcut: 'F', action: () => ui.open('focus') },
  { id: 'open_account', title: 'Account: log in, sign up or log out', shortcut: '', action: () => ui.open('account') },
  { id: 'toggle_dark', title: 'Switch light or dark mode', shortcut: 'D', action: () => toggleDark() },
  { id: 'toggle_scene', title: 'Turn the mood background on or off', shortcut: '', action: () => toggleMoodScene() },
  { id: 'open_customizer', title: 'Appearance and vinyl finish', shortcut: '', action: () => ui.open('theme') },
  { id: 'open_share', title: 'Share mood card', shortcut: '', action: () => openShare() },
  { id: 'nav_turntable', title: 'Go to the turntable', shortcut: '', action: () => goTo('hero-turntable') },
  { id: 'open_mood_map', title: 'Open mood map', shortcut: '', action: () => ui.open('map') },
  { id: 'nav_journey', title: 'Plan a mood journey', shortcut: '', action: () => goTo('journey') },
  { id: 'nav_collection', title: 'Go to the record wall', shortcut: '', action: () => goTo('collection-section') },
  { id: 'nav_personality', title: 'Go to the session', shortcut: '', action: () => goTo('history-personality') },
  { id: 'nav_diary', title: 'Open the mood diary and weekly recap', shortcut: '', action: () => goTo('diary') },
  { id: 'nav_afterlight', title: 'Go to Afterlight', shortcut: '', action: () => goTo('afterlight') }
];

export function CommandPalette() {
  const { open } = useUI();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef(null);
  const close = () => ui.close('command');

  useEffect(() => { if (open.command) { setQuery(''); setSelected(0); } }, [open.command]);

  const q = query.trim().toLowerCase();
  // Source commands change with the connection, so they're asked for on every render
  const all = [...BASE_COMMANDS, ...spotify.commands()];
  const matches = q === '' ? all : all.filter((c) => c.title.toLowerCase().includes(q));

  const run = (cmd) => {
    close();
    cmd.action();
  };

  const onKey = (e) => {
    if (matches.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => (s + 1) % matches.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => (s - 1 + matches.length) % matches.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (matches[selected]) run(matches[selected]); }
  };

  return (
    <Dialog open={open.command} onClose={close} label="Command Palette" initialFocus={inputRef}>
      <div className="modal-dialog modal-md">
        <div className="palette-input-wrap">
          <TerminalIcon />
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            placeholder="Type a command or a place to go"
            aria-label="Command"
            role="combobox"
            aria-expanded="true"
            aria-controls="commandResultsList"
            aria-autocomplete="list"
            aria-activedescendant={matches[selected] ? `paletteOption_${matches[selected].id}` : undefined}
            autoComplete="off"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
            onKeyDown={onKey}
          />
          <span className="kbd-hint">ESC</span>
        </div>
        <ul className="palette-results-list" id="commandResultsList" role="listbox" aria-label="Commands">
          {matches.length === 0 ? (
            <li className="search-empty">No command found for "{query.trim()}"</li>
          ) : matches.map((cmd, idx) => (
            <li
              key={cmd.id}
              id={`paletteOption_${cmd.id}`}
              className={`palette-item${idx === selected ? ' is-selected' : ''}`}
              role="option"
              aria-selected={idx === selected}
              onClick={() => run(cmd)}
            >
              <span>{cmd.title}</span>
              {cmd.shortcut && <span className="palette-shortcut-badge">{cmd.shortcut}</span>}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
