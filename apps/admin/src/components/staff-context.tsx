'use client';

import { createContext, useContext } from 'react';
import type { Access } from '@xatu/shared';
import { type AnyRoute, mayOpen } from '@/lib/client/access';

export interface Me extends Access {
  userId: string;
  phone: string;
  name: string | null;
}

export const StaffContext = createContext<Me | null>(null);

/** Hides what this person can't use; the API still checks every request. */
export function useMay() {
  const me = useContext(StaffContext);
  return (route: AnyRoute) => !!me && mayOpen(me, route);
}
export const useMe = () => useContext(StaffContext);
