import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AuthMethods,
  type OtpStartRequest,
  otpStartRequestSchema,
  type OtpStartResponse,
  type OtpVerifyRequest,
  otpVerifyRequestSchema,
  type OtpVerifyResponse,
} from '@xatu/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../../common/rate-limit.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { FlagsService } from '../../flags/flags.service.js';
import { otpErrors, OtpService } from './otp.service.js';

const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;

/**
 * WhatsApp login codes, behind the whatsapp_otp flag. When WhatsApp can't be used the app falls
 * back to Firebase SMS, so every refusal here is safe for the person. Rate limits are per route
 * (and per client IP); the per-phone limits are in OtpService.
 */
@ApiTags('auth')
@Controller()
export class OtpController {
  constructor(
    private readonly otp: OtpService,
    private readonly flags: FlagsService,
  ) {}

  @Get('auth/methods')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'auth:methods', limit: 60, windowSeconds: 60 })
  @ApiOperation({ summary: 'Which ways of sending the login code are on (SMS always is)' })
  async methods(): Promise<AuthMethods> {
    return { whatsapp: await this.whatsappOn() };
  }

  @Post('auth/otp/start')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'auth:otp-start', limit: 20, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Send a login code on WhatsApp' })
  @ApiBody({ schema: jsonSchema(otpStartRequestSchema) })
  async start(
    @Body(new ZodValidationPipe(otpStartRequestSchema)) body: OtpStartRequest,
    @Req() req: Request,
  ): Promise<OtpStartResponse> {
    if (!(await this.whatsappOn())) throw otpErrors.unavailable();
    return this.otp.start(body.phone, body.language ?? 'ta', req.ip);
  }

  @Post('auth/otp/verify')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'auth:otp-verify', limit: 30, windowSeconds: 600 })
  @ApiOperation({ summary: 'Check a WhatsApp login code; returns a single-use phone proof' })
  @ApiBody({ schema: jsonSchema(otpVerifyRequestSchema) })
  verify(
    @Body(new ZodValidationPipe(otpVerifyRequestSchema)) body: OtpVerifyRequest,
  ): Promise<OtpVerifyResponse> {
    // Not behind the flag: a code already sent can still be used if staff turn WhatsApp off.
    return this.otp.verify(body.challengeId, body.code);
  }

  private async whatsappOn(): Promise<boolean> {
    return this.otp.senderUsable && (await this.flags.isOn('whatsapp_otp'));
  }
}
