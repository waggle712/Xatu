import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FlagsView } from '@xatu/shared';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { FlagsService } from './flags.service.js';

@ApiTags('flags')
@Controller()
export class FlagsController {
  constructor(private readonly flags: FlagsService) {}

  /** Flags before sign-in: only features on for everyone. */
  @Get('flags')
  @ApiOperation({ summary: 'Feature flags for a signed-out visitor' })
  anonymous(): Promise<FlagsView> {
    return this.flags.forUser(null);
  }

  @Get('me/flags')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Feature flags for the signed-in person (rollouts included)' })
  mine(@CurrentUser() user: AuthUser): Promise<FlagsView> {
    return this.flags.forUser(user.id);
  }
}
