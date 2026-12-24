import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { PeopleRoute } from '@xatu/shared';
import type { ZodType } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { People, PeopleGuard } from '../admin/staff.guard.js';

type PathOf<M extends string> = PeopleRoute extends infer R
  ? R extends `${M} /admin/people/${infer P}`
    ? P
    : never
  : never;

/** A controller under /admin/people, with the guard that reads PEOPLE_ROUTES. */
export const PeopleRoutes = (tag: string) =>
  applyDecorators(
    ApiTags(`admin: ${tag}`),
    ApiBearerAuth(),
    Controller('admin/people'),
    UseGuards(PeopleGuard, RateLimitGuard),
    UseInterceptors(IdempotencyInterceptor),
    RateLimit({ name: 'admin:people', limit: 300, windowSeconds: 60, perUser: true }),
  );
export const Read = (path: PathOf<'GET'>) =>
  applyDecorators(Get(path), People(`GET /admin/people/${path}` as PeopleRoute));
/** A change; the console sends an Idempotency-Key, so a repeated press changes nothing twice. */
export const Write = (path: PathOf<'POST'>) =>
  applyDecorators(
    WriteOnce(path),
    Idempotent(`admin:people:${path}`),
    ApiHeader({ name: 'Idempotency-Key', required: true }),
  );
/** A change whose key is not stored, because the stored key would name the sender. */
export const WriteOnce = (path: PathOf<'POST'>) =>
  applyDecorators(Post(path), People(`POST /admin/people/${path}` as PeopleRoute));

export const Input = (schema: ZodType) => Body(new ZodValidationPipe(schema));
export const Search = (schema: ZodType) => Query(new ZodValidationPipe(schema));
