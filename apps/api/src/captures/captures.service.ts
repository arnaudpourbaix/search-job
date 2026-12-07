import {
  BadRequestException,
  HttpException,
  UnprocessableEntityException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { assertOpportunity } from '../common/ownership.js';
import { OpportunitiesService } from '../opportunities/opportunities.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiExtractor } from './ai-extractor.js';
import type {
  CaptureEmailDto,
  CapturedPostDto,
  CaptureStatus,
  UpdateCaptureDto,
} from './captures.dto.js';
import { parseAlertEmail } from './email-alerts.js';
import { FreeWorkPages } from './free-work-page.js';
import {
  type Extraction,
  extractRules,
  isIncomplete,
  mergeExtraction,
} from './extraction.js';

/** Repérages affichés au plus (les plus récents). */
const LIST_LIMIT = 200;

const statusFilter: Record<CaptureStatus, Prisma.CapturedPostWhereInput> = {
  inbox: { dismissedAt: null, opportunityId: null },
  starred: { dismissedAt: null, opportunityId: null, starred: true },
  dismissed: { dismissedAt: { not: null } },
  linked: { opportunityId: { not: null } },
};

const uniqueKeywords = (keywords: string[] = []) => [
  ...new Set(keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)),
];

const MISSING_COMPANY =
  "Société de l'offre introuvable : créer la piste à la main.";

type CaptureRow = {
  id: number;
  source: string;
  url: string;
  author: string | null;
  authorTitle: string | null;
  authorUrl: string | null;
  text: string;
  extraction: Prisma.JsonValue;
  extractedBy: string | null;
  opportunityId: number | null;
};

/** Résultat de la création automatique, renvoyé à l'extension. */
export type PromoteResult = {
  externalId: string;
  opportunityId: number | null;
  error: string | null;
};

const linkedinKey = (url: string) => url.replace(/\/+$/, '').toLowerCase();

/** Valeurs de `extra` là où `base` n'a rien ; technos réunies. */
function completeWith<T extends Partial<Extraction>>(
  base: T,
  extra: Partial<Extraction>,
): T {
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    if (value === null || value === undefined) continue;
    if (key === 'techs') {
      const techs = [
        ...((base.techs as string[] | undefined) ?? []),
        ...(value as string[]),
      ];
      merged.techs = [
        ...new Map(techs.map((t) => [t.toLowerCase(), t])).values(),
      ];
    } else if (merged[key] === null || merged[key] === undefined) {
      merged[key] = value;
    }
  }
  return merged as T;
}

/** `fn` sur chaque élément, `limit` à la fois au plus (pages lues en parallèle). */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
) {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    results.push(...(await Promise.all(items.slice(i, i + limit).map(fn))));
  }
  return results;
}

@Injectable()
export class CapturesService {
  private readonly logger = new Logger(CapturesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly opportunities: OpportunitiesService,
    private readonly ai: AiExtractor,
    private readonly pages: FreeWorkPages,
  ) {}

