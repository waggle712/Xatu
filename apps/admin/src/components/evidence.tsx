'use client';

import { useState } from 'react';
import { Modal } from './ui/dialog';

/** Photos someone sent as proof; press one to see it large. */
export function Evidence(props: {
  photos: { url: string; width: number; height: number }[];
  from: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = open === null ? null : props.photos[open];
  return (
    <>
      <div className="evidence">
        {props.photos.map((p, i) => (
          <button
            key={p.url}
            type="button"
            aria-label={`Open photo ${i + 1} from ${props.from}`}
            onClick={() => setOpen(i)}
          >
            <img src={p.url} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {shown && (
        <Modal
          wide
          title={`Photo ${open! + 1} of ${props.photos.length} from ${props.from}`}
          onClose={() => setOpen(null)}
        >
          <img
            src={shown.url}
            alt={`Sent by ${props.from}`}
            style={{ display: 'block', maxWidth: '100%', maxHeight: '72dvh', margin: '0 auto' }}
          />
        </Modal>
      )}
    </>
  );
}
