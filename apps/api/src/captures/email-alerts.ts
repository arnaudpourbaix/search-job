/**
 * Lecture des mails d'alerte des plateformes (Free-Work…), envoyés par le script Gmail
 * (tools/gmail-alerts). Chaque offre du mail devient un repérage, avec les infos que le
 * mail donne déjà (contrat, durée, TJM, lieu) : pas besoin de les deviner.
 */
import type { ContractKind, Extraction } from './extraction.js';
import { fold } from './extraction.js';

/** Offre lue dans un mail, prête à être enregistrée comme repérage. */
export interface AlertOffer {
  source: string;
  externalId: string;
  url: string;
  text: string;
  /** Alertes qui ont trouvé l'offre (« Angular », « NestJS »). */
  keywords: string[];
  extraction: Partial<Extraction>;
}

export interface AlertEmail {
  from: string;
  subject: string;
  /** Texte brut du mail. */
  body: string;
  /** HTML du mail, allégé par le script Gmail (sans styles ni paramètres de suivi). */
  html?: string;
}

const CONTRACTS: Record<string, ContractKind> = {
  freelance: 'Freelance',
  'portage salarial': 'Portage salarial',
  portage: 'Portage salarial',
  cdi: 'CDI',
  cdd: 'CDD',
};

/** Montants d'un texte (« 610 € », « 400-550 € », « 1 000 € »). */
function amounts(text: string): number[] {
  return [...text.matchAll(/\d{1,3}(?:[\s  ]\d{3})+|\d+/g)].map((m) =>
    parseInt(m[0].replace(/\D/g, ''), 10),
  );
}

/** Lien sans paramètres de suivi (mtm_campaign…). */
function cleanUrl(href: string): string {
  const url = new URL(href);
  return url.origin + url.pathname;
}

/**
 * Alerte Free-Work (texte brut). Chaque offre y est écrite ainsi :
 *   1 nouvelle offre correspondant à votre alerte **Angular**- [ **Intitulé -  Freelance**
 *        6 mois - 610 € - Paris, France ](https://www.free-work.com/fr/…?mtm_campaign=…)
 * Une même offre peut apparaître sous plusieurs alertes : elle n'est gardée qu'une fois.
 */
export function parseFreeWorkAlert(body: string): AlertOffer[] {
  const offers = new Map<string, AlertOffer>();
  const pattern =
    /votre alerte\s*\*\*([^*]+)\*\*|\[\s*\*\*([^*[\]]+?)\*\*([^[\]]*?)\]\((https:\/\/www\.free-work\.com\/[^)\s]*\/job-mission\/[^)\s]+)\)/g;
  let alert: string | null = null;
  for (const m of body.matchAll(pattern)) {
    if (m[1]) {
      alert = m[1].trim();
      continue;
    }
    const [, , heading, details, href] = m;
    const url = cleanUrl(href);
    const known = offers.get(url);
    if (known) {
      if (alert && !known.keywords.includes(alert)) known.keywords.push(alert);
      continue;
    }

    // « Intitulé -  Freelance » : le contrat est le dernier segment s'il est connu.
    const parts = heading
      .replace(/\s+/g, ' ')
      .trim()
      .split(/\s+-\s+/);
    const contract = CONTRACTS[fold(parts.at(-1) ?? '')] ?? null;
    if (contract) parts.pop();
    const title = parts.join(' - ').trim();

    // « 6 mois - 610 € - Paris, France » : durée, montant, lieu, dans un ordre quelconque.
    const e: Partial<Extraction> = { title, contractType: contract };
    const location: string[] = [];
    for (const raw of details
      .replace(/\s+/g, ' ')
      .trim()
      .split(/\s+-\s+/)) {
      const part = raw.trim();
      if (!part) continue;
      if (/€|eur\b/i.test(part)) {
        const values = amounts(part);
        // Un montant de mission est un TJM ; pour un CDI ou un CDD, c'est un salaire annuel.
        if (values.length && (contract === 'CDI' || contract === 'CDD')) {
          e.salaryMin = Math.min(...values);
          e.salaryMax = Math.max(...values);
        } else if (values.length) {
          e.tjmMin = Math.min(...values);
          e.tjmMax = Math.max(...values);
        }
      } else if (/\d\s*(mois|ans?|années?|semaines?|jours?)\b/i.test(part)) {
        e.duration = part;
      } else {
        location.push(part);
      }
    }
    if (location.length) {
      // « Paris, France » → « Paris » ; « Télétravail » reste tel quel.
      e.location = location.join(' - ').replace(/,\s*France$/i, '');
    }

    offers.set(url, {
      source: 'Free-Work',
      // Chemin de l'offre : stable, unique, et identique à celui d'un ajout depuis le site.
      externalId: new URL(url).pathname,
      url,
      text: [heading, details]
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n'),
      keywords: alert ? [alert] : [],
      extraction: e,
    });
  }
  return [...offers.values()];
}

