import { useEffect, useRef } from 'react';
import { player } from '../engine/player.js';
import { actions, usePlayer, usePlayerTime } from '../state/engineStores.js';
import { ui } from '../state/uiStores.js';
import { HeartIcon, ListIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon } from './icons.jsx';

export default function MiniPlayer() {
  const { track, isPlaying, liked } = usePlayer();
  const { progress } = usePlayerTime();
  const ref = useRef(null);

  // One set of controls at a time: the mini player steps aside while the hero transport is visible
  useEffect(() => {
    const hero = document.querySelector('.turntable-info-panel .playback-controls-row');
    if (!hero || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      document.body.classList.toggle('hero-transport-visible', entry.isIntersecting);
      if (ref.current) ref.current.inert = entry.isIntersecting;
    }, { threshold: 0.6 });
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  const seek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    player.seekToRatio(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
  };

  return (
    <aside className="mini-player-bar" id="miniPlayerBar" ref={ref} aria-label="Persistent Mini Audio Player">
      <div className="mini-player-inner">
        <div className="mini-track-info">
          <img src={track.artwork} alt="" className="mini-thumb" />
          <div className="mini-text-wrap">
            <span className="mini-track-title">{track.title}</span>
            <span className="mini-track-artist">{track.artist}</span>
          </div>
        </div>

        <div className="mini-center-controls">
          <div className="mini-buttons-row">
            <button type="button" className="btn-ghost" aria-label="Previous record" onClick={actions.prev}><PrevIcon size={16} /></button>
            <button type="button" className="btn-icon" aria-label={isPlaying ? 'Pause' : 'Play'} onClick={actions.togglePlay}>
              {isPlaying ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
            </button>
            <button type="button" className="btn-ghost" aria-label="Next record" onClick={actions.next}><NextIcon size={16} /></button>
          </div>
          <div
            className="mini-scrub-bar"
            role="progressbar"
            aria-label="Record progress"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(progress * 100)}
            onClick={seek}
          >
            <div className="mini-scrub-fill" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>

        <div className="mini-actions-right">
          <button type="button" className="btn-ghost" aria-label="Like record" aria-pressed={liked} onClick={() => actions.toggleLike()}>
            <HeartIcon size={18} liked={liked} />
          </button>
          <button type="button" className="btn-ghost" id="miniBtnQueue" aria-label="Edit Up next" onClick={() => ui.open('queue')}>
            <ListIcon />
          </button>
          <a href="#hero-turntable" className="btn-secondary btn-compact">Back to the turntable</a>
        </div>
      </div>
    </aside>
  );
}
