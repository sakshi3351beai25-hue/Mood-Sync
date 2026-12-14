import { forwardRef, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { dialogs } from '../engine/a11y.js';

/**
 * A dialog rendered straight into <body>, so the shared dialog manager can make the rest of
 * the page inert while it is open, close it on Escape, and hand focus back on close.
 * Content stays mounted while closed: overlays fade, they don't pop in and out of the DOM.
 */
export default function Dialog({
  id,
  open,
  onClose,
  className = 'modal-overlay',
  labelledBy,
  label,
  initialFocus,
  children
}) {
  const ref = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Closed dialogs start inert, exactly like the static markup did
  useLayoutEffect(() => {
    if (ref.current && !open) ref.current.inert = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      dialogs.open(el, {
        initialFocus: initialFocus?.current || null,
        onEscape: () => onCloseRef.current()
      });
    } else {
      dialogs.close(el);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <div
      ref={ref}
      id={id}
      className={className}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={label}
      onClick={(e) => { if (e.target === ref.current) onCloseRef.current(); }}
    >
      {children}
    </div>,
    document.body
  );
}

export const CloseButton = forwardRef(function CloseButton({ label, onClick, ...rest }, ref) {
  return (
    <button type="button" className="btn-icon" aria-label={label} onClick={onClick} ref={ref} {...rest}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
});
