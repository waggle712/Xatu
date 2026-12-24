'use client';

import { useState } from 'react';
import { REPORT_TARGET } from '@/lib/client/labels';
import { ConfirmAction } from './ui/confirm';

/** Resolve a report (action or dismiss). Shared by the reports list and the conversation view. */
export function ReportResolve(props: {
  reportId: string;
  targetType: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [outcome, setOutcome] = useState<'actioned' | 'dismissed'>('actioned');
  const [hold, setHold] = useState(true);
  const holdable = ['product', 'review'].includes(props.targetType);
  const what = (REPORT_TARGET[props.targetType] ?? props.targetType).toLowerCase();
  return (
    <ConfirmAction
      title="Resolve this report"
      label={outcome === 'actioned' ? 'Resolve report' : 'Dismiss report'}
      path={`reports/${props.reportId}/resolve`}
      reasonLabel="What you found"
      body={(reason) => ({
        status: outcome,
        resolution: reason,
        holdContent: outcome === 'actioned' && holdable && hold,
      })}
      done={outcome === 'actioned' ? 'Report resolved' : 'Report dismissed'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <fieldset className="choices">
        <legend>Result</legend>
        <label className="choice">
          <input
            type="radio"
            name="outcome"
            checked={outcome === 'actioned'}
            onChange={() => setOutcome('actioned')}
          />
          <span>
            The report is right
            <small>It breaks the rules and something was done about it</small>
          </span>
        </label>
        <label className="choice">
          <input
            type="radio"
            name="outcome"
            checked={outcome === 'dismissed'}
            onChange={() => setOutcome('dismissed')}
          />
          <span>
            Nothing wrong
            <small>The {what} stays as it is</small>
          </span>
        </label>
      </fieldset>
      {outcome === 'actioned' && holdable && (
        <label className="choice">
          <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />
          <span>Hide the {what} from buyers now</span>
        </label>
      )}
    </ConfirmAction>
  );
}
