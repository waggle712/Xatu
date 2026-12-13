import { Body, Controller, Get, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ConsentDecisions,
  type ConsentState,
  consentDecisionsSchema,
  type DeletionRequest,
  deletionRequestSchema,
  type DeletionScheduled,
  type DeletionStatus,
} from '@xatu/shared';
import type { Response } from 'express';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { PrivacyService } from './privacy.service.js';

// AuthGuard runs before the rate limiter so limits count per person (prompt 20 lesson).
@ApiTags('privacy')
@ApiBearerAuth()
@Controller('me')
@UseGuards(AuthGuard, RateLimitGuard)
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('consents')
  @ApiOperation({ summary: 'My consent choices, one per purpose' })
  consents(@CurrentUser() user: AuthUser): Promise<ConsentState[]> {
    return this.privacy.consents(user.id);
  }

  @Post('consents')
  @HttpCode(200)
  @RateLimit({ name: 'consents', limit: 30, windowSeconds: 60, perUser: true })
  @ApiOperation({ summary: 'Give or withdraw consent (the version shown on screen)' })
  decide(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(consentDecisionsSchema)) body: ConsentDecisions,
  ): Promise<ConsentState[]> {
    return this.privacy.decide(user.id, body.decisions);
  }

  @Get('export')
  @RateLimit({ name: 'export', limit: 3, windowSeconds: 86_400, perUser: true })
  @ApiOperation({ summary: 'Download my data (JSON); 3 a day' })
  async export(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Record<string, unknown>> {
    const data = await this.privacy.export(user.id);
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="my-data-${day}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    return data;
  }

  @Get('deletion')
  @ApiOperation({ summary: 'What must finish before my account can be deleted' })
  status(@CurrentUser() user: AuthUser): Promise<DeletionStatus> {
    return this.privacy.status(user.id);
  }

  @Post('deletion')
  @RateLimit({ name: 'deletion', limit: 5, windowSeconds: 3600, perUser: true })
  @ApiOperation({
    summary: 'Delete my account: signed out at once, wiped after the cooling-off period',
  })
  request(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(deletionRequestSchema)) body: DeletionRequest,
  ): Promise<DeletionScheduled> {
    return this.privacy.request(user.id, body.firebaseIdToken);
  }
}
