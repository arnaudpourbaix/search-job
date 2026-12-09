import { Module } from '@nestjs/common';
import { TransitTimes } from './transit.js';

/** Temps de trajet en transports en commun, pour les repérages et les pistes. */
@Module({
  providers: [TransitTimes],
  exports: [TransitTimes],
})
export class TransitModule {}
