import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  ADMIN_ROUTE_ROLES as R,
  type AdminCollectionPhoto,
  adminCollectionPhotoSchema,
  type AdminCollectionsQuery,
  adminCollectionsQuerySchema,
  type AdminCreateCollection,
  adminCreateCollectionSchema,
  type AdminUpdateCollection,
  adminUpdateCollectionSchema,
  type CollectionModeration,
  collectionModerationSchema,
} from '@xatu/shared';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from '../admin/staff.guard.js';
import { MediaService } from '../media/media.service.js';
import { CollectionsService } from './collections.service.js';

/** Staff routes for photos with product dots (roles: ADMIN_ROUTE_ROLES). Not behind the flag. */
@ApiTags('admin: collections')
@ApiBearerAuth()
@Controller('admin/collections')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:collections', limit: 300, windowSeconds: 60, perUser: true })
export class CollectionsAdminController {
  constructor(
    private readonly collections: CollectionsService,
    private readonly media: MediaService,
  ) {}

  @Get()
  @StaffRoles(...R['GET /admin/collections'])
  list(@Query(new ZodValidationPipe(adminCollectionsQuerySchema)) q: AdminCollectionsQuery) {
    return this.collections.listForStaff(q);
  }

  /** What a collection can be filed under. */
  @Get('categories')
  @StaffRoles(...R['GET /admin/collections/categories'])
  async categories() {
    return { items: await this.collections.categories() };
  }

  /** The photo goes through the API (the console never talks to storage itself). */
  @Post('photo')
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/collections/photo'])
  @Idempotent('admin:collections:photo')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  photo(
    @CurrentStaff() staff: StaffUser,
    @Body(new ZodValidationPipe(adminCollectionPhotoSchema)) body: AdminCollectionPhoto,
  ) {
    return this.media.storeUpload(
      staff.userId,
      'collection_photo',
      body.contentType,
      Buffer.from(body.data, 'base64'),
    );
  }

  @Get('photo/:id')
  @StaffRoles(...R['GET /admin/collections/photo/:id'])
  photoStatus(@CurrentStaff() staff: StaffUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.get(staff.userId, id);
  }

  @Get(':id')
  @StaffRoles(...R['GET /admin/collections/:id'])
  one(@Param('id', ParseUUIDPipe) id: string) {
    return this.collections.oneForStaff(id);
  }

  @Post()
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/collections'])
  @Idempotent('admin:collections:create')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(
    @CurrentStaff() staff: StaffUser,
    @Body(new ZodValidationPipe(adminCreateCollectionSchema)) body: AdminCreateCollection,
  ) {
    return this.collections.staffCreate(staff, body);
  }

  @Post(':id')
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/collections/:id'])
  @Idempotent('admin:collections:update')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  update(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(adminUpdateCollectionSchema)) body: AdminUpdateCollection,
  ) {
    return this.collections.staffUpdate(staff, id, body);
  }

  @Post(':id/moderation')
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/collections/:id/moderation'])
  @Idempotent('admin:collections:moderation')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  moderate(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(collectionModerationSchema)) body: CollectionModeration,
  ) {
    return this.collections.moderate(staff, id, body.status, body.reason);
  }
}
