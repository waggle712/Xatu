import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { DevicesController } from './devices.controller.js';
import { env } from '../../config/env.js';
import {
  DevFirebaseVerifier,
  FirebaseAdminVerifier,
  FirebaseVerifier,
} from './firebase-verifier.js';
import { IdentityService } from './identity.service.js';
import { OtpJobs } from './otp/otp.jobs.js';
import { OtpService } from './otp/otp.service.js';
import { createWhatsAppOtpSender, WhatsAppOtpSender } from './otp/whatsapp-sender.js';
import { TokenService } from './token.service.js';

/**
 * Identity: users, sessions, devices, consent, delivery addresses, WhatsApp login codes. Other
 * modules protect routes with the exported AuthGuard; they never read the users or sessions
 * tables directly.
 */
@Module({
  controllers: [AuthController, AddressesController, DevicesController],
  providers: [
    IdentityService,
    AddressesService,
    TokenService,
    AuthGuard,
    RateLimitGuard,
    {
      provide: FirebaseVerifier,
      useFactory: (): FirebaseVerifier =>
        env.AUTH_DEV_BYPASS ? new DevFirebaseVerifier() : new FirebaseAdminVerifier(),
    },
    // WhatsApp login codes (the routes are in OtpModule, which also needs FlagsService).
    OtpService,
    OtpJobs,
    { provide: WhatsAppOtpSender, useFactory: createWhatsAppOtpSender },
  ],
  exports: [
    AuthGuard,
    TokenService,
    IdentityService,
    AddressesService,
    FirebaseVerifier,
    OtpService,
  ],
})
export class IdentityModule {}
