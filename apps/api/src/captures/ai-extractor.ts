import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Extraction, PostForExtraction } from './extraction.js';

/** Modèle rapide et peu coûteux : l'extraction est une tâche simple. */
const DEFAULT_MODEL = 'claude-haiku-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';
const TIMEOUT = 20_000;

const text = (description: string) => ({
  type: ['string', 'null'],
  description,
});
const integer = (description: string) => ({
  type: ['integer', 'null'],
  description,
});

/** Schéma imposé à Claude (outil forcé) : la réponse est toujours un JSON valide. */
const TOOL = {
  name: 'enregistrer_mission',
  description:
    "Enregistre les informations d'une offre de mission extraites d'un post LinkedIn.",
  input_schema: {
    type: 'object',
    properties: {
      title: text(
        'Intitulé du poste, court (ex. « Tech Lead Angular »), sans H/F.',
      ),
      contractType: {
        type: ['string', 'null'],
        enum: ['Freelance', 'Portage salarial', 'CDI', 'CDD', null],
      },
      location: text(
        'Ville ou lieu de la mission (ex. « Paris », « La Défense »).',
      ),
      tjmMin: integer('TJM minimum en euros par jour.'),
      tjmMax: integer(
        'TJM maximum en euros par jour (égal au minimum si un seul montant).',
      ),
      salaryMin: integer('Salaire annuel brut minimum en euros (CDI, CDD).'),
      salaryMax: integer('Salaire annuel brut maximum en euros (CDI, CDD).'),
      remoteDays: integer(
        'Jours de télétravail par semaine (0 à 5), seulement si chiffré.',
      ),
      remote: text(
        'Télétravail tel que décrit (ex. « 2 j/semaine », « partiel »).',
      ),
      duration: text('Durée de la mission (ex. « 12 mois renouvelables »).'),
      start: text('Date de démarrage (ex. « ASAP », « janvier 2027 »).'),
      techs: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Technologies et compétences demandées, noms usuels (« Angular », « Java »).',
      },
      intermediary: text(
        "Société qui publie l'offre (ESN, cabinet, plateforme), souvent celle de l'auteur.",
      ),
      client: text('Client final, seulement s’il est nommé explicitement.'),
      contactEmail: text('Email de contact cité dans le post.'),
      contactPhone: text('Téléphone de contact cité dans le post.'),
    },
    required: [
      'title',
      'contractType',
      'location',
      'tjmMin',
      'tjmMax',
      'remoteDays',
      'remote',
      'duration',
      'start',
      'techs',
      'intermediary',
      'client',
      'contactEmail',
      'contactPhone',
    ],
  },
};

type AiFields = Omit<
  Extraction,
  'contactName' | 'contactTitle' | 'contactLinkedin'
>;

/**
 * Complète l'extraction par règles avec Claude (API Anthropic), pour les posts en
 * prose libre. Désactivé sans ANTHROPIC_API_KEY.
 */
@Injectable()
export class AiExtractor {
  private readonly logger = new Logger(AiExtractor.name);
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('ANTHROPIC_API_KEY') || undefined;
    this.model = config.get<string>('ANTHROPIC_MODEL') || DEFAULT_MODEL;
  }

  get enabled() {
    return !!this.apiKey;
  }

  /** Champs extraits par Claude, ou null (désactivé, erreur, délai dépassé). */
  async extract(post: PostForExtraction): Promise<Partial<AiFields> | null> {
    if (!this.apiKey) return null;
    const author = [post.author, post.authorTitle].filter(Boolean).join(' — ');
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1024,
          tools: [TOOL],
          tool_choice: { type: 'tool', name: TOOL.name },
          messages: [
            {
              role: 'user',
              content:
                'Extrais les informations de cette offre de mission publiée sur LinkedIn. ' +
                "N'invente rien : null pour ce qui n'est pas dans le texte.\n\n" +
                `Auteur : ${author || 'inconnu'}\n\nPost :\n${post.text}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) {
        this.logger.warn(
          `Extraction Claude refusée : ${res.status} ${await res.text()}`,
        );
        return null;
      }
      const body = (await res.json()) as {
        content: { type: string; input?: Partial<AiFields> }[];
      };
      return body.content.find((c) => c.type === 'tool_use')?.input ?? null;
    } catch (e) {
      this.logger.warn(
        `Extraction Claude impossible : ${(e as Error).message}`,
      );
      return null;
    }
  }
}
