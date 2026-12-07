import { Module } from '@nestjs/common';
import { CapturesModule } from '../captures/captures.module.js';
import { ListsController } from './lists.controller.js';
import { ListsService } from './lists.service.js';
import { PreferencesController } from './preferences.controller.js';
import { StagesController } from './stages.controller.js';
import { StagesService } from './stages.service.js';

@Module({
  imports: [CapturesModule],
  controllers: [ListsController, PreferencesController, StagesController],
  providers: [ListsService, StagesService],
})
export class SettingsModule {}