/** Mode de travail affiché par LinkedIn (« Paris (Hybride) ») → télétravail. */
function workplace(mode: string): Pick<Extraction, 'remote' | 'remoteDays'> {
  const m = fold(mode).replace(/\s+/g, ' ');
  if (/distance|remote|teletravail/.test(m))
    return { remote: mode, remoteDays: 5 };
  if (/sur site|on-site|presentiel/.test(m))
    return { remote: mode, remoteDays: 0 };
  return { remote: mode, remoteDays: null };
}

/** « Lead Developer F/H », « (H/F) », « - F/H/X » : mention retirée de l'intitulé. */
const withoutGender = (title: string) =>
  title
    .replace(/\s*[-–]?\s*\(?\b[HFX](?:\s*\/\s*[HFX]){1,2}\b\)?\s*$/i, '')
    .trim();

/**
 * Lignes que LinkedIn ajoute sous une offre (« Cette entreprise recrute activement »,
 * « Candidature simplifiée », « 3 anciens élèves travaillent ici »…) : ni intitulé,
 * ni société, ni lieu.
 */
const LINKEDIN_BADGES = [
  /recrute activement/i,
  /recrutement actif/i,
  /actively (hiring|recruiting)/i,
  /candidature simplifi/i,
  /easy apply/i,
  /^promu(e|\(e\))?$/i,
  /^promoted$/i,
  /^(nouveau|nouvelle|new)$/i,
  /\banciens? (élèves|collègues)\b/i,
  /\brelations?\b.*\b(travaill|ici)\b/i,
  /\bcandidats?\b/i,
  /\bapplicants?\b/i,
];
const isBadge = (line: string) => LINKEDIN_BADGES.some((re) => re.test(line));

/** Entités courantes d'un texte HTML (&amp;, &#39;…). */
const decodeEntities = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

interface LinkedInCard {
  title: string | null;
  company: string | null;
  location: string | null;
  mode: string | null;
}

/**
 * Cartes HTML des offres : intitulé (texte du lien) et « Société · Lieu (Hybride) »
 * (premier paragraphe qui contient « · »).
 */
function linkedInCards(html: string): Map<string, LinkedInCard> {
  const cards = new Map<string, LinkedInCard>();
  for (const card of html.split(/data-test-id="job-card"/).slice(1)) {
    const id = card.match(/jobs\/view\/(\d+)/)?.[1];
    if (!id || cards.has(id)) continue;
    const texts = (re: RegExp) =>
      [...card.matchAll(re)]
        .map((m) => decodeEntities(m[1]).replace(/\s+/g, ' ').trim())
        .filter((t) => t && !isBadge(t));
    const title = texts(/<a\b[^>]*>([^<]+)<\/a>/g)[0] ?? null;
    const line =
      texts(/<p\b[^>]*>([^<]+)<\/p>/g).find((t) => t.includes(' · ')) ?? null;
    let company: string | null = null;
    let location: string | null = null;
    let mode: string | null = null;
    if (line) {
      const at = line.lastIndexOf(' · ');
      company = line.slice(0, at).trim() || null;
      const place = line.slice(at + 3).trim();
      mode = place.match(/\(([^()]+)\)\s*$/)?.[1]?.trim() ?? null;
      location = place.replace(/\s*\([^()]+\)\s*$/, '').trim() || null;
    }
    cards.set(id, { title, company, location, mode });
  }
  return cards;
}

