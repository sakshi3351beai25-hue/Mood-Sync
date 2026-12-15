import { useEffect, useRef, useState } from 'react';
import { hasMood } from '../engine/library.js';

/**
 * The session, drawn: energy (sky) and valence (honey) over the records played this session,
 * both on the 0–100 scale the deck reads out, so they share one axis. A record without mood
 * data leaves a gap rather than a guess. Hover or arrow keys read any point; a hidden table
 * carries the same numbers. Colours validated with the dataviz palette check (CVD ΔE 25.5,
 * both >= 3:1 on the glass). Ported from session-chart.js.
 */

const SERIES = [
  { key: 'energy', label: 'Energy', color: 'var(--chart-energy)' },
  { key: 'valence', label: 'Valence', color: 'var(--chart-valence)' }
];
const HEIGHT = 170;
const PAD = { top: 14, right: 74, bottom: 26, left: 30 };

// Smooth but honest: horizontal tangents never overshoot past a real value
function pathFor(points) {
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const mx = (p0.x + p1.x) / 2;
    d += ` C${mx},${p0.y} ${mx},${p1.y} ${p1.x},${p1.y}`;
  }
  return d;
}

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export default function SessionChart({ entries }) {
  const plotRef = useRef(null);
  const width = Math.max(240, useWidth(plotRef));
  const [focus, setFocus] = useState(-1);
  const n = entries.length;

  useEffect(() => { setFocus(-1); }, [n]);

  const innerW = width - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const y = (v) => PAD.top + innerH * (1 - v / 100);
  const x = (i) => PAD.left + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1));

  const nearest = (clientX) => {
    const rect = plotRef.current.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(x(i) - px);
      if (d < dist) { dist = d; best = i; }
    }
    return best;
  };

  const onKey = (e) => {
    if (!n || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    setFocus((f) => (f < 0 ? (step > 0 ? 0 : n - 1) : Math.min(n - 1, Math.max(0, f + step))));
  };

  // Each series is drawn in runs, broken where a record has no mood data
  const lines = SERIES.map((s) => {
    const runs = [];
    let run = [];
    entries.forEach((entry, i) => {
      if (hasMood(entry.track)) run.push({ x: x(i), y: y(entry.track[s.key]), v: entry.track[s.key] });
      else if (run.length) { runs.push(run); run = []; }
    });
    if (run.length) runs.push(run);
    const lastRun = runs[runs.length - 1];
    return { s, runs, end: lastRun ? lastRun[lastRun.length - 1] : null };
  });

  // Direct labels at the line ends, nudged apart if they'd collide
  const ends = lines.filter((l) => l.end).map((l) => ({ ...l, ly: l.end.y }));
  if (ends.length === 2 && Math.abs(ends[0].ly - ends[1].ly) < 16) {
    const [a, b] = ends[0].ly <= ends[1].ly ? ends : [ends[1], ends[0]];
    const mid = (a.ly + b.ly) / 2;
    a.ly = mid - 8;
    b.ly = mid + 8;
  }

  const focused = focus >= 0 ? entries[focus] : null;
  const tipLeft = focused ? Math.min(Math.max(x(focus) - 110, 0), width - 220) : 0;

  return (
    <div
      ref={plotRef}
      className="session-chart-plot"
      tabIndex={0}
      role="img"
      aria-label={n ? `Session chart: ${n} record${n === 1 ? '' : 's'}. Use the left and right arrow keys to read each one.` : 'Session chart: nothing played yet.'}
      onPointerMove={(e) => n && setFocus(nearest(e.clientX))}
      onPointerLeave={() => setFocus(-1)}
      onBlur={() => setFocus(-1)}
      onKeyDown={onKey}
    >
      <svg className="session-chart-svg" width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line className="session-grid" x1={PAD.left} x2={PAD.left + innerW} y1={y(v)} y2={y(v)} />
            <text className="session-axis" x={PAD.left - 8} y={y(v) + 3.5} textAnchor="end">{v}</text>
          </g>
        ))}

        {n === 0 ? (
          <>
            <path
              className="session-ghost"
              d={pathFor(Array.from({ length: 7 }, (_, i) => ({ x: PAD.left + (innerW * i) / 6, y: y(50 + Math.sin(i * 1.1) * 14) })))}
            />
            <text className="session-empty" x={PAD.left + innerW / 2} y={y(50) - 22} textAnchor="middle">Play a record and the session starts drawing</text>
          </>
        ) : (
          <>
            <text className="session-axis" x={x(0)} y={HEIGHT - 6} textAnchor={n === 1 ? 'middle' : 'start'}>{n === 1 ? 'first record' : '1st'}</text>
            {n > 1 && <text className="session-axis" x={x(n - 1)} y={HEIGHT - 6} textAnchor="end">latest</text>}
            {focused && <line className="session-cross" x1={x(focus)} x2={x(focus)} y1={PAD.top} y2={PAD.top + innerH} />}
            {lines.map(({ s, runs }) => (
              <g key={s.key}>
                {runs.map((r, i) => (r.length > 1
                  ? <path key={i} className="session-line" style={{ stroke: s.color }} d={pathFor(r)} />
                  : null))}
                {runs.flat().map((p, i) => <circle key={i} className="session-dot" cx={p.x} cy={p.y} r="4" style={{ fill: s.color }} />)}
              </g>
            ))}
            {ends.map(({ s, end, ly }) => (
              <text key={s.key} className="session-end-label" x={end.x + 10} y={ly + 4}>{s.label} {end.v}</text>
            ))}
          </>
        )}
      </svg>

      {n > 0 && (
        // Hidden through a wrapper: a table ignores width: 1px and would widen the page on phones
        <div className="visually-hidden">
          <table>
            <caption>Energy and valence for each record played this session, oldest first</caption>
            <thead><tr><th scope="col">Record</th><th scope="col">Energy</th><th scope="col">Valence</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.timestamp}>
                  <th scope="row">{e.track.title}</th>
                  <td>{hasMood(e.track) ? e.track.energy : 'no data'}</td>
                  <td>{hasMood(e.track) ? e.track.valence : 'no data'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={`session-tip${focused ? ' is-visible' : ''}`} aria-live="polite" style={{ left: tipLeft }}>
        {focused && (
          <>
            <strong>{focused.track.title}</strong>
            {hasMood(focused.track)
              ? SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label} {focused.track[s.key]}</span>)
              : <span>No mood data</span>}
          </>
        )}
      </div>
    </div>
  );
}
