'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui/primitives';

/** One page breaking must not take the menu away with it. */
export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="card">
      <ErrorState message="This page stopped working. Nothing was changed." retry={reset} />
    </div>
  );
}
