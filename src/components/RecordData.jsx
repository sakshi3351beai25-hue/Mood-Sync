import { useEffect, useRef, useState } from 'react';
import { hasMood } from '../engine/library.js';
import { ui } from '../state/uiStores.js';
import { moodColor } from './mood.js';

/**
 * The record is the chart: the stationary layer above the spinning vinyl.
 * Groove band = energy, center label = valence × energy map, session rings = the listening
 * journey (oldest outside). Ported from mood.js.
 */

// Geometry in vinyl units (viewBox -152..152, label paper r=48)
const LABEL_SPAN = 32;
const RING_OUTER = 110;
const RING_STEP = 6.5;
const RING_LIMIT = 8;
const GROOVE_INNER = 120;
const GROOVE_OUTER = 148;

function GrooveSet({ track, leaving }) {
  // Floor keeps a quiet record's band visible; energy adds density and brightness on top
  const energy = hasMood(track) ? track.energy : 30;
  const mood = hasMood(track) ? track.mood : 'unknown';
  const count = 6 + Math.round((energy / 100) * 10);
  const opacity = (0.55 + (energy / 100) * 0.4).toFixed(2);
  return (
    <g
      className={`groove-set ${leaving ? 'is-leaving' : 'is-entering'}`}
      style={{ '--groove-color': moodColor(mood), '--groove-opacity': opacity }}
    >
      {Array.from({ length: count }, (_, i) => (
        <circle key={i} r={(GROOVE_INNER + (i / Math.max(1, count - 1)) * (GROOVE_OUTER - GROOVE_INNER)).toFixed(1)} />
      ))}
    </g>
  );
}

// Cross-fade: the previous groove set fades out underneath the new one
function useGrooveSets(track) {
  const [sets, setSets] = useState(() => [{ key: 0, track, leaving: false }]);
  const keyRef = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    keyRef.current += 1;
    const key = keyRef.current;
    setSets((prev) => [...prev.map((s) => ({ ...s, leaving: true })), { key, track, leaving: false }]);
    const t = setTimeout(() => setSets((prev) => prev.filter((s) => !s.leaving)), 700);
    return () => clearTimeout(t);
  }, [track]);
  return sets;
}

function SessionRings({ entries }) {
  const hidden = Math.max(0, entries.length - RING_LIMIT);
  const visible = entries.slice(hidden);
  const offset = hidden > 0 ? 1 : 0;
  return (
    <g>
      {hidden > 0 && (
        <>
          <circle className="session-ring-earlier" r={RING_OUTER + RING_STEP / 2} />
          <text className="session-ring-label" x="0" y={-(RING_OUTER + RING_STEP + 2)} textAnchor="middle">+{hidden} earlier</text>
        </>
      )}
      {visible.map((entry, idx) => {
        const isNewest = idx === visible.length - 1;
        const r = RING_OUTER - (idx + offset) * RING_STEP;
        return (
          <g key={entry.timestamp}>
            <circle
              className={`session-ring${isNewest ? ' is-newest' : ''}`}
              pathLength="1"
              r={r.toFixed(1)}
              style={{ '--ring-color': moodColor(entry.track.mood) }}
            />
            {/* The newest ring carries a marker where it begins (top), matching the key under the deck */}
            {isNewest && <circle className="session-ring-marker" cx="0" cy={-r} r="3" />}
          </g>
        );
      })}
    </g>
  );
}

export default function RecordData({ track, entries }) {
  const sets = useGrooveSets(track);
  const known = hasMood(track);
  const dot = known
    ? {
        transform: `translate(${((track.valence - 50) / 50) * LABEL_SPAN}px, ${-((track.energy - 50) / 50) * LABEL_SPAN}px)`,
        '--dot-color': moodColor(track.mood)
      }
    : { opacity: 0 };
  const mapLabel = known
    ? `Mood map: ${track.title} sits at energy ${track.energy}, valence ${track.valence}. Open the full map`
    : `Mood map: ${track.title} has no mood data. Open the full map`;

  return (
    <div className="record-data" id="recordData">
      <svg className="record-data-svg" viewBox="-152 -152 304 304" aria-hidden="true" focusable="false">
        <g id="grooveBand">
          {sets.map((s) => <GrooveSet key={s.key} track={s.track} leaving={s.leaving} />)}
        </g>
        <SessionRings entries={entries} />
        <g className="label-map">
          <circle className="label-map-paper" r="48" />
          <line className="label-map-axis" x1="-38" y1="0" x2="38" y2="0" />
          <line className="label-map-axis" x1="0" y1="-38" x2="0" y2="38" />
          <text className="label-map-letter" x="35" y="-3" textAnchor="middle">V→</text>
          <text className="label-map-letter" x="4" y="-36" textAnchor="start">E↑</text>
          <text className="label-map-mood" x="0" y="31" textAnchor="middle">{known ? track.mood : 'No data'}</text>
          <circle className="label-map-spindle" r="5" />
          <g className="label-map-dot" style={dot}>
            <circle className="label-map-dot-halo" r="7" />
            <circle className="label-map-dot-core" r="4" />
          </g>
        </g>
      </svg>
      <button type="button" className="label-map-btn" id="btnOpenMoodMap" aria-haspopup="dialog" aria-label={mapLabel} onClick={() => ui.open('map')} />
    </div>
  );
}