  /**
   * Enregistre les posts reçus de l'extension et en extrait les infos (règles). Un post
   * déjà connu (même plateforme, même identifiant) est mis à jour. Un post ajouté avec
   * le bouton (starred) devient aussitôt une piste, complétée par Claude au besoin.
   */
  async capture(
    userId: number,
    posts: (CapturedPostDto & { extraction?: Partial<Extraction> })[],
  ) {
    const now = new Date();
    const knownTags = await this.tagNames(userId);
    let created = 0;
    const toPromote: { id: number; externalId: string }[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const post of posts) {
        const key = {
          userId,
          source: post.source,
          externalId: post.externalId,
        };
        const existing = await tx.capturedPost.findUnique({
          where: { userId_source_externalId: key },
          select: {
            id: true,
            text: true,
            extractedBy: true,
            opportunityId: true,
          },
        });
        const fields = {
          url: post.url,
          author: post.author ?? null,
          authorTitle: post.authorTitle ?? null,
          authorUrl: post.authorUrl ?? null,
          text: post.text,
          keywords: uniqueKeywords(post.keywords),
        };
        // Extraction refaite si le texte a changé (une extraction par Claude est gardée).
        const extract =
          !existing ||
          (existing.text !== post.text && existing.extractedBy !== 'ai')
            ? {
                extraction: this.toJson(
                  // Infos déjà structurées (mail d'alerte) : prioritaires sur les règles.
                  mergeExtraction(
                    extractRules(fields, knownTags),
                    post.extraction ?? {},
                  ),
                ),
                extractedBy: 'rules',
              }
            : {};
        let id: number;
        if (existing) {
          id = existing.id;
          await tx.capturedPost.update({
            where: { id },
            data: {
              ...fields,
              ...extract,
              lastSeenAt: now,
              // Jamais « dé-marqué » par un simple passage au défilement.
              ...(post.starred ? { starred: true, dismissedAt: null } : {}),
            },
          });
        } else {
          ({ id } = await tx.capturedPost.create({
            data: {
              ...key,
              ...fields,
              ...extract,
              starred: post.starred ?? false,
              firstSeenAt: now,
              lastSeenAt: now,
            },
            select: { id: true },
          }));
          created++;
        }
        if (post.starred && !existing?.opportunityId) {
          toPromote.push({ id, externalId: post.externalId });
        }
      }
    });

    const promoted: PromoteResult[] = [];
    for (const { id, externalId } of toPromote) {
      try {
        const { opportunityId } = await this.promote(userId, id);
        promoted.push({ externalId, opportunityId, error: null });
      } catch (e) {
        promoted.push({
          externalId,
          opportunityId: null,
          error: this.messageOf(e),
        });
      }
    }
    return { created, updated: posts.length - created, promoted };
  }

  /**
   * Mail d'alerte (Free-Work…) transmis par le script Gmail : chaque offre devient un
   * repérage. Une offre déjà reçue (autre alerte, autre mail) n'est pas dupliquée.
   */
  async captureEmail(userId: number, mail: CaptureEmailDto) {
    const offers = parseAlertEmail({
      from: mail.from,
      subject: mail.subject ?? '',
      body: mail.body,
      html: mail.html,
    });
    if (!offers) {
      throw new UnprocessableEntityException(
        `Mail non pris en charge (expéditeur : ${mail.from}).`,
      );
    }
    if (!offers.length) return { offers: 0, created: 0, updated: 0 };

    // Offres nouvelles : leur page complète le mail (société, télétravail, description).
    const known = new Set(
      (
        await this.prisma.capturedPost.findMany({
          where: {
            userId,
            OR: offers.map((o) => ({
              source: o.source,
              externalId: o.externalId,
            })),
          },
          select: { source: true, externalId: true },
        })
      ).map((c) => `${c.source}|${c.externalId}`),
    );
    const enriched = await mapLimit(offers, 4, async (o) => {
      if (known.has(`${o.source}|${o.externalId}`)) return o;
      const page = await this.pages.fetch(o.url);
      if (!page) return o;
      return {
        ...o,
        // Le mail prime (montants, contrat) ; la page complète ce qu'il n'a pas.
        extraction: completeWith(o.extraction, page.extraction),
        text: [o.text, page.description]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 6000),
      };
    });

    const { created, updated } = await this.capture(
      userId,
      enriched.map((o) => ({
        source: o.source,
        externalId: o.externalId,
        url: o.url,
        text: o.text,
        keywords: o.keywords,
        extraction: o.extraction,
      })),
    );
    return { offers: offers.length, created, updated };
  }

  list(userId: number, status: CaptureStatus = 'inbox') {
    return this.prisma.capturedPost.findMany({
      where: { userId, ...statusFilter[status] },
      include: { opportunity: { select: { id: true, title: true } } },
      orderBy: [{ starred: 'desc' }, { lastSeenAt: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  /** Nombre de repérages à traiter (pastille du menu) et disponibilité de Claude. */
  async counts(userId: number) {
    const [inbox, starred] = await Promise.all([
      this.prisma.capturedPost.count({
        where: { userId, ...statusFilter.inbox },
      }),
      this.prisma.capturedPost.count({
        where: { userId, ...statusFilter.starred },
      }),
    ]);
    return { inbox, starred, ai: this.ai.enabled };
  }

  /** Refait l'extraction du post, complétée par Claude s'il est configuré. */
  async extract(userId: number, id: number) {
    const capture = await this.find(userId, id);
    await this.analyse(userId, capture, true);
    return this.prisma.capturedPost.findUniqueOrThrow({
      where: { id },
      include: { opportunity: { select: { id: true, title: true } } },
    });
  }

  /**
   * Crée la piste du repérage : intermédiaire (société de l'auteur), client s'il est
   * nommé, contact (l'auteur, ou ses coordonnées citées), et les infos extraites.
   * L'extraction est complétée par Claude si des champs clés manquent.
   */
  async promote(userId: number, id: number) {
    const capture = await this.find(userId, id);
    if (capture.opportunityId) return { opportunityId: capture.opportunityId };
    const e = await this.analyse(userId, capture, false);

    // Mission : société qui publie (intermédiaire). Offre d'emploi : société qui recrute.
    const intermediary = e.intermediary;
    if (!intermediary && !e.client) {
      await this.prisma.capturedPost.update({
        where: { id },
        data: { promoteError: MISSING_COMPANY },
      });
      throw new BadRequestException(MISSING_COMPANY);
    }

    try {
      const intermediaryId = intermediary
        ? await this.companyId(userId, intermediary)
        : null;
      const companyId =
        e.client && e.client.toLowerCase() !== intermediary?.toLowerCase()
          ? await this.companyId(userId, e.client)
          : null;
      const contactId = await this.contactId(
        userId,
        e,
        (intermediaryId ?? companyId)!,
      );

      const opportunity = await this.opportunities.create(userId, {
        title: e.title,
        platform: capture.source,
        contractType: e.contractType,
        location: e.location,
        remoteDays: e.remoteDays,
        duration: e.duration,
        tjmMin: e.tjmMin,
        tjmMax: e.tjmMax,
        salaryMin: e.salaryMin ?? null,
        salaryMax: e.salaryMax ?? null,
        url: capture.url,
        notes: this.notesOf(capture, e),
        intermediaryId,
        companyId,
        contactIds: contactId ? [contactId] : [],
        tags: e.techs.map((t) => t.slice(0, 50)).slice(0, 50),
      });
      await this.prisma.capturedPost.update({
        where: { id },
        data: { opportunityId: opportunity.id, promoteError: null },
      });
      return { opportunityId: opportunity.id };
    } catch (err) {
      const message = this.messageOf(err);
      await this.prisma.capturedPost.update({
        where: { id },
        data: { promoteError: message },
      });
      throw err;
    }
  }

  async update(userId: number, id: number, dto: UpdateCaptureDto) {
    await this.find(userId, id);
    if (dto.opportunityId) {
      await assertOpportunity(this.prisma, userId, dto.opportunityId);
    }
    await this.prisma.capturedPost.update({
      where: { id },
      data: {
        starred: dto.starred,
        opportunityId: dto.opportunityId,
        promoteError: dto.opportunityId ? null : undefined,
        dismissedAt:
          dto.dismissed === undefined
            ? undefined
            : dto.dismissed
              ? new Date()
              : null,
      },
    });
  }

  async remove(userId: number, id: number) {
    const { count } = await this.prisma.capturedPost.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException(`Repérage ${id} introuvable`);
  }

  /* ---------------------------------------------------------------- */

  private async find(userId: number, id: number): Promise<CaptureRow> {
    const capture = await this.prisma.capturedPost.findFirst({
      where: { id, userId },
      select: {
        id: true,
        source: true,
        url: true,
        author: true,
        authorTitle: true,
        authorUrl: true,
        text: true,
        extraction: true,
        extractedBy: true,
        opportunityId: true,
      },
    });
    if (!capture) throw new NotFoundException(`Repérage ${id} introuvable`);
    return capture;
  }

  /**
   * Extraction à jour du repérage : règles, complétées par Claude si `force` ou si des
   * champs clés manquent (et qu'il n'a pas déjà été consulté). Enregistrée au passage.
   */
  private async analyse(
    userId: number,
    capture: CaptureRow,
    force: boolean,
  ): Promise<Extraction> {
    let e =
      (capture.extraction as Extraction | null) ??
      extractRules(capture, await this.tagNames(userId));
    let extractedBy = capture.extractedBy ?? 'rules';
    // Offre Free-Work sans société (page pas encore lue, ou illisible à l'arrivée).
    if (!e.intermediary && capture.source === 'Free-Work') {
      const page = await this.pages.fetch(capture.url);
      if (page) {
        e = completeWith(e, page.extraction) as Extraction;
        if (
          page.description &&
          !capture.text.includes(page.description.slice(0, 50))
        ) {
          capture.text = [capture.text, page.description]
            .join('\n\n')
            .slice(0, 6000);
          await this.prisma.capturedPost.update({
            where: { id: capture.id },
            data: { text: capture.text },
          });
        }
      }
    }
    if (this.ai.enabled && extractedBy !== 'ai' && (force || isIncomplete(e))) {
      const rules = extractRules(capture, await this.tagNames(userId));
      const ai = await this.ai.extract(capture);
      if (ai) {
        e = mergeExtraction(rules, ai);
        extractedBy = 'ai';
      }
    } else if (force && extractedBy !== 'ai') {
      e = extractRules(capture, await this.tagNames(userId));
    }
    await this.prisma.capturedPost.update({
      where: { id: capture.id },
      data: { extraction: this.toJson(e), extractedBy },
    });
    return e;
  }

  private async tagNames(userId: number) {
    const tags = await this.prisma.tag.findMany({
      where: { userId },
      select: { name: true },
    });
    return tags.map((t) => t.name);
  }

  /** Entreprise de ce nom (sans tenir compte de la casse), créée au besoin. */
  private async companyId(userId: number, name: string) {
    const clean = name.trim().slice(0, 200);
    const found = await this.prisma.company.findFirst({
      where: { userId, name: { equals: clean, mode: 'insensitive' } },
      select: { id: true },
    });
    if (found) return found.id;
    const created = await this.prisma.company.create({
      data: {
        userId,
        name: clean,
        notes: 'Créée depuis un repérage LinkedIn.',
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Contact de l'offre : retrouvé par LinkedIn ou email, sinon créé (nom, email ou téléphone requis). */
  private async contactId(userId: number, e: Extraction, companyId: number) {
    if (!e.contactName && !e.contactEmail && !e.contactPhone) return null;
    const candidates = await this.prisma.contact.findMany({
      where: {
        userId,
        OR: [
          ...(e.contactLinkedin
            ? [
                {
                  linkedin: {
                    startsWith: linkedinKey(e.contactLinkedin),
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
          ...(e.contactEmail
            ? [
                {
                  email: {
                    equals: e.contactEmail,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
      take: 1,
    });
    if (candidates.length && (e.contactLinkedin || e.contactEmail))
      return candidates[0].id;
    const created = await this.prisma.contact.create({
      data: {
        userId,
        companyId,
        name: e.contactName?.slice(0, 200),
        title: e.contactTitle?.slice(0, 200),
        email: e.contactEmail,
        phone: e.contactPhone,
        linkedin: e.contactLinkedin,
        notes: 'Créé depuis un repérage LinkedIn.',
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Notes de la piste : infos sans champ dédié, puis le post d'origine. */
  private notesOf(capture: CaptureRow, e: Extraction) {
    const author = [capture.author, capture.authorTitle]
      .filter(Boolean)
      .join(' — ');
    const facts = [
      e.start && `Démarrage : ${e.start}`,
      e.remote && `Télétravail : ${e.remote}`,
      e.client && `Client : ${e.client}`,
    ].filter(Boolean);
    return [
      ...facts,
      facts.length ? '' : null,
      author && `Post LinkedIn de ${author}`,
      capture.authorUrl,
      '',
      capture.text,
    ]
      .filter((l) => l !== null && l !== undefined)
      .join('\n')
      .trim()
      .slice(0, 10000);
  }

  private toJson(e: Extraction) {
    return e as unknown as Prisma.InputJsonValue;
  }

  private messageOf(e: unknown) {
    if (e instanceof HttpException) {
      const body = e.getResponse() as { message?: string | string[] } | string;
      const message = typeof body === 'string' ? body : body.message;
      return Array.isArray(message)
        ? message.join(' ')
        : (message ?? e.message);
    }
    this.logger.error('Création de piste impossible', e as Error);
    return 'Création de la piste impossible.';
  }
}
