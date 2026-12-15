import { useEffect, useRef, useState } from 'react';
import { player } from '../engine/player.js';
import { hasMood } from '../engine/library.js';
import { handleSeekKeys, seekValueText } from '../engine/a11y.js';
import { formatTime, usePlayer, usePlayerTime } from '../state/engineStores.js';
import { chronological, describeSession, useSession } from '../state/sessionStore.js';
import { useTheme, VINYL_FINISHES } from '../state/uiStores.js';
import RecordData from './RecordData.jsx';

/**
 * The deck: platter and vinyl, the draggable tonearm (also a keyboard slider), the speed
 * switch and the status light. Ported from turntable.js.
 */

const REVOLUTION_MS = 2400;                 // one turn at 33⅓
const RPM_RATE = { '33⅓': 1, '45': 1.35 };  // 45 / 33⅓
const SPIN_UP_MS = 900;                     // a platter takes a beat to reach speed
const SPIN_DOWN_MS = 650;
const REST_ANGLE = 0;                       // resting on the stand
const LEAD_IN_ANGLE = 16;                   // outer edge of the vinyl (0%)
const RUNOUT_ANGLE = 35;                    // inner runout groove (100%)
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const angleFromProgress = (p) => LEAD_IN_ANGLE + p * (RUNOUT_ANGLE - LEAD_IN_ANGLE);
const progressFromAngle = (a) => {
  if (a <= LEAD_IN_ANGLE) return 0;
  if (a >= RUNOUT_ANGLE) return 1;
  return (a - LEAD_IN_ANGLE) / (RUNOUT_ANGLE - LEAD_IN_ANGLE);
};

