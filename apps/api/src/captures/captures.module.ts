import { Module } from '@nestjs/common';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { AiExtractor } from './ai-extractor.js';
import { CapturesController } from './captures.controller.js';
import { CapturesService } from './captures.service.js';
import { FreeWorkPages } from './free-work-page.js';
import { LinkedInJobPages } from './linkedin-job-page.js';
import { TransitTimes } from './transit.js';

@Module({
  imports: [OpportunitiesModule],
  controllers: [CapturesController],
  providers: [
    CapturesService,
    AiExtractor,
    FreeWorkPages,
    LinkedInJobPages,
    TransitTimes,
  ],
  exports: [CapturesService],
})
export class CapturesModule {}
