import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ConversationView,
  openConversationSchema,
  SHOP_CHAT_LIMITS,
  type ShopMessageView,
  shopMessageSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { FlagsService } from '../flags/flags.service.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { ShopChatService } from './shopchat.service.js';

const listQuery = z.object({
  role: z.enum(['buyer', 'seller']).default('buyer'),
  cursor: z.string().max(200).optional(),
});
const messagesQuery = z.object({ before: z.string().uuid().optional() });

@ApiTags('shop-chat')
@ApiBearerAuth()
@Controller('conversations')
@UseGuards(AuthGuard, RateLimitGuard)
export class ShopChatController {
  constructor(
    private readonly chat: ShopChatService,
    private readonly flags: FlagsService,
  ) {}

  @Post()
  @HttpCode(200)
  @RateLimit({ name: 'shopchat:open', limit: 60, windowSeconds: 60, perUser: true })
  @ApiOperation({ summary: 'Open (or get) the conversation with a shop; only buyers start one' })
  async open(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(openConversationSchema))
    body: z.output<typeof openConversationSchema>,
  ): Promise<ConversationView> {
    await this.flags.require('shop_chat', user.id);
    return this.chat.open(user.id, body);
  }

  @Get()
  @ApiOperation({ summary: 'My conversations as a buyer, or my shop inbox, newest first' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(listQuery)) q: z.output<typeof listQuery>,
  ): Promise<{ items: ConversationView[]; next: string | null }> {
    await this.flags.require('shop_chat', user.id);
    return this.chat.list(user.id, q.role, q.cursor);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Messages of a conversation, oldest first; marks it read' })
  async messages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(messagesQuery)) q: z.output<typeof messagesQuery>,
  ): Promise<{ items: ShopMessageView[]; conversation: ConversationView }> {
    await this.flags.require('shop_chat', user.id);
    return this.chat.messages(user.id, id, q.before);
  }

  @Post(':id/messages')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('shopchat:send', { optional: true })
  @RateLimit({
    name: 'shopchat:send',
    limit: SHOP_CHAT_LIMITS.messagesPerMinute,
    windowSeconds: 60,
    perUser: true,
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Send a message; phone numbers, UPI ids and links are masked' })
  async send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(shopMessageSchema)) body: z.output<typeof shopMessageSchema>,
  ): Promise<ShopMessageView> {
    await this.flags.require('shop_chat', user.id);
    return this.chat.send(user.id, id, body);
  }

  @Post(':id/block')
  @HttpCode(204)
  @ApiOperation({ summary: 'The shop blocks the buyer, or the buyer mutes the shop' })
  async block(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.flags.require('shop_chat', user.id);
    await this.chat.block(user.id, id);
  }

  @Delete(':id/block')
  @HttpCode(204)
  @ApiOperation({ summary: 'Lift the block you set' })
  async unblock(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.flags.require('shop_chat', user.id);
    await this.chat.unblock(user.id, id);
  }
}
