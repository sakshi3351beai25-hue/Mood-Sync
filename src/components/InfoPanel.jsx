import { useRef } from 'react';
import { player } from '../engine/player.js';
import { hasMood } from '../engine/library.js';
import { handleSeekKeys, seekValueText } from '../engine/a11y.js';
import { actions, formatTime, useLibrary, usePlayer, usePlayerTime } from '../state/engineStores.js';
import { sourceLine, spotify, useSpotify } from '../state/spotifyStore.js';
import { ui } from '../state/uiStores.js';
import { openShare } from './ShareDialog.jsx';
import { moodColor } from './mood.js';
import { HeartIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShareIcon, ShuffleIcon, VolumeIcon } from './icons.jsx';

function MoodReadout({ track }) {
  const known = hasMood(track);
  const tempoPercent = known ? Math.min(100, Math.max(0, ((track.tempo - 60) / 100) * 100)) : 0;
  const meters = [
    { label: 'Energy', gloss: null, value: known ? track.energy : null, fill: known ? track.energy / 100 : 0 },
    { label: 'Valence', gloss: 'brightness', value: known ? track.valence : null, fill: known ? track.valence / 100 : 0 },
    { label: 'Tempo', gloss: null, value: known ? track.tempo : null, fill: tempoPercent / 100, unit: 'BPM' }
  ];
  return (
    <>
      <p className="mood-readout-head">
        <span className="mood-swatch" aria-hidden="true" style={{ background: moodColor(known ? track.mood : 'unknown') }} />
        <span className="mood-readout-name">{known ? track.mood : 'Mood unknown'}</span>
        <span className="hero-mood-desc">{track.description}</span>
      </p>
      <dl className="mood-meters">
        {meters.map((m) => (
          <div className="mood-meter" key={m.label}>
            <dt>{m.label}{m.gloss && <> <span className="meter-gloss">{m.gloss}</span></>}</dt>
            <dd>
              <span className="meter-track"><span className="meter-fill" style={{ transform: `scaleX(${m.fill})` }} /></span>
              <span className="meter-value">
                {m.value === null ? '—' : <>{m.value}{m.unit && <> <small>{m.unit}</small></>}</>}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function SourceSwitch() {
  const state = useSpotify();
  const lib = useLibrary();
  const line = sourceLine(state, lib);
  return (
    <div className="source-switch" id="sourceSwitch">
      <p className="demo-note" aria-live="polite">
        <span className={`demo-chip${line.isSpotify ? ' is-spotify' : ''}`}>{line.chip}</span> <span>{line.text}</span>
      </p>
      <div className="source-actions">
        {line.buttons.map(([action, label]) => (
          <button key={action} type="button" className="link-btn" onClick={() => spotify.handle(action)}>{label}</button>
        ))}
      </div>
    </div>
  );
}

function Scrubber() {
  const { currentTime, duration, progress } = usePlayerTime();
  const ref = useRef(null);
  const scrubbing = useRef(false);
  const seekAt = (e) => {
    const rect = ref.current.getBoundingClientRect();
    player.seekToRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
  };
  const pct = `${progress * 100}%`;
  const seconds = Math.floor(currentTime);
  return (
    <div className="playback-progress-wrap">
      <div
        ref={ref}
        className="scrub-bar-container"
        role="slider"
        aria-label="Playback position"
        aria-valuemin="0"
        aria-valuemax={duration}
        aria-valuenow={seconds}
        aria-valuetext={seekValueText(seconds)}
        tabIndex={0}
        onPointerDown={(e) => { scrubbing.current = true; seekAt(e); ref.current.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (scrubbing.current) seekAt(e); }}
        onPointerUp={() => { scrubbing.current = false; }}
        onPointerCancel={() => { scrubbing.current = false; }}
        onLostPointerCapture={() => { scrubbing.current = false; }}
        onKeyDown={(e) => handleSeekKeys(e.nativeEvent)}
      >
        <div className="scrub-bar-track"><div className="scrub-bar-fill" style={{ width: pct }} /></div>
        <div className="scrub-bar-handle" style={{ left: pct }} />
      </div>
      <div className="playback-timestamps">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}

function Transport() {
  const { isPlaying, liked, isShuffle, repeatMode, volume } = usePlayer();
  const previousVolume = useRef(0.8);
  const toggleMute = () => {
    if (player.volume > 0) {
      previousVolume.current = player.volume;
      actions.setVolume(0);
    } else {
      actions.setVolume(previousVolume.current || 0.8);
    }
  };
  return (
    <div className="playback-controls-row">
      {/* Primary: what you reach for while listening */}
      <div className="transport-primary">
        <button type="button" className="btn-transport" aria-label="Previous record (Shift+Left Arrow)" onClick={actions.prev}><PrevIcon /></button>
        <button type="button" className="btn-play-hero" id="btnPlayPause" aria-label={isPlaying ? 'Pause (Space)' : 'Play (Space)'} onClick={actions.togglePlay}>
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button type="button" className="btn-transport" aria-label="Next record (Shift+Right Arrow)" onClick={actions.next}><NextIcon /></button>
        <button type="button" className={`btn-transport${liked ? ' active' : ''}`} aria-label="Like record (L)" aria-pressed={liked} onClick={() => actions.toggleLike()}>
          <HeartIcon liked={liked} />
        </button>
      </div>

      {/* Secondary: modes and sharing, quieter and grouped */}
      <div className="transport-secondary" role="group" aria-label="Playback options">
        <button type="button" className={`btn-transport${isShuffle ? ' active' : ''}`} aria-label="Shuffle" aria-pressed={isShuffle} title="Shuffle" onClick={actions.toggleShuffle}>
          <ShuffleIcon />
        </button>
        <button
          type="button"
          className={`btn-transport${repeatMode !== 'off' ? ' active' : ''}`}
          aria-label={`Repeat: ${repeatMode === 'one' ? 'this record' : repeatMode}`}
          title={`Repeat: ${repeatMode.toUpperCase()}`}
          onClick={actions.toggleRepeat}
        >
          <RepeatIcon />
        </button>
        <button type="button" className="btn-transport" id="btnShareMood" aria-label="Share Mood Card" title="Share" onClick={openShare}>
          <ShareIcon />
        </button>
      </div>

      <div className="volume-control-wrap" role="group" aria-label="Volume">
        <button type="button" className="btn-ghost" aria-label="Mute / Unmute" onClick={toggleMute}><VolumeIcon /></button>
        <input
          type="range"
          className="volume-slider"
          min="0"
          max="1"
          step="0.01"
          value={volume}
          aria-label="Volume Slider"
          onChange={(e) => actions.setVolume(parseFloat(e.target.value))}
        />
      </div>
    </div>
  );
}

export default function InfoPanel() {
  const { track } = usePlayer();
  const lib = useLibrary();

  // The artist name opens their record on the record wall
  const openAlbum = () => {
    const album = lib.albums.find((a) => a.title.toLowerCase() === String(track.album).toLowerCase());
    if (album) ui.open('album', { album });
  };

  return (
    <div className="turntable-info-panel">
      <div className="track-meta-header">
        <h2 className="current-track-title" title={track.title}>{track.title}</h2>
        <p>
          <button type="button" className="current-track-artist" aria-haspopup="dialog" aria-label={`${track.artist}: open ${track.album} on the record wall`} onClick={openAlbum}>
            {track.artist}
          </button>
        </p>
        <p className="current-track-album">From the album <em>{track.year ? `${track.album} (${track.year})` : track.album}</em></p>
      </div>

      {/* Mood readout: the same values the record draws, in words and numbers */}
      <section className="mood-readout" aria-label="Mood of this record">
        <MoodReadout track={track} />
        <SourceSwitch />
      </section>

      <Scrubber />
      <Transport />
    </div>
  );
}
