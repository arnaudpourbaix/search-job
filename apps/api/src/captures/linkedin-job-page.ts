/**
 * Lecture de la page publique d'une offre d'emploi LinkedIn (sans connexion), pour
 * compléter ce que le mail d'alerte donne : intitulé exact, société, lieu, nombre de
 * candidats, contrat, description.
 *
 * Les pages sont lues une à une, une par minute au plus (voir CapturesService.claimNextPage) :
 * le trafic reste celui d'une personne qui consulte des offres. En production, c'est le
 * script Gmail qui les télécharge (LinkedIn refuse les adresses IP de Vercel).
 */
import { Injectable } from '@nestjs/common';
import { type Extraction, extractRules } from './extraction.js';
import { decodeEntities, htmlToText } from './free-work-page.js';

const TIMEOUT = 10000;

export interface LinkedInJobPage {
  extraction: Partial<Extraction>;
  /** « 68 candidats », « Plus de 100 candidats ». */
  applicants: string | null;
  /** « il y a 2 semaines ». */
  posted: string | null;
  /** Texte de l'offre. */
  description: string | null;
}

/** Résultat d'une lecture : page lue, offre disparue, ou refus de LinkedIn (à réessayer). */
export type LinkedInPageResult =
  | { status: 'ok'; page: LinkedInJobPage }
  | { status: 'gone' }
  | { status: 'blocked'; reason: string };

/** Texte du premier élément dont la classe contient `name`. */
function byClass(html: string, name: string, all = false): string[] {
  const re = new RegExp(
    `<(\\w+)[^>]*class="[^"]*\\b${name}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`,
    'g',
  );
  const found: string[] = [];
  for (const m of html.matchAll(re)) {
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (text) found.push(text);
    if (!all) break;
  }
  return found;
}

const CONTRACTS: Record<string, Extraction['contractType']> = {
  cdi: 'CDI',
  cdd: 'CDD',
  freelance: 'Freelance',
  'free-lance': 'Freelance',
  indépendant: 'Freelance',
  contrat: null,
};

/** « Intitulé - F/H/X », « (H/F) » : mention retirée. */
export const withoutGender = (title: string) =>
  title
    .replace(/\s*[-–]?\s*\(?\b[HFX](?:\s*\/\s*[HFX]){1,2}\b\)?\s*$/i, '')
    .trim();

/** Infos d'une page d'offre (réponse de jobs-guest/jobs/api/jobPosting/<id>). */
export function parseLinkedInJobPage(html: string): LinkedInJobPage | null {
  const title = byClass(html, 'topcard__title')[0];
  if (!title) return null;
  const company = byClass(html, 'topcard__org-name-link')[0] ?? null;
  const bullets = byClass(html, 'topcard__flavor--bullet', true);
  const applicants =
    byClass(html, 'num-applicants__caption')[0] ??
    bullets.find((b) => /candidat|applicant/i.test(b)) ??
    null;
  const location =
    bullets
      .find((b) => !/candidat|applicant/i.test(b))
      ?.replace(/(,\s*(Île-de-France|France))+$/i, '') ?? null;
  const posted = byClass(html, 'posted-time-ago__text')[0] ?? null;

  // Critères : « Type d’emploi : Temps plein », « Niveau hiérarchique : Cadre ».
  const headers = byClass(html, 'description__job-criteria-subheader', true);
  const values = byClass(html, 'description__job-criteria-text', true);
  const criteria = new Map(headers.map((h, i) => [h, values[i] ?? '']));
  const employment = [...criteria].find(([h]) =>
    /type d.emploi|employment type/i.test(h),
  )?.[1];

  const markup = html.match(
    /class="[^"]*show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>/,
  )?.[1];
  const description = markup ? htmlToText(markup).slice(0, 5000) : null;

  const rules = extractRules({
    text: [title, description].filter(Boolean).join('\n'),
    author: null,
    authorTitle: null,
    authorUrl: null,
  });
  // Contrat : la description le dit (« CDI ») ; sinon « Temps plein » vaut CDI.
  const contractType =
    rules.contractType ??
    (employment && /temps plein|full.time/i.test(employment)
      ? 'CDI'
      : employment
        ? (CONTRACTS[employment.toLowerCase()] ?? null)
        : null);

  return {
    extraction: {
      title: withoutGender(title),
      client: company,
      location,
      contractType,
      remote: rules.remote,
      remoteDays: rules.remoteDays,
      start: rules.start,
      duration: rules.duration,
      techs: rules.techs,
      contactEmail: rules.contactEmail,
      contactPhone: rules.contactPhone,
    },
    applicants,
    posted,
    description,
  };
}

/** Résultat d'une réponse de LinkedIn (code HTTP et HTML de la page). */
export function linkedInPageResult(
  httpStatus: number,
  html: string | undefined,
): LinkedInPageResult {
  if (httpStatus === 404 || httpStatus === 410) return { status: 'gone' };
  if (httpStatus < 200 || httpStatus >= 300) {
    return { status: 'blocked', reason: `HTTP ${httpStatus}` };
  }
  const page = html ? parseLinkedInJobPage(html) : null;
  // Réponse sans offre : page de connexion ou de vérification.
  return page
    ? { status: 'ok', page }
    : { status: 'blocked', reason: 'page sans offre' };
}

/** Page publique de l'offre `id` (identifiant numérique LinkedIn). */
export async function fetchLinkedInJobPage(
  id: string,
): Promise<LinkedInPageResult> {
  try {
    const res = await fetch(
      `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`,
      {
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
          accept: 'text/html',
          'accept-language': 'fr-FR,fr;q=0.9',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT),
      },
    );
    return linkedInPageResult(
      res.status,
      res.ok ? await res.text() : undefined,
    );
  } catch (e) {
    return { status: 'blocked', reason: (e as Error).message };
  }
}

/** Service injectable (remplacé dans les tests : pas d'appel à LinkedIn). */
@Injectable()
export class LinkedInJobPages {
  fetch(id: string) {
    return fetchLinkedInJobPage(id);
  }
}
