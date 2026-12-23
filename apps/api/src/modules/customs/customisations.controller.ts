import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AcceptCustomisationResult,
  type CreateCustomisation,
  createCustomisationSchema,
  type CustomisationAccept,
  customisationAcceptSchema,
  customisationDeclineSchema,
  customisationMessageSchema,
  type CustomisationOffer,
  customisationOfferSchema,
  type CustomisationView,
} from '@xatu/shared';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { CustomisationsService } from './customisations.service.js';

const WRITES = { limit: 60, windowSeconds: 3600, perUser: true } as const;

/** "Customise this product", the buyer's side. */
@ApiTags('customisations')
@ApiBearerAuth()
@Controller('customisations')
@UseGuards(AuthGuard, RateLimitGuard)
export class CustomisationsController {
  constructor(private readonly service: CustomisationsService) {}

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('customise:create')
  @RateLimit({ name: 'customise:create', limit: 20, windowSeconds: 86_400, perUser: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Ask a maker to customise one of their products (nothing is paid yet)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createCustomisationSchema)) body: CreateCustomisation,
  ): Promise<CustomisationView> {
    return this.service.create(user.id, body);
  }

  @Get()
  mine(@CurrentUser() user: AuthUser): Promise<CustomisationView[]> {
    return this.service.mine(user.id);
  }

  @Get(':id')
  one(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomisationView> {
    return this.service.one(user.id, id);
  }

  @Post(':id/reply')
  @HttpCode(200)
  @RateLimit({ name: 'customise:write', ...WRITES })
  @ApiOperation({ summary: "Answer the maker's question, or ask to change the offer" })
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customisationMessageSchema)) body: { body: string },
  ): Promise<CustomisationView> {
    return this.service.reply(user.id, id, body.body);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomisationView> {
    return this.service.cancel(user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(200)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('customise:accept')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Yes to the offer: the item goes in the bag, then normal checkout' })
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customisationAcceptSchema)) body: CustomisationAccept,
  ): Promise<AcceptCustomisationResult> {
    return this.service.accept(user.id, id, body);
  }
}

/** The maker's side: approve, change, ask or say no. Every step checks the shop owns it. */
@ApiTags('customisations')
@ApiBearerAuth()
@Controller('seller/customisations')
@UseGuards(AuthGuard, RateLimitGuard)
export class SellerCustomisationsController {
  constructor(private readonly service: CustomisationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<CustomisationView[]> {
    return this.service.forShop(user.id);
  }

  @Get(':id')
  one(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomisationView> {
    return this.service.shopOne(user.id, id);
  }

  @Post(':id/offer')
  @HttpCode(200)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('customise:offer')
  @RateLimit({ name: 'customise:write', ...WRITES })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Approve with a price and days (the same as asked, or different)' })
  offer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customisationOfferSchema)) body: CustomisationOffer,
  ): Promise<CustomisationView> {
    return this.service.offer(user.id, id, body);
  }

  @Post(':id/question')
  @HttpCode(200)
  @RateLimit({ name: 'customise:write', ...WRITES })
  ask(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customisationMessageSchema)) body: { body: string },
  ): Promise<CustomisationView> {
    return this.service.ask(user.id, id, body.body);
  }

  @Post(':id/decline')
  @HttpCode(200)
  @RateLimit({ name: 'customise:write', ...WRITES })
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(customisationDeclineSchema)) body: { reason: string },
  ): Promise<CustomisationView> {
    return this.service.decline(user.id, id, body.reason);
  }
}
