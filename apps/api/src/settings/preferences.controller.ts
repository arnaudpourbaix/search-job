import { Body, Controller, HttpCode, Patch } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { UserId } from '../auth/auth.decorators.js';
import { CapturesService } from '../captures/captures.service.js';
import {
  MAX_SILENCE_DAYS,
  MAX_STALE_DAYS,
  MIN_SILENCE_DAYS,
  MIN_STALE_DAYS,
} from '../common/follow-up.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MIN_TRANSIT_MINUTES = 10;
const MAX_TRANSIT_MINUTES = 600;

/** Réglages modifiés ; un champ absent reste inchangé. */
class UpdatePreferencesBody {
  @IsOptional()
  @IsInt({ message: 'Le délai de relance doit être un nombre entier de jours' })
  @Min(MIN_STALE_DAYS, {
    message: `Le délai de relance est d'au moins ${MIN_STALE_DAYS} jour`,
  })
  @Max(MAX_STALE_DAYS, {
    message: `Le délai de relance est d'au plus ${MAX_STALE_DAYS} jours`,
  })
  staleDays?: number;

  @IsOptional()
  @IsInt({ message: 'Le délai de silence doit être un nombre entier de jours' })
  @Min(MIN_SILENCE_DAYS, {
    message: `Le délai de silence est d'au moins ${MIN_SILENCE_DAYS} jours`,
  })
  @Max(MAX_SILENCE_DAYS, {
    message: `Le délai de silence est d'au plus ${MAX_SILENCE_DAYS} jours`,
  })
  silenceDays?: number;

  /** Chaîne vide ou null : adresse effacée. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().replace(/\s+/g, ' ') || null
      : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(300)
  homeAddress?: string | null;

  /** Temps de trajet maximum des repérages, en minutes ; null : aucun tri. */
  @IsOptional()
  @IsInt({
    message: 'Le temps de trajet doit être un nombre entier de minutes',
  })
  @Min(MIN_TRANSIT_MINUTES, {
    message: `Le temps de trajet est d'au moins ${MIN_TRANSIT_MINUTES} minutes`,
  })
  @Max(MAX_TRANSIT_MINUTES, {
    message: `Le temps de trajet est d'au plus ${MAX_TRANSIT_MINUTES} minutes`,
  })
  maxTransitMinutes?: number | null;

  /** Écarte d'office les repérages dont l'offre exclut le télétravail. */
  @IsOptional()
  @IsBoolean({ message: 'requireRemote doit être vrai ou faux' })
  requireRemote?: boolean;
}

/** Réglages du compte ; ils sont lus avec l'utilisateur connecté (/auth/me). */
@Controller('settings/preferences')
export class PreferencesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly captures: CapturesService,
  ) {}

  @Patch()
  @HttpCode(204)
  async update(@UserId() userId: number, @Body() body: UpdatePreferencesBody) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        staleDays: body.staleDays,
        silenceDays: body.silenceDays,
        homeAddress: body.homeAddress,
        maxTransitMinutes: body.maxTransitMinutes,
        // null n'est pas un booléen accepté : ignoré.
        requireRemote: body.requireRemote ?? undefined,
      },
    });
    // Départ, maximum ou exigence de télétravail changés : les repérages sont triés de nouveau.
    if (
      body.homeAddress !== undefined ||
      body.maxTransitMinutes !== undefined ||
      body.requireRemote !== undefined
    ) {
      await this.captures.screen(userId);
    }
  }
}
