/**
 * Lecture de la page publique d'une offre Free-Work, pour compléter ce que le mail
 * d'alerte ne donne pas : société, télétravail, démarrage, compétences, description.
 *
 * - Société : titre de la page, « YGL consulting — Offre d'emploi Développeur … | Free-work ».
 * - Données structurées JobPosting (ld+json), si la page en contient.
 * - Le reste : texte de l'offre (avant « Découvrir <société> »), lu par les règles.
 */
import { Injectable } from '@nestjs/common';
import { type Extraction, extractRules } from './extraction.js';

const TIMEOUT = 8000;

export interface PageInfo {
  extraction: Partial<Extraction>;
  /** Texte de l'offre (description), pour la synthèse et Claude. */
  description: string | null;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ndash: '–',
  mdash: '—',
  euro: '€',
  hellip: '…',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1].toLowerCase() === 'x'
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** Texte lisible d'un fragment HTML : un bloc par ligne. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(
        /<(script|style|noscript|svg|head|header|nav|footer)\b[\s\S]*?<\/\1>/gi,
        ' ',
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(
        /<\/?(p|div|li|ul|ol|h[1-6]|section|article|tr|dt|dd|span)\b[^>]*>/gi,
        (tag) => (/^<\/?span/i.test(tag) ? ' ' : '\n'),
      )
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function meta(html: string, name: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`,
    'i',
  );
  const m = html.match(re);
  const value = m?.[1] ?? m?.[2];
  return value ? decodeEntities(value).trim() : null;
}

/** Société du titre de page : « Société — Offre d'emploi … | Free-work ». */
export function companyFromTitle(title: string): string | null {
  const m = title.match(/^\s*(.+?)\s+[—–]\s+.+\|\s*free-?work\s*$/i);
  const company = m?.[1]?.trim();
  return company && company.length <= 100 ? company : null;
}

type JsonLd = {
  '@type'?: string | string[];
  title?: string;
  description?: string;
  hiringOrganization?: { name?: string };
  '@graph'?: JsonLd[];
};

/** Bloc JobPosting des données structurées, s'il existe. */
function jobPosting(html: string): JsonLd | null {
  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const data = JSON.parse(m[1]) as JsonLd | JsonLd[];
      const items = (Array.isArray(data) ? data : [data]).flatMap((d) => [
        d,
        ...(d['@graph'] ?? []),
      ]);
      const found = items.find((d) =>
        [d['@type']].flat().includes('JobPosting'),
      );
      if (found) return found;
    } catch {
      // bloc illisible : on passe au suivant
    }
  }
  return null;
}

/** Infos de la page d'une offre (HTML complet). */
export function parseFreeWorkPage(html: string): PageInfo {
  const title = decodeEntities(
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '',
  ).trim();
  const posting = jobPosting(html);
  const company =
    posting?.hiringOrganization?.name?.trim() ||
    companyFromTitle(meta(html, 'og:title') ?? title);

  // Texte de l'offre : le corps de la page, jusqu'à la présentation de la société.
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  let text = htmlToText(body);
  const end = text.search(/\n(Découvrir\s|Trouvez votre prochaine mission)/);
  if (end > 0) text = text.slice(0, end);
  const description =
    (posting?.description ? htmlToText(posting.description) : null) ??
    meta(html, 'description');

  const rules = extractRules({
    text: [text, description].filter(Boolean).join('\n'),
    author: null,
    authorTitle: null,
    authorUrl: null,
  });
  return {
    extraction: {
      intermediary: company,
      remote: rules.remote,
      remoteDays: rules.remoteDays,
      start: rules.start,
      duration: rules.duration,
      techs: rules.techs,
      contactEmail: rules.contactEmail,
      contactPhone: rules.contactPhone,
    },
    description: text.length > 40 ? text.slice(0, 5000) : description,
  };
}

/** Page de l'offre, ou null (hors Free-Work, erreur, délai dépassé). */
export async function fetchFreeWorkPage(url: string): Promise<PageInfo | null> {
  if (!/^https:\/\/www\.free-work\.com\/.*\/job-mission\//.test(url))
    return null;
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent':
          'Mozilla/5.0 (compatible; JobSearch/1.0; +https://jobs.arnaudpourbaix.fr)',
        accept: 'text/html',
        'accept-language': 'fr-FR,fr;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    // Offre expirée : Free-Work redirige vers une liste d'offres.
    if (!res.ok || !new URL(res.url).pathname.includes('/job-mission/'))
      return null;
    return parseFreeWorkPage(await res.text());
  } catch {
    return null;
  }
}

/** Service injectable (remplacé dans les tests : pas d'appel au vrai site). */
@Injectable()
export class FreeWorkPages {
  fetch(url: string) {
    return fetchFreeWorkPage(url);
  }
}
