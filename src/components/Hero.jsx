import { useEffect, useRef } from 'react';
import { player } from '../engine/player.js';
import { actions, usePlayer } from '../state/engineStores.js';
import { queue, useQueue } from '../state/queueStore.js';
import { useJourney } from '../state/journeyStore.js';
import { ui } from '../state/uiStores.js';
import Turntable from './Turntable.jsx';
import InfoPanel from './InfoPanel.jsx';
import { moodColor } from './mood.js';

function RecordKey() {
  return (
    <details className="record-key-details">
      <summary>How to read the record</summary>
      <ul className="record-key" aria-label="How to read the record">
        <li>
          <svg className="record-key-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle className="glyph-disc" cx="12" cy="12" r="11" /><circle className="glyph-groove" cx="12" cy="12" r="10" /><circle className="glyph-groove" cx="12" cy="12" r="8.6" /><circle className="glyph-groove" cx="12" cy="12" r="7.2" /></svg>
          <span><strong>Outer grooves</strong> energy: denser and brighter as it rises</span>
        </li>
        <li>
          <svg className="record-key-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle className="glyph-disc" cx="12" cy="12" r="11" /><circle className="glyph-ring" cx="12" cy="12" r="8" /><circle className="glyph-ring is-alt" cx="12" cy="12" r="5.5" /><circle className="glyph-marker" cx="12" cy="6.5" r="1.6" /></svg>
          <span><strong>Rings</strong> one per record played, oldest outside; the dot marks the newest</span>
        </li>
        <li>
          <svg className="record-key-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle className="glyph-disc" cx="12" cy="12" r="11" /><circle className="glyph-paper" cx="12" cy="12" r="7" /><line className="glyph-axis" x1="6.5" y1="12" x2="17.5" y2="12" /><line className="glyph-axis" x1="12" y1="6.5" x2="12" y2="17.5" /><circle className="glyph-dot" cx="15" cy="10" r="1.8" /></svg>
          <span><strong>Label</strong> where this record sits: valence →, energy ↑</span>
        </li>
      </ul>
    </details>
  );
}

const FLOWS = [['stay', 'Stay in mood'], ['lift', 'Lift energy'], ['wind', 'Wind down']];

function UpNextRail() {
  const { queue: items, flow, railVersion } = useQueue();
  const { track: current } = usePlayer();
  const journey = useJourney();
  const listRef = useRef(null);
  const first = useRef(true);

  // Only slide sleeves in when Up next actually changed
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const list = listRef.current;
    if (!list) return;
    list.classList.remove('is-refreshing');
    void list.offsetWidth; // restart the entrance animation
    list.classList.add('is-refreshing');
  }, [railVersion]);

  return (
    <div className="sleeve-rail">
      <div className="up-next">
        <div className="up-next-head">
          <h2 className="up-next-title" id="upNextTitle">Up next</h2>
          <button type="button" className="btn-ghost up-next-edit" aria-haspopup="dialog" onClick={() => ui.open('queue')}>Edit Up next</button>
        </div>
        {journey && (
          <p className="journey-rail">
            <a href="#journey">{journey.from} to {journey.to}</a>, stop {journey.ids.indexOf(current.id) + 1} of {journey.ids.length}
          </p>
        )}
        {/* The flow decides what fills the list below, so it sits between the heading and the sleeves */}
        <div className="flow-switch" role="group" aria-label="What plays next">
          {FLOWS.map(([value, label]) => (
            <button key={value} type="button" className="flow-btn" aria-pressed={flow === value} onClick={() => queue.setFlow(value)}>{label}</button>
          ))}
        </div>
        <ol className="up-next-list" ref={listRef} aria-labelledby="upNextTitle">
          {items.length === 0 ? (
            <li className="up-next-empty">Nothing queued. Next picks by “{queue.flowLabel()}”.</li>
          ) : (
            items.slice(0, 3).map((track, idx) => (
              <li key={track.id} style={{ '--i': idx }}>
                <button
                  type="button"
                  className="up-next-sleeve"
                  aria-label={`Play ${track.title} by ${track.artist} now. ${track.mood}. Up next ${idx + 1}`}
                  onClick={() => actions.loadTrack(track.id, true)}
                >
                  <img src={track.artwork} alt="" className="up-next-cover" />
                  <span className="up-next-meta">
                    <span className="up-next-name">{track.title}</span>
                    <span className="up-next-mood">
                      <span className="mood-swatch" style={{ background: moodColor(track.mood) }} aria-hidden="true" />
                      {track.mood}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ol>
      </div>
    </div>
  );
}

export default function Hero() {
  const { isPlaying } = usePlayer();
  const windowRef = useRef(null);

  // The headline's button plays the record and brings the turntable into view
  const onHeroPlay = () => {
    const starting = !player.isPlaying;
    actions.togglePlay();
    if (starting) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      windowRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    }
  };

  return (
    <section id="hero-turntable" className="turntable-hero" aria-label="Turntable">
      {/* The headline speaks first, over the valley; the turntable follows in a glass window */}
      <header className="hero-intro">
        <h1 className="hero-title">
          <span className="rise-line">See the mood</span>{' '}
          <span className="serif-italic rise-line">behind your music.</span>
        </h1>
        <p className="hero-sub">A turntable that reads every record it plays: energy in the grooves, the mood on the label, and your listening session drawn as rings.</p>
        <div className="hero-actions">
          <button type="button" className="btn-primary" id="btnHeroPlay" onClick={onHeroPlay}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" /></svg>
            <span>{isPlaying ? 'Lift the needle' : 'Drop the needle'}</span>
          </button>
          <a href="#collection-section" className="btn-secondary">Browse the records</a>
        </div>
        <ul className="hero-chips" aria-label="About this turntable">
          <li>12 demo records, or your Spotify likes</li>
          <li>Energy and valence on every record</li>
          <li>Keyboard-first</li>
        </ul>
        <p className="scroll-cue" aria-hidden="true"><span>Scroll to wander down the valley</span></p>
      </header>

      <div className="hero-window" ref={windowRef}>
        <div className="turntable-layout">
          {/* Deck (grid area "deck"); the sleeve rail follows the info panel in DOM so phones
              stack deck -> controls -> up next, while desktop tucks the rail under the deck */}
          <div className="turntable-deck-container">
            <Turntable />
            <RecordKey />
          </div>
          <InfoPanel />
          <UpNextRail />
        </div>
      </div>
    </section>
  );
}
