import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { Access } from '@xatu/shared';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AnyoneSignedIn, CurrentAccess, CurrentAdminSession, StaffGuard } from './staff.guard.js';

const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') });

/** Console sign-in: phone sign-in first (app access token), then the authenticator code. */
// Guards per method, user first: the rate limiter counts per staff member only once AuthGuard
// has set req.user (otherwise it falls back to the IP, and behind the console every sign-in
// shares one IP).
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('mfa/enroll')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'admin:mfa-enroll', limit: 10, windowSeconds: 3600, perUser: true })
  enroll(@CurrentUser() user: AuthUser) {
    return this.adminAuth.enroll(user.id);
  }

  @Post('session')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'admin:session', limit: 20, windowSeconds: 300, perUser: true })
  session(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(codeSchema)) body: z.infer<typeof codeSchema>,
  ) {
    return this.adminAuth.createSession(user.id, body.code);
  }

  @Post('logout')
  @HttpCode(204)
  @AnyoneSignedIn()
  @UseGuards(StaffGuard)
  async logout(@CurrentAdminSession() sessionId: string): Promise<void> {
    await this.adminAuth.logout(sessionId);
  }
}

@Controller('admin')
@UseGuards(StaffGuard)
export class AdminMeController {
  @Get('me')
  @AnyoneSignedIn()
  me(@CurrentAccess() access: Access, @CurrentUser() user: AuthUser) {
    return { userId: user.id, phone: user.phone, name: user.name, ...access };
  }
}
