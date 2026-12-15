import { useEffect, useRef, useState } from 'react';
import { player } from '../engine/player.js';
import { hasMood } from '../engine/library.js';
import { actions, formatTime, useLibrary, usePlayer } from '../state/engineStores.js';
import { queue } from '../state/queueStore.js';
import { ui, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from './icons.jsx';
import { moodColor } from './mood.js';

// ---------------------------------------------------------------------------
// Focus Mode: a distraction-free countdown with a ring that empties as it runs
// ---------------------------------------------------------------------------
const CIRCUMFERENCE = 2 * Math.PI * 130;
const PRESETS = [15, 25, 45, 60];

export function FocusOverlay() {
  const { open } = useUI();
  const { track, isPlaying } = usePlayer();
  const [total, setTotal] = useState(25 * 60);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const playRef = useRef(null);

  // Opening starts the countdown (a finished session starts over) and the record
  useEffect(() => {
    if (open.focus) {
      setRemaining((r) => (r === 0 ? total : r));
      setStatus('');
      setRunning(true);
      if (!player.isPlaying) player.play();
    } else {
      setRunning(false);
    }
  }, [open.focus]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);

  // The session ends: stop counting, lift the needle, say so
  useEffect(() => {
    if (!running || remaining > 0) return;
    setRunning(false);
    player.pause();
    setStatus('Session complete. Lift the needle and take a mindful breath.');
  }, [remaining, running]);

  const choose = (minutes) => {
    setTotal(minutes * 60);
    setRemaining(minutes * 60);
    setStatus('');
    if (open.focus) setRunning(true);
  };

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const offset = CIRCUMFERENCE * (1 - remaining / total);

  return (
    <Dialog open={open.focus} onClose={() => ui.close('focus')} className="focus-overlay" label="Focus Mode" initialFocus={playRef}>
      <CloseButton label="Exit Focus Mode" className="btn-icon focus-close" onClick={() => ui.close('focus')} />
      <div className="focus-timer-ring-wrap">
        <svg className="focus-timer-svg" viewBox="0 0 280 280">
          <circle className="focus-timer-track" cx="140" cy="140" r="130" />
          <circle className="focus-timer-progress" cx="140" cy="140" r="130" style={{ strokeDashoffset: offset }} />
        </svg>
        <div className="focus-time-display">{mins}:{secs < 10 ? '0' : ''}{secs}</div>
      </div>
      <p className="focus-status" role="status" aria-live="polite">{status}</p>
      <div className="focus-presets-row" role="group" aria-label="Session length">
        {PRESETS.map((m) => (
          <button key={m} type="button" className={`btn-mood-filter${total === m * 60 ? ' active' : ''}`} aria-pressed={total === m * 60} onClick={() => choose(m)}>
            {m} min
          </button>
        ))}
      </div>
      <div className="focus-track">
        <h3 className="focus-track-title">{track.title}</h3>
        <p className="focus-track-artist">{track.artist}</p>
      </div>
      <div className="playback-controls-row">
        <button type="button" className="btn-transport" aria-label="Previous Track" onClick={actions.prev}><PrevIcon /></button>
        <button type="button" className="btn-play-hero" ref={playRef} aria-label={isPlaying ? 'Pause' : 'Play'} onClick={actions.togglePlay}>
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button type="button" className="btn-transport" aria-label="Next Track" onClick={actions.next}><NextIcon /></button>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Mood map: every record with mood data, placed by valence (x) and energy (y)
// ---------------------------------------------------------------------------
export function MoodMapDialog() {
  const { open } = useUI();
  const lib = useLibrary();
  const { track: current } = usePlayer();
  const [selected, setSelected] = useState(null);
  const activeRef = useRef(null);
  const pointerType = useRef('');
  const close = () => { setSelected(null); ui.close('map'); };

  useEffect(() => { if (open.map) setSelected(null); }, [open.map]);

  const known = lib.tracks.filter(hasMood);
  const total = lib.tracks.length;
  const missing = total - known.length;
  const moods = [...new Set(known.map((t) => t.mood))].sort();
  const which = !lib.isSpotify
    ? `All ${total} records in the demo library`
    : known.length === total ? `All ${total} of your Liked Songs` : `${known.length} of your ${total} Liked Songs (the ones with mood data)`;

  const playFromMap = (t) => {
    actions.loadTrack(t.id, true);
    close();
  };

  return (
    <Dialog open={open.map} onClose={close} labelledBy="moodMapTitle" initialFocus={activeRef}>
      <div className="modal-dialog mood-map-dialog">
        <div className="modal-header">
          <div>
            <h2 id="moodMapTitle" className="modal-title">Mood map</h2>
            <p className="modal-subtitle">{which}, placed by energy and valence. Pick one to put it on the platter.</p>
          </div>
          <CloseButton label="Close mood map" onClick={close} />
        </div>
        <div className="modal-body">
          <div className="mood-map-grid-wrap">
            <div className="map-axis-x" aria-hidden="true" />
            <div className="map-axis-y" aria-hidden="true" />
            <span className="map-axis-title map-axis-title-x" aria-hidden="true">Valence: darker ← → brighter</span>
            <span className="map-axis-title map-axis-title-y" aria-hidden="true">Energy ↑</span>
            <span className="map-quadrant-label label-top-left" aria-hidden="true">High energy · darker</span>
            <span className="map-quadrant-label label-top-right" aria-hidden="true">High energy · brighter</span>
            <span className="map-quadrant-label label-bottom-left" aria-hidden="true">Low energy · darker</span>
            <span className="map-quadrant-label label-bottom-right" aria-hidden="true">Low energy · brighter</span>
            <ul className="map-nodes" aria-label="Records by mood">
              {known.map((t) => {
                // Inset from the edges so dots never sit on the corner labels
                const x = Math.max(10, Math.min(90, t.valence));
                const y = Math.max(15, Math.min(85, 100 - t.energy));
                // Tooltips near the plot edges anchor inward so they stay inside the map
                const edge = x > 70 ? ' tip-end' : x < 30 ? ' tip-start' : '';
                const isCurrent = t.id === current.id;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      ref={isCurrent ? activeRef : undefined}
                      className={`map-track-node${edge}${isCurrent ? ' active-now' : ''}${selected?.id === t.id ? ' is-selected' : ''}`}
                      style={{ left: `${x}%`, top: `${y}%`, '--node-color': moodColor(t.mood) }}
                      aria-label={`Play ${t.title} by ${t.artist}. ${t.mood}, energy ${t.energy}, valence ${t.valence}`}
                      onPointerDown={(e) => { pointerType.current = e.pointerType; }}
                      onClick={() => {
                        const touch = pointerType.current === 'touch';
                        pointerType.current = '';
                        // Touch: the first tap names the record; a second tap (or the Play button) plays it
                        if (touch && selected?.id !== t.id) { setSelected(t); return; }
                        playFromMap(t);
                      }}
                    >
                      <span className="map-node-tooltip" aria-hidden="true">
                        <strong>{t.title}</strong>
                        <span>{t.artist} • {t.mood}</span>
                        <span className="map-node-figures">Energy {t.energy} · Valence {t.valence}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {selected && (
            <div className="map-selection">
              <p className="map-selection-text" aria-live="polite">
                {selected.title} by {selected.artist}. {selected.mood}, energy {selected.energy}, valence {selected.valence}.
              </p>
              <button type="button" className="btn-primary map-selection-play" onClick={() => playFromMap(selected)}>Play this record</button>
            </div>
          )}
          <ul className="mood-legend" aria-label="Mood colours">
            {moods.map((m) => (
              <li className="mood-legend-item" key={m}><span className="mood-swatch" style={{ background: moodColor(m) }} aria-hidden="true" />{m}</li>
            ))}
            {missing > 0 && (
              <li className="mood-legend-item mood-legend-note">
                {missing} record{missing === 1 ? '' : 's'} without mood data {missing === 1 ? 'isn’t' : 'aren’t'} on the map
              </li>
            )}
          </ul>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Album: its records, play one, play the album, or add records to Up next
// ---------------------------------------------------------------------------
export function AlbumDialog() {
  const { open, album } = useUI();
  const lib = useLibrary();
  const playAllRef = useRef(null);
  const close = () => ui.close('album');
  if (!album) return <Dialog open={false} onClose={close} labelledBy="albumModalTitle"><div /></Dialog>;

  // Spotify albums match by id (two albums can share a title); demo albums by title
  const tracks = lib.tracks.filter((t) => (album.albumId
    ? t.albumId === album.albumId
    : t.album.toLowerCase() === album.title.toLowerCase()));

  const play = (t) => { actions.loadTrack(t.id, true); close(); };
  const playAll = () => {
    if (!tracks.length) return;
    actions.loadTrack(tracks[0].id, true);
    queue.addTracks(tracks.slice(1));
    close();
  };

  return (
    <Dialog open={open.album} onClose={close} labelledBy="albumModalTitle" initialFocus={playAllRef}>
      <div className="modal-dialog modal-md">
        <div className="modal-header">
          <div>
            <h2 id="albumModalTitle" className="modal-title">{album.title}</h2>
            <p className="modal-subtitle is-italic">{album.artist} • {album.year} • {album.totalDuration}</p>
          </div>
          <CloseButton label="Close album" onClick={close} />
        </div>
        <div className="modal-body">
          <div className="album-intro">
            <img src={album.artwork} alt={`${album.title} cover`} className="album-intro-cover" />
            <div>
              <p className="album-intro-text">{album.description}</p>
              <button type="button" className="btn-primary btn-compact" ref={playAllRef} onClick={playAll}>Play album</button>
            </div>
          </div>
          <div className="queue-list">
            {tracks.map((t, idx) => (
              <div className="queue-item" key={t.id}>
                <span className="queue-index">{idx + 1}</span>
                <img src={t.artwork} alt="" className="queue-thumb" />
                {/* Row click is a pointer shortcut; the Play button is the keyboard/AT path */}
                <div className="album-track-meta" onClick={() => play(t)}>
                  <div className="queue-item-title">{t.title}</div>
                  <div className="queue-item-sub">{t.mood} • {formatTime(t.duration)}</div>
                </div>
                <div className="album-track-actions">
                  <button type="button" className="btn-ghost btn-add-q" title="Add to Up next" aria-label={`Add ${t.title} to Up next`} onClick={() => queue.addTracks([t])}>+ Up next</button>
                  <button type="button" className="btn-ghost btn-play-track" title="Play Now" aria-label={`Play ${t.title} now`} onClick={() => play(t)}>▶</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
