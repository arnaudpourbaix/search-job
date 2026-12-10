/**
 * Lecture des pages d'offres LinkedIn depuis ce poste : LinkedIn refuse par intermittence
 * les adresses des serveurs (Vercel, Google Apps Script), pas une connexion personnelle.
 *
 * Démarre l'API sans serveur web et n'y garde que le cron de lecture (une page toutes les 2 à 6 min, de 8 h à 23 h,
 * voir CapturesService.readPagesOnSchedule) ; les autres tâches programmées restent à l'API.
 *
 * Usage : npm run pages (base dev) ou npm run pages:prod (base de production).
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SchedulerRegistry } from '@nestjs/schedule';
import { AppModule } from './app.module.js';
import { PAGES_CRON } from './captures/captures.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['log', 'warn', 'error'],
});
const registry = app.get(SchedulerRegistry);
for (const [name, job] of registry.getCronJobs()) {
  if (name !== PAGES_CRON) void job.stop();
}
new Logger('Pages').log(
  'Lecture des pages LinkedIn en attente, une toutes les 2 à 6 min, de 8 h à 23 h (Ctrl+C pour arrêter).',
);
