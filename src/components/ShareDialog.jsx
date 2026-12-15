import { useRef } from 'react';
import { player } from '../engine/player.js';
import { hasMood } from '../engine/library.js';
import { moodCardName, renderMoodCard } from '../engine/mood-card.js';
import { toast, ui, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';
import { copyText, downloadCard, shareCard, useCard } from './cardFile.js';
import { ShareIcon } from './icons.jsx';

// A card of dashes says nothing: without mood data there is no card to share
export function openShare() {
  const track = player.currentTrack;
  if (!track) return;
  if (!hasMood(track)) {
    toast('This record has no mood data, so there’s no mood card to share.');
    return;
  }
  ui.open('share', { shareTrack: track });
}

// One honest line about where the numbers came from
function moodSummary(track) {
  if (!hasMood(track)) return 'Mood unknown: no audio features for this track.';
  const source = track.source === 'spotify' ? 'audio features from ReccoBeats' : 'from the Mood Sync demo library';
  return `Mood: ${track.mood}, energy ${track.energy}, valence ${track.valence} (${source}).`;
}

export default function ShareDialog() {
  const { open, shareTrack } = useUI();
  const shareRef = useRef(null);
  const track = shareTrack || player.currentTrack;
  const card = useCard(open.share && hasMood(track), () => renderMoodCard(track), moodCardName(track), [track]);
  const close = () => ui.close('share');

  const summary = `🎧 Mood Sync • Now Playing: "${track.title}" by ${track.artist}\n${moodSummary(track)}`;
  const share = () => shareCard(card, {
    title: `${track.title} — Mood Sync`,
    text: `Listening to "${track.title}" by ${track.artist} on Mood Sync. ${moodSummary(track)}`,
    summary
  }, close);

  return (
    <Dialog open={open.share} onClose={close} labelledBy="shareModalTitle" initialFocus={shareRef}>
      <div className="modal-dialog modal-sm">
        <div className="modal-header">
          <h2 id="shareModalTitle" className="modal-title">Share mood card</h2>
          <CloseButton label="Close share" onClick={close} />
        </div>
        <div className="modal-body">
          {card.status === 'ready' ? (
            <img
              src={card.url}
              className="share-card-image"
              width="1080"
              height="1350"
              alt={`Mood card: ${track.title} by ${track.artist}. ${moodSummary(track)}`}
            />
          ) : (
            <div className="share-card-preview">
              <div className="share-card-header">
                <span className="brand-text share-brand">Mood <span>Sync</span></span>
                <span className="badge-mood">{track.mood}</span>
              </div>
              <img src={track.artwork} alt={`${track.album} cover`} className="share-artwork-hero" />
              <div>
                <h3 className="share-track-title">{track.title}</h3>
                <p className="share-track-artist">{track.artist}</p>
              </div>
              <div className="share-metrics-row">
                <div className="share-metric-box"><div className="share-metric-label">Energy</div><strong className="share-metric-value">{track.energy}</strong></div>
                <div className="share-metric-box"><div className="share-metric-label">Valence</div><strong className="share-metric-value">{track.valence}</strong></div>
                <div className="share-metric-box"><div className="share-metric-label">Tempo</div><strong className="share-metric-value">{track.tempo ? `${track.tempo} BPM` : '—'}</strong></div>
              </div>
            </div>
          )}
          <div className="share-actions-row">
            <button type="button" className="btn-primary" id="btnNativeShare" ref={shareRef} onClick={share}><ShareIcon /> Share</button>
            <button type="button" className="btn-secondary" disabled={card.status !== 'ready'} onClick={() => downloadCard(card)}>
              {card.status === 'failed' ? 'Image unavailable' : 'Download image'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => copyText(summary, close)}>Copy as text</button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
