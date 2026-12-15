import { useEffect, useMemo, useState } from 'react';
import { hasMood } from '../engine/library.js';
import { addDays, dayDate, dayKey, readPlays, readWeek, sampleDays, setNote, useDiary, weekStart } from '../state/diaryStore.js';
import { useAccount } from '../state/accountStore.js';
import { useLibrary } from '../state/engineStores.js';
import { personality } from '../state/sessionStore.js';
import { ui } from '../state/uiStores.js';
import { weekLabel } from '../engine/recap-card.js';
import { moodColor } from './mood.js';
import { replay } from './replay.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const records = (n) => `${n} record${n === 1 ? '' : 's'}`;
const longDate = (date) => date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

function Stepper({ label, what, onBack, onForward, canForward }) {
  return (
    <div className="diary-stepper">
      <button type="button" className="btn-icon" aria-label={`Previous ${what}`} onClick={onBack}>‹</button>
      <h3 className="diary-period" aria-live="polite">{label}</h3>
      <button type="button" className="btn-icon" aria-label={`Next ${what}`} disabled={!canForward} onClick={onForward}>›</button>
    </div>
  );
}

function Calendar({ days, today, month, setMonth, selected, onSelect }) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  const todayKey = dayKey(today);
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="diary-calendar">
      <Stepper
        label={first.toLocaleDateString([], { month: 'long', year: 'numeric' })}
        what="month"
        onBack={() => shift(-1)}
        onForward={() => shift(1)}
        canForward={first < new Date(today.getFullYear(), today.getMonth(), 1)}
      />
      <div className="diary-grid">
        {WEEKDAYS.map((d) => <span key={d} className="diary-weekday" aria-hidden="true">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length }, (_, i) => {
          const date = addDays(first, i);
          const key = dayKey(date);
          const day = days[key];
          const read = readPlays(day?.plays || []);
          const what = read.count ? `${read.mood ? `mostly ${read.mood}` : 'mood unknown'}, ${records(read.count)}` : 'nothing played';
          return (
            <button
              key={key}
              type="button"
              className={`diary-day${read.count ? ' has-plays' : ''}${key === todayKey ? ' is-today' : ''}`}
              style={read.count ? { '--day-mood': moodColor(read.mood || 'unknown') } : undefined}
              aria-label={`${longDate(date)}: ${what}${day?.note ? ', has a note' : ''}`}
              aria-pressed={selected === key}
              disabled={key > todayKey}
              onClick={() => onSelect(key)}
            >
              <span className="diary-number">{i + 1}</span>
              {read.count > 0 && <span className="diary-mood" aria-hidden="true">{read.mood || '?'}</span>}
              {day?.note && <span className="diary-note-mark" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NoteField({ dayId, saved }) {
  return (
    <label className="diary-note">
      <span>Your note</span>
      <textarea
        rows="3"
        maxLength="500"
        value={saved}
        placeholder="What was going on that day?"
        onChange={(e) => setNote(dayId, e.target.value)}
      />
    </label>
  );
}

function DayDetail({ dayId, day, lib, sample }) {
  const plays = day?.plays || [];
  const read = readPlays(plays);
  return (
    <div className="diary-detail">
      <h3 className="diary-period">{longDate(dayDate(dayId))}</h3>
      {plays.length === 0 ? (
        <p className="history-empty">Nothing played this day.</p>
      ) : (
        <>
          <p className="past-session-figures">
            {records(read.count)}{read.mood && ` • Mostly ${read.mood} • Average energy ${read.energy} • Average valence ${read.valence}`}
          </p>
          <ol className="past-session-list diary-plays">
            {plays.map(({ track, time, timestamp }) => (
              <li key={timestamp}>
                <button type="button" className="btn-row past-session-play" aria-label={`Play ${track.title} by ${track.artist}`} onClick={() => replay(track, lib)}>{track.title}</button>
                <span className="history-sub">{track.artist} • {hasMood(track) ? track.mood : 'Mood unknown'} • {time}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {sample
        ? day?.note && <p className="diary-sample-note">“{day.note}”</p>
        : <NoteField dayId={dayId} saved={day?.note || ''} />}
    </div>
  );
}

function Week({ days, today, lib, sample }) {
  const [back, setBack] = useState(0);
  useEffect(() => { setBack(sample ? 1 : 0); }, [sample]); // last week is the full one in the sample
  const week = useMemo(() => readWeek(days, addDays(weekStart(today), -7 * back)), [days, back, dayKey(today)]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = personality(week.plays, lib.tracks);
  const ready = !read.pending && week.mood !== null;
  const left = 3 - week.count;
  return (
    <div className="diary-week">
      <div className="session-history-head">
        <h3 className="session-history-title">Your week</h3>
        <Stepper label={weekLabel(week)} what="week" onBack={() => setBack(back + 1)} onForward={() => setBack(back - 1)} canForward={back > 0} />
      </div>
      <div className="diary-week-body">
        <ul className="week-bars" aria-label="Average energy each day">
          {week.days.map((d, i) => (
            <li key={d.key}>
              <span className="visually-hidden">{longDate(d.date)}: {d.energy === null ? 'no mood data' : `energy ${d.energy}, mostly ${d.mood}`}</span>
              <span className="week-value" aria-hidden="true">{d.energy ?? ''}</span>
              <span className="week-bar" aria-hidden="true" style={{ height: `${d.energy === null ? 0 : Math.max(5, d.energy)}px`, background: moodColor(d.mood || 'unknown') }} />
              <span className="week-day" aria-hidden="true">{WEEKDAYS[i]}</span>
            </li>
          ))}
        </ul>
        <div className="week-words">
          <p className="personality-title">{ready ? read.title : 'Still listening'}</p>
          {ready ? (
            <>
              <p>{records(week.count)} on {week.daysListened} day{week.daysListened === 1 ? '' : 's'}, mostly {week.mood}.</p>
              <p>{week.top.n > 1 ? `Most played: ${week.top.track.title}, ${week.top.n} times.` : 'No record played twice.'}</p>
            </>
          ) : (
            <p>{left > 0 ? `Play ${left} more record${left === 1 ? '' : 's'} this week for a recap.` : 'None of this week’s records have mood data.'}</p>
          )}
          <button type="button" className="btn-primary" aria-haspopup="dialog" disabled={!ready} onClick={() => ui.open('recap', { recap: { week, title: read.title, summary: read.summary, sample } })}>
            Make a recap card
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Diary() {
  const { days: own } = useDiary();
  const lib = useLibrary();
  const { user } = useAccount();
  const [sample, setSample] = useState(false);
  const today = new Date();
  const todayKey = dayKey(today);
  const samples = useMemo(() => sampleDays(dayDate(todayKey)), [todayKey]);
  const days = sample ? samples : own;
  const [month, setMonth] = useState(today);
  const [selected, setSelected] = useState(todayKey);

  return (
    <section id="diary" className="section-container" aria-labelledby="diaryTitle">
      <div className="section-header">
        <div className="section-title-wrap">
          <h2 className="section-title" id="diaryTitle">The mood diary</h2>
          <p className="section-desc">
            {sample
              ? 'These days are made up to show how a full diary looks. Nothing here is saved.'
              : `Each day takes the colour of what you played most. ${user ? 'It’s saved to your account.' : 'It stays in this browser for a year.'}`}
          </p>
        </div>
        <button type="button" className={`btn-secondary${sample ? ' active' : ''}`} aria-pressed={sample} onClick={() => setSample(!sample)}>
          {sample ? 'Back to my diary' : 'Show a sample diary'}
        </button>
      </div>
      <div className="diary-layout">
        <Calendar days={days} today={today} month={month} setMonth={setMonth} selected={selected} onSelect={setSelected} />
        <DayDetail dayId={selected} day={days[selected]} lib={lib} sample={sample} />
      </div>
      <Week days={days} today={today} lib={lib} sample={sample} />
    </section>
  );
}
