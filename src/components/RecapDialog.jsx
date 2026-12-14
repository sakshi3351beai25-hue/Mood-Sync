import { useRef } from 'react';
import { dayKey } from '../state/diaryStore.js';
import { renderRecapCard, weekLabel } from '../engine/recap-card.js';
import { ui, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';
import { copyText, downloadCard, shareCard, useCard } from './cardFile.js';
import { ShareIcon } from './icons.jsx';

export default function RecapDialog() {
  const { open, recap } = useUI();
  const shareRef = useRef(null);
  const close = () => ui.close('recap');
  const name = recap ? `mood-sync-week-${dayKey(recap.week.monday)}.png` : '';
  const card = useCard(open.recap && Boolean(recap), () => renderRecapCard(recap), name, [recap]);
  if (!recap) return <Dialog open={false} onClose={close} labelledBy="recapTitle"><div /></Dialog>;

  const { week, title, sample } = recap;
  const often = week.top.n > 1 ? ` Most played: ${week.top.track.title} by ${week.top.track.artist}, ${week.top.n} times.` : '';
  const summary = `${sample ? 'A sample week' : 'My week'} on Mood Sync, ${weekLabel(week)}: ${title}. ${week.count} plays, mostly ${week.mood}, average energy ${week.energy}.${often}`;

  return (
    <Dialog open={open.recap} onClose={close} labelledBy="recapTitle" initialFocus={shareRef}>
      <div className="modal-dialog modal-sm">
        <div className="modal-header">
          <h2 id="recapTitle" className="modal-title">{sample ? 'Sample week' : 'Your week'}</h2>
          <CloseButton label="Close recap" onClick={close} />
        </div>
        <div className="modal-body">
          {card.status === 'ready'
            ? <img src={card.url} className="share-card-image" width="1080" height="1350" alt={`Recap card. ${summary}`} />
            : <p>{card.status === 'failed' ? summary : 'Drawing your card…'}</p>}
          <div className="share-actions-row">
            <button type="button" className="btn-primary share-main" ref={shareRef} onClick={() => shareCard(card, { title: 'My week on Mood Sync', text: summary, summary }, close)}><ShareIcon /> Share</button>
            <button type="button" className="btn-secondary" disabled={card.status !== 'ready'} onClick={() => downloadCard(card)}>Download image</button>
            <button type="button" className="btn-secondary" onClick={() => copyText(summary, close)}>Copy as text</button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
