import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { dismissToast, toastStore } from '../state/uiStores.js';
import { useStore } from '../state/store.js';

/**
 * One stack above the mini player. Screen readers hear every message through the live
 * announcer, so the stack itself stays out of the accessibility tree.
 */
function Toast({ item }) {
  const timer = useRef(0);
  const arm = (ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => dismissToast(item.id), ms);
  };
  useEffect(() => {
    arm(item.ms);
    return () => clearTimeout(timer.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className={`toast is-${item.tone}${item.leaving ? ' is-leaving' : ''}`}
      // Reading a toast holds it in place
      onPointerEnter={() => clearTimeout(timer.current)}
      onPointerLeave={() => arm(1500)}
    >
      <p className="toast-text">{item.message}</p>
      {item.tone === 'error' && (
        // Pointer-only close; keyboard users already heard the message and it times out on its own
        <button type="button" className="toast-close" tabIndex={-1} onClick={() => dismissToast(item.id)}>Dismiss</button>
      )}
    </div>
  );
}

export default function Toaster() {
  const { items } = useStore(toastStore);
  return createPortal(
    <div className="toast-stack" aria-hidden="true">
      {items.map((item) => <Toast key={item.id} item={item} />)}
    </div>,
    document.body
  );
}
