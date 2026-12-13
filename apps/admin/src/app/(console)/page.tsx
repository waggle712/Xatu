'use client';

import { useMe } from '@/components/staff-context';

export default function Home() {
  const me = useMe();
  return (
    <>
      <h1>Staff console</h1>
      <div className="card stack">
        <p>
          Signed in as <strong>{me?.name ?? me?.phone}</strong> ({me?.role.replace('_', ' ')}).
        </p>
        <p className="muted">
          You are signed out after 30 minutes without activity, and after 12 hours in any case.
          Every change you make is kept in the audit log with your reason.
        </p>
      </div>
    </>
  );
}
