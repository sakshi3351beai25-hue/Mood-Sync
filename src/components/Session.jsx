import { useState } from 'react';
import { hasMood } from '../engine/library.js';
import { formatTime, useLibrary } from '../state/engineStores.js';
import { chronological, deletePastSession, describeSession, personality, sessionTrend, startNewSession, useSession } from '../state/sessionStore.js';
import { toast } from '../state/uiStores.js';
import { replay } from './replay.js';
import { openShare } from './ShareDialog.jsx';
import SessionChart from './SessionChart.jsx';

const plural = (n) => `${n} record${n === 1 ? '' : 's'}`;
const sessionDate = (timestamp) => new Date(timestamp).toLocaleString([], {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});

function PastSession({ session, lib }) {
  const [confirming, setConfirming] = useState(false);
  const { history } = session;
  const read = personality(history, lib.tracks);
  const trend = sessionTrend(history);
  const known = history.some((h) => hasMood(h.track));
  const date = sessionDate(session.id);
  return (
    <details className="past-session">
      <summary>
        <span className="past-session-name">{read.pending ? 'A short listen' : read.title}</span>
        <span className="past-session-meta">{date} • {plural(history.length)}{trend && `, ${trend}`}</span>
      </summary>
      <div className="past-session-body">
        {!read.pending && known && (
          <p className="past-session-figures">Average energy {read.stats.energy} • Average valence {read.stats.valence} • Mostly {read.stats.mood}</p>
        )}
        <ol className="past-session-list">
          {chronological(history).map(({ track, timestamp, time }) => (
            <li key={timestamp}>
              <button type="button" className="btn-row past-session-play" aria-label={`Play ${track.title} by ${track.artist}`} onClick={() => replay(track, lib)}>
                {track.title}
              </button>
              <span className="history-sub">{track.artist} • {hasMood(track) ? track.mood : 'Mood unknown'} • {time}</span>
            </li>
          ))}
        </ol>
        {/* Deleting can't be undone, so the button asks once more */}
        <button
          type="button"
          className="link-btn"
          aria-label={confirming ? `Confirm: delete the session from ${date}` : `Delete the session from ${date}`}
          onBlur={() => setConfirming(false)}
          onClick={() => {
            if (!confirming) { setConfirming(true); return; }
            deletePastSession(session.id);
            toast('Session deleted.');
          }}
        >
          {confirming ? 'Delete for good?' : 'Delete session'}
        </button>
      </div>
    </details>
  );
}

export function SessionSection() {
  const { history, past } = useSession();
  const lib = useLibrary();
  const read = personality(history, lib.tracks);
  const stats = [
    ['Average energy', read.stats.energy],
    ['Average valence', read.stats.valence],
    ['Most-played mood', read.stats.mood],
    ['Moods explored', read.stats.diversity]
  ];

  return (
    <section id="history-personality" className="section-container" aria-labelledby="sessionTitle">
      <div className="section-header">
        <div className="section-title-wrap">
          <h2 className="section-title" id="sessionTitle">The session</h2>
          <p className="section-desc">A read on this session, drawn from the energy and valence of the records you actually play. It stays if you reload, and ends after four quiet hours.</p>
        </div>
      </div>

      <article className={`personality-card${read.pending ? ' is-pending' : ''}`}>
        <div>
          <h3 className="personality-title">{read.title}</h3>
          <p className="personality-summary">{read.summary}</p>
        </div>

        <div className="session-figures">
          {/* The session drawn as two lines: each played record adds a point */}
          <figure className="session-chart" aria-labelledby="sessionChartTitle">
            <figcaption className="session-chart-head">
              <span className="session-chart-title" id="sessionChartTitle">Energy and valence, record by record</span>
              <span className="session-chart-legend" aria-hidden="true">
                <span className="session-key is-energy">Energy</span>
                <span className="session-key is-valence">Valence</span>
              </span>
            </figcaption>
            <SessionChart entries={chronological(history)} />
          </figure>

          <div className="personality-stats-grid">
            {stats.map(([label, value]) => (
              <div className="pstat-box" key={label}>
                <span className="pstat-label">{label}</span>
                <span className="pstat-value">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </article>

      <div className="session-history">
        <div className="session-history-head">
          <h3 className="session-history-title">Played this session</h3>
          {history.length > 0 && (
            <button type="button" className="btn-secondary btn-compact" onClick={() => { startNewSession(); toast('Session saved below. A new one starts with your next record.'); }}>
              Start a new session
            </button>
          )}
        </div>
        <div className="history-timeline">
          {history.length === 0 ? (
            <p className="history-empty">Nothing played yet this session. Records you play will appear here.</p>
          ) : history.map((item) => (
            <article className="history-item" key={item.timestamp}>
              <img src={item.track.artwork} alt="" className="history-thumb" />
              <div>
                <button type="button" className="btn-row history-play" aria-label={`Play ${item.track.title} again`} onClick={() => replay(item.track, lib)}>
                  {item.track.title}
                </button>
                <div className="history-sub">{item.track.artist} • <em>{item.track.album}</em></div>
              </div>
              <span className="badge-mood">{hasMood(item.track) ? item.track.mood : 'Mood unknown'}</span>
              <span className="history-duration">{formatTime(item.track.duration)}</span>
              <span className="history-time">{item.time}</span>
            </article>
          ))}
        </div>
      </div>

      {past.length > 0 && (
        <div className="session-history">
          <h3 className="session-history-title">Past sessions</h3>
          <div className="history-timeline">
            {past.map((s) => <PastSession key={s.id} session={s} lib={lib} />)}
          </div>
        </div>
      )}
    </section>
  );
}

export function Afterlight() {
  const { history } = useSession();
  return (
    <section id="afterlight" className="section-container afterlight" aria-labelledby="afterlightTitle">
      <h2 className="section-title afterlight-title" id="afterlightTitle">Afterlight</h2>
      <p className="afterlight-session">{describeSession(history)}</p>
      <p className="section-desc" id="afterlightDesc">Take the record on the platter home as a mood card, or go back for one more. The rings stay until you start a new session.</p>
      <div className="afterlight-actions">
        {/* Afterlight closes a session; with nothing played yet there is nothing to take home */}
        <button type="button" className="btn-primary" aria-haspopup="dialog" aria-describedby="afterlightDesc" disabled={history.length === 0} onClick={openShare}>
          Share a mood card
        </button>
        <a href="#hero-turntable" className="btn-secondary">Back to the turntable</a>
      </div>
    </section>
  );
}
