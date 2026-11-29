import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type ChatMessage, sendMessageSchema } from '@xatu/shared';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { MessagingService } from './messaging.service.js';

@ApiTags('chat')
@ApiBearerAuth()
@Controller('orders/:id/messages')
@UseGuards(AuthGuard, RateLimitGuard)
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  @ApiOperation({ summary: 'Chat on a paid order (buyer or maker), oldest first' })
  list(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ items: ChatMessage[]; open: boolean; me: 'buyer' | 'seller'; code: string }> {
    return this.messaging.list(user.id, id);
  }

  @Post()
  @RateLimit({ name: 'chat:send', limit: 30, windowSeconds: 60, perUser: true })
  @ApiOperation({ summary: 'Send a message; phone numbers, UPI ids and links are masked' })
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: z.output<typeof sendMessageSchema>,
  ): Promise<ChatMessage> {
    return this.messaging.send(user.id, id, body.body);
  }
}
