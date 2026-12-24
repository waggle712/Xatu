import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  type Access,
  holds,
  mayPeople,
  type PeopleRoute,
  type Permission,
  type StaffRole,
} from '@xatu/shared';
import type { Request } from 'express';
import { AccessService } from './access.service.js';
import { AdminAuthService, type AdminPrincipal } from './admin-auth.service.js';
import { forbidden } from './staff.service.js';

const STAFF_ROLES_KEY = 'xatu:staff-roles';
const ALSO_WITH_KEY = 'xatu:also-with';
const ANYONE_KEY = 'xatu:any-signed-in';
const PEOPLE_KEY = 'xatu:people-route';
/** Which staff roles may call this route (use after AuthGuard). */
export const StaffRoles = (...roles: StaffRole[]) => SetMetadata(STAFF_ROLES_KEY, roles);
/** A permission that opens this route without the role (PERMISSION_OPENS in shared). */
export const AlsoWith = (permission: Permission) => SetMetadata(ALSO_WITH_KEY, permission);
/** Anyone with a console session, also employees without a marketplace role. */
export const AnyoneSignedIn = () => SetMetadata(ANYONE_KEY, true);
/** Names the people route, so its rule comes from PEOPLE_ROUTES. */
export const People = (route: PeopleRoute) => SetMetadata(PEOPLE_KEY, route);

export interface StaffUser {
  userId: string;
  role: StaffRole;
}
/** Someone on a people route. */
export interface Person extends Access {
  userId: string;
}
type StaffRequest = Request & {
  staff?: StaffUser;
  person?: Person;
  access?: Access;
  adminSessionId?: string;
};

/** Accepts only an admin session, never a plain app access token. */
async function signIn(
  auth: AdminAuthService,
  req: StaffRequest,
  background = req.headers['x-admin-background'] === '1',
): Promise<AdminPrincipal> {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  const principal = await auth.resolve(token, background);
  req.user = principal.user;
  req.adminSessionId = principal.sessionId;
  return principal;
}

/**
 * Staff-only routes: an admin session (phone sign-in + authenticator code, see
 * AdminAuthService) and the role, checked on every request. An employee without a marketplace
 * role is refused everywhere unless the route says otherwise, so a new route is closed to them.
 * Sets req.user as well, so other guards (rate limits per user) work the same.
 */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuth: AdminAuthService,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const targets = [context.getHandler(), context.getClass()];
    const { staff } = await signIn(this.adminAuth, req);
    if (staff.role) req.staff = { userId: staff.userId, role: staff.role };
    if (this.reflector.getAllAndOverride<boolean | undefined>(ANYONE_KEY, targets)) {
      req.access = await this.access.of(staff.userId, staff.role);
      return true;
    }
    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(
      STAFF_ROLES_KEY,
      targets,
    );
    if (staff.role && (!allowed || allowed.includes(staff.role))) return true;
    const also = this.reflector.getAllAndOverride<Permission | undefined>(ALSO_WITH_KEY, targets);
    if (also && holds(await this.access.of(staff.userId, staff.role), also)) return true;
    throw forbidden();
  }
}

/** People routes: the same session, then the rule in PEOPLE_ROUTES. No rule, no entry. */
@Injectable()
export class PeopleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuth: AdminAuthService,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const route = this.reflector.get<PeopleRoute | undefined>(PEOPLE_KEY, context.getHandler());
    // The live connection opens by itself, so it never keeps an idle session alive.
    const live = route === 'GET /admin/people/stream';
    const { staff } = await signIn(this.adminAuth, req, live || undefined);
    const access = await this.access.of(staff.userId, staff.role);
    if (!route || !mayPeople(access, route)) throw forbidden();
    req.person = { userId: staff.userId, ...access };
    return true;
  }
}

export const CurrentStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): StaffUser =>
    ctx.switchToHttp().getRequest<StaffRequest>().staff!,
);
export const CurrentPerson = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Person =>
    ctx.switchToHttp().getRequest<StaffRequest>().person!,
);
export const CurrentAccess = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Access =>
    ctx.switchToHttp().getRequest<StaffRequest>().access!,
);

/** The admin session id (for logout). */
export const CurrentAdminSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest<StaffRequest>().adminSessionId!,
);
