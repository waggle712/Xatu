import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../../common/rate-limit.js';
import { FlagsModule } from '../../flags/flags.module.js';
import { IdentityModule } from '../identity.module.js';
import { OtpController } from './otp.controller.js';

/**
 * The WhatsApp login-code routes. They live in their own module because they need FlagsService,
 * and FlagsModule already imports IdentityModule. OtpService itself (with the sender and the
 * prune job) belongs to IdentityModule, so sign-in can consume phone proofs.
 */
@Module({
  imports: [IdentityModule, FlagsModule],
  controllers: [OtpController],
  providers: [RateLimitGuard],
})
export class OtpModule {}
