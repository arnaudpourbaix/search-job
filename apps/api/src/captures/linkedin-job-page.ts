/**
 * Lecture de la page publique d'une offre d'emploi LinkedIn (sans connexion), pour
 * compléter ce que le mail d'alerte donne : intitulé exact, société, lieu, nombre de
 * candidats, contrat, description.
 *
 * Les pages sont lues une à une, toutes les 2 à 6 min (voir CapturesService.claimNextPage) :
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
  /** Identifiant LinkedIn de la société (« theodo » de linkedin.com/company/theodo). */
  companySlug: string | null;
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

/** « 60 000,00 € », « €60,000.00 », « 60K € » → 60000. */
function amount(text: string): number | null {
  const m = text.match(/(\d[\d\s  .,]*)(k)?/i);
  if (!m) return null;
  const digits = m[1]
    .replace(/[\s  ]/g, '')
    .replace(/[.,]\d{1,2}$/, '') // centimes
    .replace(/[.,]/g, '');
  const value = Number(digits) * (m[2] ? 1000 : 1);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Fourchette de rémunération de la page (« 60 000,00 €/an - 65 000,00 €/an ») : salaire
 * annuel (un montant mensuel compte 12 mois), ou TJM pour un montant par jour.
 */
export function parseCompensation(
  text: string,
): Pick<Extraction, 'tjmMin' | 'tjmMax' | 'salaryMin' | 'salaryMax'> | null {
  if (!/€|eur/i.test(text)) return null;
  const values = text
    .split(/\s[-–]\s/)
    .map(amount)
    .filter((v): v is number => v !== null);
  if (!values.length) return null;
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const unit = text.toLowerCase();
  if (/\/\s*(jour|j|day)\b|par jour|per day/.test(unit)) {
    return min >= 150 && max <= 3000
      ? { tjmMin: min, tjmMax: max, salaryMin: null, salaryMax: null }
      : null;
  }
  if (/\/\s*(h|heure|hr|hour)\b|par heure|per hour/.test(unit)) return null;
  const factor = /\/\s*(mois|mo|month)\b|par mois|per month/.test(unit)
    ? 12
    : 1;
  const [yearMin, yearMax] = [min * factor, max * factor];
  return yearMin >= 10000 && yearMax <= 500000
    ? { tjmMin: null, tjmMax: null, salaryMin: yearMin, salaryMax: yearMax }
    : null;
}

/** Identifiant de la société : la fin de son lien linkedin.com/company/<slug>. */
export function companySlugOf(html: string): string | null {
  const link = html.match(/<a [^>]*topcard__org-name-link[^>]*>/)?.[0];
  const slug = link?.match(/linkedin\.com\/company\/([^/?#"]+)/)?.[1];
  return slug ? decodeURIComponent(slug).toLowerCase() : null;
}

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
  // Fourchette affichée par LinkedIn (« Fourchette de salaires de base »).
  const salary = byClass(html, 'compensation__salary')[0];
  const compensation = salary ? parseCompensation(salary) : null;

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
      ...compensation,
    },
    applicants,
    posted,
    description,
    companySlug: companySlugOf(html),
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
        // En-têtes de Chrome quand la page publique de l'offre charge ce contenu.
        headers: {
          'sec-ch-ua':
            '"Chromium";v="140", "Not=A?Brand";v="24", "Google Chrome";v="140"',
          'sec-ch-ua-mobile': '?0',
          'sec-ch-ua-platform': '"Windows"',
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
          accept: '*/*',
          'sec-fetch-site': 'same-origin',
          'sec-fetch-mode': 'cors',
          'sec-fetch-dest': 'empty',
          referer: `https://www.linkedin.com/jobs/view/${id}/`,
          'accept-encoding': 'gzip, deflate, br, zstd',
          'accept-language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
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
