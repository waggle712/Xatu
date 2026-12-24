import {
  type Access,
  type AdminRoute,
  mayAdmin,
  mayPeople,
  PEOPLE_ROUTES,
  type PeopleRoute,
} from '@xatu/shared';
import { ROLE_NAMES } from './labels';

/** A staff route of the marketplace, or one of the team's own pages. */
export type AnyRoute = AdminRoute | PeopleRoute;

/** The same rules the API checks on every request; here they only hide what would be refused. */
export function mayOpen(me: Access, route: AnyRoute): boolean {
  if (route === 'GET /admin/me') return true;
  return route in PEOPLE_ROUTES
    ? mayPeople(me, route as PeopleRoute)
    : mayAdmin(me, route as AdminRoute);
}

/** Where the console starts for this person: the marketplace, or their own day. */
export const homeOf = (me: Access) => (mayOpen(me, 'GET /admin/overview') ? '/' : '/people');
export const roleName = (me: Access) => (me.role ? ROLE_NAMES[me.role] : 'Team member');