export default function Turntable() {
  const { track, isPlaying } = usePlayer();
  const { progress, currentTime } = usePlayerTime();
  const { history } = useSession();
  const { vinyl } = useTheme();
  const [rpm, setRpm] = useState('33⅓');
  const [hasPlayed, setHasPlayed] = useState(false);

  const vinylRef = useRef(null);
  const armRef = useRef(null);
  const tooltipRef = useRef(null);
  const spin = useRef(null);
  const spinRate = useRef(0);
  const rampFrame = useRef(0);
  const dragging = useRef(false);
  const angle = useRef(REST_ANGLE);

  // Position the arm and keep its slider semantics in step
  const setAngle = (a) => {
    angle.current = a;
    const arm = armRef.current;
    if (!arm) return;
    arm.style.transform = `rotate(${a}deg)`;
    const seconds = Math.floor(progressFromAngle(a) * player.duration);
    arm.setAttribute('aria-valuemax', String(player.duration));
    arm.setAttribute('aria-valuenow', String(seconds));
    arm.setAttribute('aria-valuetext', seekValueText(seconds, { lifted: a < LEAD_IN_ANGLE }));
  };

  // Ease the platter toward a target speed (0 = stopped). Reduced motion: the record stays still.
  const rampSpin = (target, ms) => {
    cancelAnimationFrame(rampFrame.current);
    const anim = spin.current;
    if (!anim) return;
    if (prefersReducedMotion()) {
      anim.pause();
      spinRate.current = 0;
      return;
    }
    const from = spinRate.current;
    const start = performance.now();
    if (target > 0 && anim.playState !== 'running') anim.play();
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      spinRate.current = from + (target - from) * eased;
      anim.playbackRate = Math.max(spinRate.current, 0.001);
      if (t < 1) rampFrame.current = requestAnimationFrame(step);
      else if (target === 0) anim.pause();
    };
    rampFrame.current = requestAnimationFrame(step);
  };

  // One endless revolution; speed changes ramp its playbackRate instead of restarting it
  useEffect(() => {
    spin.current = vinylRef.current.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: REVOLUTION_MS, iterations: Infinity }
    );
    spin.current.pause();
    setAngle(REST_ANGLE);
    return () => {
      cancelAnimationFrame(rampFrame.current);
      spin.current?.cancel();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isPlaying) {
      setHasPlayed(true);
      rampSpin(RPM_RATE[rpm], SPIN_UP_MS);
      setAngle(angleFromProgress((player.currentTime / player.duration) || 0));
    } else {
      rampSpin(0, SPIN_DOWN_MS);
      // Lift the arm back if the record is at its start
      if (player.currentTime === 0) setAngle(REST_ANGLE);
    }
  }, [isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isPlaying) rampSpin(RPM_RATE[rpm], 500);
  }, [rpm]); // eslint-disable-line react-hooks/exhaustive-deps

  // The needle follows the groove while playing, or wherever a paused seek left it
  useEffect(() => {
    if (dragging.current) return;
    if (player.isPlaying || currentTime > 0) setAngle(angleFromProgress(progress));
    else setAngle(REST_ANGLE);
  }, [progress, currentTime]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dragging the arm: listen on the window so the drag survives leaving the arm
  useEffect(() => {
    const arm = armRef.current;
    const onMove = (e) => {
      if (!dragging.current) return;
      // Pivot = untransformed position + computed transform-origin (it changes on small screens)
      const deck = arm.offsetParent;
      const deckRect = deck.getBoundingClientRect();
      const [ox, oy] = getComputedStyle(arm).transformOrigin.split(' ').map(parseFloat);
      const pivotX = deckRect.left + deck.clientLeft + arm.offsetLeft + ox;
      const pivotY = deckRect.top + deck.clientTop + arm.offsetTop + oy;
      let deg = Math.atan2(e.clientX - pivotX, e.clientY - pivotY) * (180 / Math.PI) * -1 + 180;
      if (deg > 180) deg -= 360;
      const clamped = Math.max(REST_ANGLE, Math.min(RUNOUT_ANGLE + 3, deg));
      setAngle(clamped);
      if (tooltipRef.current) {
        tooltipRef.current.textContent = `Seek to ${formatTime(Math.floor(progressFromAngle(clamped) * player.duration))}`;
      }
    };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      arm.classList.remove('is-dragging');
      player.seekToRatio(progressFromAngle(angle.current));
      if (angle.current <= LEAD_IN_ANGLE - 4) {
        // Back on the rest stand
        player.pause();
        setAngle(REST_ANGLE);
      } else if (!player.isPlaying) {
        // Dropped onto the grooves: play
        player.play();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    arm.addEventListener('lostpointercapture', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      arm.removeEventListener('lostpointercapture', onUp);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onArmDown = (e) => {
    e.preventDefault();
    dragging.current = true;
    armRef.current.classList.add('is-dragging');
    armRef.current.setPointerCapture(e.pointerId);
  };

  // Clicking the platter seeks by horizontal position (a pointer shortcut; the arm is the slider)
  const onPlatterClick = (e) => {
    if (dragging.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    player.seekToRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
    if (!player.isPlaying) player.play();
  };

  const ledText = isPlaying ? `Playing · ${rpm} RPM` : hasPlayed ? 'Paused' : 'Standby';
  const entries = chronological(history);
  const reading = hasMood(track)
    ? `Record showing ${track.mood}: energy ${track.energy}, valence ${track.valence}.`
    : 'Record with no mood data.';

  return (
    <div className="turntable-deck" id="turntableDeck">
      <div className="deck-status-led" aria-hidden="true">
        <span className={`led-dot${isPlaying ? ' playing' : ''}`} />
        <span>{ledText}</span>
      </div>

      {/* Tab order follows the deck top to bottom: tonearm, label, speed */}
      <div
        ref={armRef}
        className="tonearm-assembly"
        id="tonearmAssembly"
        role="slider"
        aria-label="Tonearm needle position"
        aria-describedby="tonearmKeyHint"
        aria-valuemin="0"
        tabIndex={0}
        onPointerDown={onArmDown}
        onKeyDown={(e) => handleSeekKeys(e.nativeEvent)}
      >
        <span className="tonearm-drag-tooltip" ref={tooltipRef} aria-hidden="true">Drag needle to seek</span>
        <div className="tonearm-base"><div className="tonearm-pivot-screw" /></div>
        <div className="tonearm-counterweight" />
        <div className="tonearm-wand">
          <div className="tonearm-headshell">
            <div className="cartridge-accent" />
            <div className="needle-stylus" />
          </div>
        </div>
      </div>

      <span className="tonearm-key-hint" id="tonearmKeyHint">← → seek · Space drops or lifts the needle</span>

      <div className="turntable-platter" id="turntablePlatter" title="Click platter or drag tonearm to seek" onClick={onPlatterClick}>
        <div
          ref={vinylRef}
          className="vinyl-record"
          id="vinylRecord"
          role="img"
          aria-label={`${reading} ${describeSession(history)}`}
          style={{ background: VINYL_FINISHES[vinyl] }}
        >
          <div className="vinyl-grooves" />
          {/* Strobe rim around the label: the one part that visibly turns */}
          <div className="vinyl-center-label" />
        </div>
        <RecordData track={track} entries={entries} />
      </div>

      <div className="tonearm-rest" aria-hidden="true" />

      <div className="deck-speed-switch" role="group" aria-label="RPM Speed Switch">
        {[['33⅓', '33 RPM'], ['45', '45 RPM']].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`speed-badge${rpm === value ? ' active' : ''}`}
            aria-pressed={rpm === value}
            onClick={() => setRpm(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
