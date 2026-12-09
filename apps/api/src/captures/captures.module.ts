import { Module } from '@nestjs/common';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { AiExtractor } from './ai-extractor.js';
import { CapturesController } from './captures.controller.js';
import { CapturesService } from './captures.service.js';
import { FreeWorkPages } from './free-work-page.js';
import { LinkedInJobPages } from './linkedin-job-page.js';
import { TransitModule } from '../transit/transit.module.js';

@Module({
  imports: [OpportunitiesModule, TransitModule],
  controllers: [CapturesController],
  providers: [CapturesService, AiExtractor, FreeWorkPages, LinkedInJobPages],
  exports: [CapturesService],
})
export class CapturesModule {}
