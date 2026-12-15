import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module.js';
import { FlagsController } from './flags.controller.js';
import { FlagsService } from './flags.service.js';

/** Feature flags and kill switches (prompts 23–30). */
@Module({
  imports: [IdentityModule],
  controllers: [FlagsController],
  providers: [FlagsService],
  exports: [FlagsService],
})
export class FlagsModule {}
