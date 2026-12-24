'use client';

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

/**
 * A modal on the browser's own <dialog>: focus stays inside, Esc closes it, and focus goes back
 * to where it was. It is only mounted while open, so a form inside starts clean each time.
 */
export function Modal(props: {
  title: ReactNode;
  lead?: ReactNode;
  wide?: boolean | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={props.wide ? 'modal wide' : 'modal'}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      // A press that starts and ends on the backdrop closes it.
      onMouseDown={(e) => e.target === ref.current && props.onClose()}
    >
      <div className="modal-head">
        <div>
          <h2 id={id}>{props.title}</h2>
          {props.lead && <p>{props.lead}</p>}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={props.onClose}>
          <X size={19} aria-hidden />
        </button>
      </div>
      <div className="modal-body">{props.children}</div>
    </dialog>
  );
}
