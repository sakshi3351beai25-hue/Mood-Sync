import { useMemo, useState } from 'react';
import { hasMood } from '../engine/library.js';
import { MOOD_NAMES, planJourney } from '../engine/journey.js';
import { useAccount } from '../state/accountStore.js';
import { useLibrary, usePlayer } from '../state/engineStores.js';
import { endJourney, startJourney, useJourney } from '../state/journeyStore.js';
import { moodColor } from './mood.js';

const LENGTHS = [[4, 'Short'], [6, 'Medium'], [8, 'Long']];

function MoodPicker({ label, value, other, onChange }) {
  return (
    <fieldset className="mood-picker">
      <legend>{label}</legend>
      <div className="mood-picker-row">
        {MOOD_NAMES.map((m) => (
          <button key={m} type="button" className="mood-chip" aria-pressed={value === m} disabled={other === m} onClick={() => onChange(m)}>
            <span className="mood-swatch" style={{ background: moodColor(m) }} aria-hidden="true" />{m}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// Valence across, energy up: the same plane as the mood map and the record's label
const W = 400;
const H = 280;
const px = (t) => 30 + (t.valence / 100) * (W - 60);
const py = (t) => H - 30 - (t.energy / 100) * (H - 60);

function JourneyMap({ tracks, stops, at }) {
  const line = stops.map((t, i) => `${i ? 'L' : 'M'}${px(t).toFixed(1)},${py(t).toFixed(1)}`).join(' ');
  const names = stops.map((t) => `${t.title}, ${t.mood}`).join('; ');
  return (
    <svg className="journey-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`The way there, by energy and valence: ${names}`}>
      <line className="journey-axis" x1="14" x2={W - 14} y1={H / 2} y2={H / 2} />
      <line className="journey-axis" x1={W / 2} x2={W / 2} y1="14" y2={H - 14} />
      <text className="journey-axis-label" x={W - 14} y={H / 2 - 7} textAnchor="end">brighter</text>
      <text className="journey-axis-label" x="14" y={H / 2 - 7}>darker</text>
      <text className="journey-axis-label" x={W / 2 + 7} y="22">more energy</text>
      {tracks.filter((t) => hasMood(t) && !stops.includes(t)).map((t) => (
        <circle key={t.id} className="journey-other" cx={px(t)} cy={py(t)} r="3.5" />
      ))}
      {line && <path className="journey-line" d={line} />}
      {stops.map((t, i) => (
        <g key={t.id} className={`journey-stop${i === at ? ' is-now' : ''}${at > i ? ' is-done' : ''}`} transform={`translate(${px(t)} ${py(t)})`}>
          {i === at && <circle className="journey-halo" r="19" />}
          <circle className="journey-ring" r="13" style={{ fill: moodColor(t.mood) }} />
          <circle className="journey-paper" r="9" />
          <text textAnchor="middle" y="4">{i + 1}</text>
        </g>
      ))}
    </svg>
  );
}

export default function Journey() {
  const lib = useLibrary();
  const { track } = usePlayer();
  const active = useJourney();
  const { user, journeys } = useAccount();
  const [from, setFrom] = useState('Melancholic');
  const [to, setTo] = useState('Euphoric');
  const [count, setCount] = useState(6);

  const plan = useMemo(() => planJourney(lib.tracks, from, to, count), [lib.tracks, from, to, count]);
  // Under way, the section shows the journey being played rather than the one being planned
  const stops = active ? active.ids.map((id) => lib.tracks.find((t) => t.id === id)).filter(Boolean) : plan;
  const at = active ? stops.findIndex((t) => t.id === track.id) : -1;
  const ends = active || { from, to };
  const missing = [from, to].filter((m) => !lib.tracks.some((t) => hasMood(t) && t.mood === m));

  return (
    <section id="journey" className="section-container" aria-labelledby="journeyTitle">
      <div className="section-header">
        <div className="section-title-wrap">
          <h2 className="section-title" id="journeyTitle">The mood journey</h2>
          <p className="section-desc">Say how you feel and how you’d like to feel. Mood Sync lines up records that take you there a step at a time.</p>
        </div>
      </div>

      <div className="journey-layout">
        <div className="journey-side">
          {active ? (
            <div className="journey-status" aria-live="polite">
              <p className="journey-ends">{ends.from} <span aria-hidden="true">→</span><span className="visually-hidden">to</span> {ends.to}</p>
              <p>Stop {at + 1} of {stops.length}. The background changes as you go.</p>
            </div>
          ) : (
            <>
              <MoodPicker label="I feel" value={from} other={to} onChange={setFrom} />
              <MoodPicker label="Take me to" value={to} other={from} onChange={setTo} />
              <div className="flow-switch" role="group" aria-label="Journey length">
                {LENGTHS.map(([n, name]) => (
                  <button key={n} type="button" className="flow-btn" aria-pressed={count === n} onClick={() => setCount(n)}>{name}</button>
                ))}
              </div>
              {missing.length > 0 && plan.length > 0 && (
                <p className="journey-note">No {missing.join(' or ')} records in this library, so the closest match stands in.</p>
              )}
            </>
          )}
          {active ? (
            <button type="button" className="btn-secondary journey-go" onClick={endJourney}>End the journey</button>
          ) : (
            <button type="button" className="btn-primary journey-go" disabled={plan.length < 2} onClick={() => startJourney(from, to, plan)}>Start the journey</button>
          )}
          {user && journeys.length > 0 && (
            <div>
              <h3 className="journey-past-title">Journeys you’ve taken</h3>
              <ul className="journey-past">
                {journeys.map((j) => (
                  <li key={j.startedAt}>{j.from} to {j.to}, {new Date(j.startedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {stops.length < 2 ? (
          <p className="journey-note">A journey needs at least two records with mood data. The demo library has twelve.</p>
        ) : (
          <div className="journey-route">
            <JourneyMap tracks={lib.tracks} stops={stops} at={at} />
            <ol className="journey-stops">
              {stops.map((t, i) => (
                <li key={t.id} aria-current={i === at ? 'step' : undefined}>
                  <span className="mood-swatch" style={{ background: moodColor(t.mood) }} aria-hidden="true" />
                  <span className="journey-stop-title">{t.title}</span>
                  <span className="history-sub">{t.mood}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
