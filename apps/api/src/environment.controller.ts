import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/auth.decorators.js';

/** Branche Neon de production. */
const PROD_BRANCH = 'main';

export type Environment =
  | { production: true }
  | { production: false; database: string; prodDatabase: boolean };

/**
 * Indique au front s'il tourne hors production et sur quelle base, pour qu'il
 * l'affiche en permanence. Publique (la page de connexion l'affiche aussi) ;
 * en production elle ne révèle rien de plus.
 */
@Controller('environment')
export class EnvironmentController {
  @Public()
  @Get()
  get(): Environment {
    if (process.env.VERCEL_ENV === 'production') return { production: true };
    const database = process.env.NEON_BRANCH ?? 'inconnue';
    return {
      production: false,
      database,
      prodDatabase: database === PROD_BRANCH,
    };
  }
}
