import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { autoFollowSchema, type BuyerPreferences } from '@xatu/shared';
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
}
