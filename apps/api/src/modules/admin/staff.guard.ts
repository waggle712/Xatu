import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRole } from '@xatu/shared';
import type { Request } from 'express';
import { AdminAuthService } from './admin-auth.service.js';
import { forbidden } from './staff.service.js';

const STAFF_ROLES_KEY = 'xatu:staff-roles';
/** Which staff roles may call this route (use after AuthGuard). */
export const StaffRoles = (...roles: StaffRole[]) => SetMetadata(STAFF_ROLES_KEY, roles);

export interface StaffUser {
  userId: string;
  role: StaffRole;
}
type StaffRequest = Request & { staff?: StaffUser; adminSessionId?: string };

/**
 * Staff-only routes. Accepts only an admin session (phone sign-in + authenticator code, see
 * AdminAuthService), never a plain app access token, and checks the role on every request.
 * Sets req.user as well, so other guards (rate limits per user) work the same.
 */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuth: AdminAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
    const principal = await this.adminAuth.resolve(
      token,
      req.headers['x-admin-background'] === '1',
    );
    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(STAFF_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed && !allowed.includes(principal.staff.role)) throw forbidden();
    req.user = principal.user;
    req.staff = { userId: principal.staff.userId, role: principal.staff.role };
    req.adminSessionId = principal.sessionId;
    return true;
  }
}

export const CurrentStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): StaffUser =>
    ctx.switchToHttp().getRequest<StaffRequest>().staff!,
);

/** The admin session id (for logout). */
export const CurrentAdminSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest<StaffRequest>().adminSessionId!,
);
