'use client';

import { createContext, useContext } from 'react';
import { type AdminRoute, staffMay, type StaffRole } from '@xatu/shared';

export interface Me {
  userId: string;
  role: StaffRole;
  phone: string;
  name: string | null;
}

export const StaffContext = createContext<Me | null>(null);

/** Hides what this role can't use; the API still checks every request. */
export function useMay() {
  const me = useContext(StaffContext);
  return (route: AdminRoute) => !!me && staffMay(me.role, route);
}
export const useMe = () => useContext(StaffContext);
