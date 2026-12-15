import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRole } from '@xatu/shared';
import type { Request } from 'express';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { forbidden, StaffService } from './staff.service.js';

const STAFF_ROLES_KEY = 'xatu:staff-roles';
/** Which staff roles may call this route (use after AuthGuard). */
export const StaffRoles = (...roles: StaffRole[]) => SetMetadata(STAFF_ROLES_KEY, roles);

export interface StaffUser {
  userId: string;
  role: StaffRole;
}
type StaffRequest = Request & { user?: { id: string }; staff?: StaffUser };

/**
 * Staff-only routes. CLAUDE.md: admin login needs TOTP, which arrives with the admin console
 * (prompt 20); until then staff routes refuse to work in production.
 */
export function staffApiAllowed(nodeEnv: string): boolean {
  return nodeEnv !== 'production';
}

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly staff: StaffService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!staffApiAllowed(env.NODE_ENV)) {
      throw new AppError(
        'staff_mfa_required',
        'Staff tools need two-step sign-in, which is not set up yet.',
        HttpStatus.FORBIDDEN,
      );
    }
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const userId = req.user?.id;
    if (!userId) throw forbidden();
    const role = await this.staff.roleOf(userId);
    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(STAFF_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!role || (allowed && !allowed.includes(role))) throw forbidden();
    req.staff = { userId, role };
    return true;
  }
}

export const CurrentStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): StaffUser =>
    ctx.switchToHttp().getRequest<StaffRequest>().staff!,
);
