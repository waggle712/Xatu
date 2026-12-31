import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { APP_ID } from '@xatu/config/brand';
import { type AppPlatform, appPlatformSchema, type FlagsView, type LatestApp } from '@xatu/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { env } from '../../config/env.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { FlagsService } from './flags.service.js';

@ApiTags('flags')
@Controller()
export class FlagsController {
  constructor(private readonly flags: FlagsService) {}

  /** Flags before sign-in: only features on for everyone. */
  @Get('flags')
  @ApiOperation({ summary: 'Feature flags for a signed-out visitor' })
  anonymous(): Promise<FlagsView> {
    return this.flags.forUser(null);
  }

  @Get('app/latest')
  @ApiOperation({ summary: 'The newest app build people can install, for "an update is there"' })
  latest(
    @Query('platform', new ZodValidationPipe(appPlatformSchema)) platform: AppPlatform,
  ): LatestApp {
    if (platform === 'ios') {
      return { build: env.IOS_LATEST_BUILD, storeUrl: env.APP_STORE_URL || null };
    }
    // The Play page opens for testers too, before PLAY_STORE_URL tells everyone about it.
    const page = `https://play.google.com/store/apps/details?id=${APP_ID}`;
    return { build: env.ANDROID_LATEST_BUILD, storeUrl: env.PLAY_STORE_URL || page };
  }

  @Get('me/flags')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Feature flags for the signed-in person (rollouts included)' })
  mine(@CurrentUser() user: AuthUser): Promise<FlagsView> {
    return this.flags.forUser(user.id);
  }
}
