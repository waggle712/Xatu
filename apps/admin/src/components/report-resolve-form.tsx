'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { StatusFilter } from '@/components/status-filter';

/** Resolve a report (action or dismiss). Shared by the reports list and the conversation view. */
export function ReportResolveForm({
  reportId,
  targetType,
  onDone,
}: {
  reportId: string;
  targetType: string;
  onDone: () => void;
}) {
  const [outcome, setOutcome] = useState<'actioned' | 'dismissed'>('actioned');
  const [hold, setHold] = useState(true);
  const holdable = ['product', 'review'].includes(targetType);
  return (
    <ActionForm
      label="Resolve report"
      path={`reports/${reportId}/resolve`}
      body={(reason) => ({
        status: outcome,
        resolution: reason,
        holdContent: outcome === 'actioned' && holdable && hold,
      })}
      onDone={onDone}
    >
      <StatusFilter
        label="Outcome"
        value={outcome}
        options={['actioned', 'dismissed']}
        all={false}
        onChange={(v) => setOutcome(v as 'actioned' | 'dismissed')}
      />
      {outcome === 'actioned' && holdable && (
        <label style={{ flexDirection: 'row', alignItems: 'center', minHeight: '3rem' }}>
          <input
            type="checkbox"
            checked={hold}
            onChange={(e) => setHold(e.target.checked)}
            style={{ minHeight: 'auto', width: '1.5rem', height: '1.5rem' }}
          />
          Hide the {targetType} from buyers
        </label>
      )}
    </ActionForm>
  );
}
