import { useEffect, useState } from 'react';
import { toast, toastError } from '../state/uiStores.js';

/**
 * Cards as files: drawn when their dialog opens, so Share and Download act at once on the click
 */

// On claude.ai the page runs in a frame that can't download or share by itself
export const IN_CLAUDE = import.meta.env.MODE === 'claude';

export function useCard(open, draw, name, deps) {
  const [card, setCard] = useState({ status: 'idle' });
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    let url = '';
    setCard({ status: 'drawing' });
    draw().then((blob) => {
      if (!current) return;
      url = URL.createObjectURL(blob);
      setCard({ status: 'ready', url, file: new File([blob], name, { type: 'image/png' }) });
    }).catch(() => {
      if (current) setCard({ status: 'failed' });
    });
    return () => {
      current = false;
      // Let a download that just started finish reading the picture
      if (url) setTimeout(() => URL.revokeObjectURL(url), 10000);
    };
  }, [open, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return card;
}

export async function downloadCard(card) {
  if (IN_CLAUDE) {
    const downloads = await window.claude?.use?.('downloads').catch(() => null);
    if (!downloads) {
      toast('Downloads aren’t available here. Right-click or press and hold the picture to save it.');
      return;
    }
    try {
      await downloads.save({ filename: card.file.name, data: card.file });
      toast('Card saved');
    } catch {
      toastError('The card wasn’t saved. Try again, or right-click the picture to save it.');
    }
    return;
  }
  const link = document.createElement('a');
  link.href = card.url;
  link.download = card.file.name;
  link.click();
  toast('Card downloaded');
}

export function copyText(text, done) {
  if (!navigator.clipboard) {
    toast('Copying isn’t available in this browser.');
    return;
  }
  navigator.clipboard.writeText(text).then(() => {
    toast('Summary copied');
    done?.();
  }).catch(() => {
    toastError('Couldn’t copy: the browser blocked clipboard access. Select the text and copy it yourself.');
  });
}

// A link to this computer is no use to anyone else
const isLocal = () => ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);

export async function shareCard(card, { title, text, summary }, done) {
  const data = { title, text, ...(isLocal() ? {} : { url: window.location.href }) };
  if (card.file && navigator.canShare?.({ files: [card.file] })) data.files = [card.file];
  if (!navigator.share || IN_CLAUDE) { copyText(summary, done); return; }
  try {
    await navigator.share(data);
  } catch (err) {
    if (err.name !== 'AbortError') copyText(summary, done);
  }
}
