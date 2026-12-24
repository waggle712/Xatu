'use client';

import { type ReactNode, useState } from 'react';
import { ConfirmAction } from '../ui/confirm';
import { orNull, TextField } from './bits';

/** Yes or no to a colleague's request. A no needs a few words, so they know why. */
export function DecideForm(props: {
  title: string;
  lead: ReactNode;
  /** What they wrote. */
  note: string | null;
  path: string;
  onClose: () => void;
  onDone: () => void;
  children?: ReactNode;
}) {
  const [approve, setApprove] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  return (
    <ConfirmAction
      title={props.title}
      lead={props.lead}
      label={approve === null ? 'Send answer' : approve ? 'Approve' : 'Turn it down'}
      danger={approve === false}
      minReason={0}
      path={props.path}
      body={() => {
        if (approve === null) return 'Choose Approve or Turn it down.';
        if (!approve && !note.trim()) return 'Say why, so they know what to do.';
        return { approve, note: orNull(note) };
      }}
      done="Decided. They get a notice."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {props.note && <blockquote className="quote pre">{props.note}</blockquote>}
      {props.children}
      <fieldset className="choices row">
        <legend>Your decision</legend>
        {[
          [true, 'Approve'],
          [false, 'Turn it down'],
        ].map(([v, label]) => (
          <label key={String(v)} className="choice">
            <input
              type="radio"
              name="approve"
              checked={approve === v}
              onChange={() => setApprove(v as boolean)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <TextField
        label="A few words for them"
        area
        max={500}
        value={note}
        onChange={setNote}
        required={approve === false}
      />
    </ConfirmAction>
  );
}
