import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { autoFollowSchema, type BuyerPreferences, weeklyDigestSchema } from '@xatu/shared';
import type { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { EngagementService } from './engagement.service.js';

@ApiTags('engagement')
@ApiBearerAuth()
@Controller('me/preferences')
@UseGuards(AuthGuard, RateLimitGuard)
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Get()
  @ApiOperation({ summary: "The buyer's preferences (auto-follow after a first order)" })
  get(@CurrentUser() user: AuthUser): Promise<BuyerPreferences> {
    return this.engagement.preferences(user.id);
  }

  @Put('auto-follow')
  @RateLimit({ name: 'prefs:write', limit: 30, windowSeconds: 60, perUser: true })
  @ApiOperation({ summary: 'Turn auto-follow on or off' })
  setAutoFollow(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(autoFollowSchema)) body: z.output<typeof autoFollowSchema>,
  ): Promise<BuyerPreferences> {
    return this.engagement.setAutoFollow(user.id, body.enabled);
  }

  @Put('weekly-digest')
  @RateLimit({ name: 'prefs:write', limit: 30, windowSeconds: 60, perUser: true })
  @ApiOperation({ summary: 'Opt in or out of the Friday "New near you" digest' })
  setWeeklyDigest(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(weeklyDigestSchema)) body: z.output<typeof weeklyDigestSchema>,
  ): Promise<BuyerPreferences> {
    return this.engagement.setWeeklyDigest(user.id, body);
  }
}
