import { Body, Controller, Delete, HttpCode, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { pushTokenSchema, removePushTokenSchema } from '@xatu/shared';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from './auth-user.js';
import { AuthGuard, CurrentUser } from './auth.guard.js';
import { IdentityService } from './identity.service.js';

@ApiTags('devices')
@ApiBearerAuth()
@Controller('me/push-token')
@UseGuards(AuthGuard, RateLimitGuard)
export class DevicesController {
  constructor(private readonly identity: IdentityService) {}

  @Put()
  @HttpCode(204)
  @RateLimit({ name: 'push-token:write', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiOperation({ summary: "Register this device's Expo push token" })
  async register(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(pushTokenSchema)) body: z.output<typeof pushTokenSchema>,
  ): Promise<void> {
    await this.identity.registerPushToken(user.id, body.token, body.platform);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove this device token (call before signing out)' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(removePushTokenSchema))
    body: z.output<typeof removePushTokenSchema>,
  ): Promise<void> {
    await this.identity.removePushToken(user.id, body.token);
  }
}
