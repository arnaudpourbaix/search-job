import { Module } from '@nestjs/common';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { AiExtractor } from './ai-extractor.js';
import { CapturesController } from './captures.controller.js';
import { CapturesService } from './captures.service.js';
import { FreeWorkPages } from './free-work-page.js';

@Module({
  imports: [OpportunitiesModule],
  controllers: [CapturesController],
  providers: [CapturesService, AiExtractor, FreeWorkPages],
})
export class CapturesModule {}
