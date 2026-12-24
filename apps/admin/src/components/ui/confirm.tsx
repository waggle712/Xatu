'use client';

import type { ReactNode } from 'react';
import { ActionForm } from '../action-form';
import { Modal } from './dialog';
import { useToast } from './toast';

/**
 * Every change staff make goes through this: what will happen, a reason for the audit log, one
 * clear button, and a message only after the API said it worked.
 */
export function ConfirmAction<T>(props: {
  title: ReactNode;
  lead?: ReactNode;
  label: string;
  path: string;
  body: (reason: string) => object | string;
  danger?: boolean;
  wide?: boolean;
  minReason?: number;
  reasonLabel?: string;
  reasonHint?: string;
  reasonIdeas?: readonly string[];
  /** What to say when it worked. */
  done: string | ((result: T) => string);
  onClose: () => void;
  onDone: (result: T) => void;
  children?: ReactNode;
}) {
  const toast = useToast();
  return (
    <Modal title={props.title} lead={props.lead} wide={props.wide} onClose={props.onClose}>
      <ActionForm<T>
        label={props.label}
        path={props.path}
        body={props.body}
        danger={props.danger}
        minReason={props.minReason}
        reasonLabel={props.reasonLabel}
        reasonHint={props.reasonHint}
        reasonIdeas={props.reasonIdeas}
        onCancel={props.onClose}
        onDone={(r) => {
          toast(typeof props.done === 'function' ? props.done(r) : props.done);
          props.onDone(r);
          props.onClose();
        }}
      >
        {props.children}
      </ActionForm>
    </Modal>
  );
}