/**
 * Lignes de l'offre dans le texte brut : le bloc qui précède « Voir l'offre d'emploi »,
 * depuis la ligne vide ou le séparateur précédent, sans les badges de LinkedIn.
 */
function blockBefore(lines: string[], index: number): string[] {
  const block: string[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line || /^-{3,}$/.test(line) || /https?:\/\//.test(line)) break;
    block.unshift(line);
  }
  // L'intitulé est toujours en tête ; les badges viennent après.
  return block.filter((line, i) => i === 0 || !isBadge(line));
}

/**
 * Offres d'emploi LinkedIn (alertes, « offres similaires »). Texte brut :
 *   Lead Developer Fullstack – Dominante Front-end - F/H/X
 *   CACD2 - Crédit Agricole Conseil & Développement Digital
 *   Paris
 *   Cette entreprise recrute activement      ← badge éventuel, ignoré
 *   Voir l’offre d’emploi : https://www.linkedin.com/comm/jobs/view/4491573374/?…
 * Le HTML, s'il est fourni, donne en plus le mode de travail (« Paris (Hybride) ») et
 * complète une offre dont le texte brut est incomplet.
 */
export function parseLinkedInJobs(body: string, html = ''): AlertOffer[] {
  const cards = linkedInCards(html);
  const offers = new Map<string, AlertOffer>();
  const lines = body.split(/\r?\n/);
  const link =
    /^Voir l[’']offre d[’']emploi\s*:\s*https:\/\/www\.linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/;
  for (const [index, line] of lines.entries()) {
    const id = line.trim().match(link)?.[1];
    if (!id || offers.has(id)) continue;
    const card = cards.get(id);
    const [blockTitle, blockCompany, blockLocation] = blockBefore(lines, index);
    const rawTitle = blockTitle ?? card?.title;
    const company = blockCompany ?? card?.company;
    const location = blockLocation ?? card?.location;
    if (!rawTitle || !company || !location) continue;
    const title = withoutGender(rawTitle);
    const mode = card?.mode;
    offers.set(id, {
      source: 'LinkedIn',
      externalId: `job:${id}`,
      url: `https://www.linkedin.com/jobs/view/${id}/`,
      text: [
        rawTitle,
        `${company} · ${location}${mode ? ` (${mode})` : ''}`,
      ].join('\n'),
      keywords: [],
      extraction: {
        title,
        // Offre d'emploi : la société qui recrute, sans intermédiaire.
        client: company,
        location: location.replace(/^Ville de /i, ''),
        ...(mode ? workplace(mode) : {}),
      },
    });
  }
  return [...offers.values()];
}

/** Lecteurs de mails par expéditeur. */
const PARSERS: { from: RegExp; parse: (mail: AlertEmail) => AlertOffer[] }[] = [
  {
    from: /@free-work\.com\b/i,
    parse: (mail) => parseFreeWorkAlert(mail.body),
  },
  {
    from: /\b(jobs-noreply|jobalerts-noreply)@linkedin\.com\b/i,
    parse: (mail) => parseLinkedInJobs(mail.body, mail.html),
  },
];

/** Offres du mail, ou null si l'expéditeur n'est pas pris en charge. */
export function parseAlertEmail(mail: AlertEmail): AlertOffer[] | null {
  const parser = PARSERS.find((p) => p.from.test(mail.from));
  return parser ? parser.parse(mail) : null;
}
