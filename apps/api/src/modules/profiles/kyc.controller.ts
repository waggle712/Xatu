import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type KycView, submitKycSchema } from '@xatu/shared';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { KycService } from './kyc.service.js';

@ApiTags('seller kyc')
@ApiBearerAuth()
@Controller('seller/kyc')
@UseGuards(AuthGuard, RateLimitGuard)
export class KycController {
  constructor(private readonly kyc: KycService) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<KycView> {
    return this.kyc.get(user.id);
  }

  @Put()
  // Few tries: it must not become a way to test whether a PAN matches a name.
  @RateLimit({ name: 'kyc:submit', limit: 5, windowSeconds: 3600, perUser: true })
  @ApiOperation({ summary: 'Submit PAN, bank and FSSAI details (only the last 4 digits are kept)' })
  submit(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(submitKycSchema)) body: z.output<typeof submitKycSchema>,
  ): Promise<KycView> {
    return this.kyc.submit(user.id, body);
  }
}
