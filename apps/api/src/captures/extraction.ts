/**
 * Extraction des infos utiles d'un post de mission (lieu, TJM, télétravail, durée,
 * technos, contact…) par des règles : gratuite et instantanée. Les posts rédigés en
 * prose libre sont complétés par Claude (voir ai-extractor.ts).
 */

export type ContractKind = 'Freelance' | 'Portage salarial' | 'CDI' | 'CDD';

export interface Extraction {
  /** Intitulé du poste, ex. « Tech Lead Angular ». */
  title: string | null;
  contractType: ContractKind | null;
  location: string | null;
  /** €/jour. */
  tjmMin: number | null;
  tjmMax: number | null;
  /** Salaire annuel brut (CDI, CDD), en euros. */
  salaryMin?: number | null;
  salaryMax?: number | null;
  /** Candidats déjà sur l'offre (« 68 candidats »), lu sur la page LinkedIn. */
  applicants?: string | null;
  /** Jours de télétravail par semaine (0 à 5), si le post le chiffre. */
  remoteDays: number | null;
  /** Télétravail tel qu'écrit dans le post (« Télétravail partiel »). */
  remote: string | null;
  duration: string | null;
  start: string | null;
  techs: string[];
  /** Société de l'auteur du post (ESN, cabinet…) : intermédiaire de la piste. */
  intermediary: string | null;
  /** Client final, s'il est nommé. */
  client: string | null;
  contactName: string | null;
  contactTitle: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  contactLinkedin: string | null;
}

export interface PostForExtraction {
  text: string;
  author: string | null;
  authorTitle: string | null;
  authorUrl: string | null;
}

/** Champs dont l'absence justifie de demander à Claude. */
export const KEY_FIELDS = [
  'title',
  'location',
  'tjmMin',
  'intermediary',
] as const;

export const isIncomplete = (e: Extraction) =>
  KEY_FIELDS.some((f) => e[f] === null);

/** Technos reconnues d'office (nom affiché → variantes écrites dans les posts). */
const TECHS: Record<string, string[]> = {
  Angular: ['angular'],
  AngularJS: ['angularjs'],
  React: ['react', 'reactjs', 'react.js'],
  'Vue.js': ['vue', 'vuejs', 'vue.js'],
  'Next.js': ['next.js', 'nextjs'],
  'Node.js': ['node', 'nodejs', 'node.js'],
  NestJS: ['nestjs', 'nest.js'],
  TypeScript: ['typescript'],
  JavaScript: ['javascript'],
  RxJS: ['rxjs'],
  NgRx: ['ngrx'],
  Java: ['java'],
  Spring: ['spring', 'spring boot', 'springboot'],
  Kotlin: ['kotlin'],
  '.NET': ['.net', 'dotnet', 'c#'],
  Python: ['python'],
  Go: ['golang'],
  PHP: ['php', 'symfony', 'laravel'],
  SQL: ['sql'],
  PostgreSQL: ['postgresql', 'postgres'],
  MongoDB: ['mongodb', 'mongo'],
  Kafka: ['kafka'],
  GraphQL: ['graphql'],
  Docker: ['docker'],
  Kubernetes: ['kubernetes', 'k8s'],
  AWS: ['aws'],
  Azure: ['azure'],
  GCP: ['gcp', 'google cloud'],
  'CI/CD': ['ci/cd', 'cicd'],
  Jenkins: ['jenkins'],
  GitLab: ['gitlab', 'gitlab ci'],
  Terraform: ['terraform'],
  DevOps: ['devops'],
  Microservices: ['microservices', 'micro-services'],
  'Architecture hexagonale': ['architecture hexagonale', 'hexagonal'],
  Agile: ['agile', 'scrum', 'safe'],
};

/** Villes et zones reconnues quand le post ne les étiquette pas (« Lieu : »). */
const PLACES = [
  'La Défense',
  'Paris',
  'Île-de-France',
  'Lyon',
  'Lille',
  'Nantes',
  'Bordeaux',
  'Toulouse',
  'Marseille',
  'Aix-en-Provence',
  'Sophia Antipolis',
  'Nice',
  'Rennes',
  'Strasbourg',
  'Montpellier',
  'Grenoble',
  'Niort',
  'Rouen',
  'Orléans',
  'Tours',
  'Nancy',
  'Metz',
  'Brest',
  'Le Mans',
  'Clermont-Ferrand',
  'Dijon',
  'Luxembourg',
  'Bruxelles',
  'Genève',
];

/** Minuscules sans accents, pour comparer. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Mot ou expression entière (insensible à la casse et aux accents). */
const wordRe = (word: string) =>
  new RegExp(
    `(^|[^\\p{L}\\p{N}])${escape(fold(word))}(?=$|[^\\p{L}\\p{N}])`,
    'u',
  );

/** Premier mot ou expression de la liste présent, en entier, dans le texte ; sinon null. */
export function findWord(text: string, words: string[]): string | null {
  const f = fold(text);
  return words.find((w) => w.trim() && wordRe(w.trim()).test(f)) ?? null;
}

/**
 * Mention d'une compétence optionnelle (« c'est un plus », « nice to have »…) ou citée
 * en exemple parmi d'autres (« e.g. », « such as »), texte replié.
 */
const OPTIONAL_RE =
  /(^|[^\p{L}])(un plus|un atout|un bonus|bonus|apprecie(e|es|s)?|appreciable|souhaite(e|es|s)?|souhaitable|idealement|optionnel(le|les|s)?|facultati(f|ve|fs|ves)|pas obligatoire|serait un|par exemple|ou equivalent|ou similaire|envie d'apprendre|nice[ -]to[ -]have|is a plus|a plus|would be|ideally|preferred|pluses|eg|such as|for example|or similar|or equivalent|willing(ness)? to learn|not required|not mandatory)(?=$|[^\p{L}])/u;

/** Titre d'une autre section : il met fin à une section optionnelle. */
const SECTION_RE =
  /(^|[^\p{L}])(must[ -]have|required|requirements|requis|indispensable|obligatoire|prerequis|profil|about|a propos|avantages|benefits|perks|missions?|responsibilit|process|processus|pourquoi|why|what we offer|ce que nous|remuneration|salaire|salary|compensation|role|poste|qui sommes)/u;

/**
 * Texte replié, sans les expressions de la liste : une exception (« Chef de projet
 * technique ») ne compte plus comme mention du mot exclu qu'elle contient.
 */
export function withoutWords(text: string, words: string[]): string {
  let f = fold(text);
  for (const w of words) {
    if (!w.trim()) continue;
    f = f.replace(new RegExp(wordRe(w.trim()).source, 'gu'), '$1 ');
  }
  return f;
}

/**
 * Premier mot de la liste exigé par l'offre : présent dans le texte, hors des passages
 * qui le disent optionnel. Une phrase qui porte une mention optionnelle (« C'est un
 * plus si tu maîtrises React ») est ignorée ; un titre qui en porte une (« Nice
 * to have : ») fait ignorer les lignes suivantes, jusqu'à une ligne vide ou le titre
 * d'une autre section. En cas de doute, le mot n'est pas retenu.
 */
export function findRequiredWord(text: string, words: string[]): string | null {
  const required: string[] = [];
  let optionalSection = false;
  for (const raw of fold(text).split('\n')) {
    // « e.g. » et « i.e. » ne coupent pas la phrase.
    const line = raw
      .trim()
      .replace(/(^|[^\p{L}])e\.g\./gu, '$1eg')
      .replace(/(^|[^\p{L}])i\.e\./gu, '$1ie');
    if (!line) {
      optionalSection = false;
      continue;
    }
    // Titre de section : court, sans phrase, terminé par « : » ou de quatre mots au plus.
    const title =
      line.length <= 60 &&
      !/[.!?;]\s/.test(line) &&
      (/:\s*$/.test(line) || line.split(/\s+/).length <= 4);
    if (title && OPTIONAL_RE.test(line)) {
      optionalSection = true;
      continue;
    }
    if (optionalSection) {
      if (title && SECTION_RE.test(line)) optionalSection = false;
      else continue;
    }
    for (const sentence of line.split(/(?<=[.!?;])\s+/)) {
      if (!OPTIONAL_RE.test(sentence)) required.push(sentence);
    }
  }
  return findWord(required.join('\n'), words);
}

/** Ligne nettoyée : emojis, puces et ponctuation de fin retirés. */
function tidy(value: string | undefined | null, max = 120): string | null {
  if (!value) return null;
  const text = value
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/^[\s:•\-–—>*|]+/, '')
    .replace(/[\s.;,!•\-–—|]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text && text.length <= max
    ? text
    : text
      ? text.slice(0, max).trim()
      : null;
}

/** Valeur d'une ligne étiquetée (« 📍 Lieu : Lille »), première étiquette trouvée. */
function labelled(text: string, labels: string): string | null {
  const re = new RegExp(
    `^[^\\p{L}\\n]*(?:${labels})\\s*(?:\\([^)]*\\))?\\s*[:\\-–]\\s*(.+)$`,
    'imu',
  );
  return tidy(text.match(re)?.[1]);
}

const toInt = (s: string) => {
  const compact = s.replace(/[\s  ]/g, '').toLowerCase();
  return compact.endsWith('k')
    ? Math.round(parseFloat(compact) * 1000)
    : parseInt(compact, 10);
};
const plausibleTjm = (n: number) => n >= 150 && n <= 3000;

const AMOUNT = String.raw`(\d{1,2}[\s  ]?\d{3}|\d{3,4}|\d(?:[.,]\d)?\s?k)`;

/** TJM : « TJM : 550-650 € », « 600 € HT/jour », « TJM max 700 ». */
export function extractTjm(text: string): {
  min: number | null;
  max: number | null;
} {
  const lines = text.split('\n');
  const contexts = lines.filter((l) =>
    /tjm|taux journalier|tarif|\brate\b|€|euros?/i.test(l),
  );
  for (const line of contexts) {
    const hasTjmWord = /tjm|taux journalier|tarif|\brate\b/i.test(line);
    const perDay = /(\/|par|per)\s*(j\b|jour|day)|\/j\b|€\s*ht\s*\/?\s*j/i.test(
      line,
    );
    if (!hasTjmWord && !perDay) continue;
    if (
      /selon (profil|exp)|a negocier|à négocier|nc\b/i.test(fold(line)) &&
      !/\d{3}/.test(line)
    ) {
      continue;
    }
    const range = line.match(
      new RegExp(
        `${AMOUNT}\\s*(?:€|euros?|eur)?\\s*(?:ht)?\\s*(?:-|–|à|a|/|et)\\s*${AMOUNT}`,
        'i',
      ),
    );
    if (range) {
      const [a, b] = [toInt(range[1]), toInt(range[2])];
      if (plausibleTjm(a) && plausibleTjm(b))
        return { min: Math.min(a, b), max: Math.max(a, b) };
    }
    const single = line.match(new RegExp(AMOUNT, 'i'));
    if (single) {
      const n = toInt(single[1]);
      if (plausibleTjm(n)) {
        if (/max|jusqu|plafond|budget/i.test(line))
          return { min: null, max: n };
        if (/min|à partir|a partir|from/i.test(line))
          return { min: n, max: null };
        return { min: n, max: n };
      }
    }
  }
  return { min: null, max: null };
}

/** Télétravail : texte affiché et, si possible, nombre de jours par semaine. */
export function extractRemote(text: string): {
  remote: string | null;
  days: number | null;
} {
  const label = labelled(
    text,
    't[ée]l[ée]travail|remote|rythme(?: de)?(?: t[ée]l[ée]travail)?|tt|mode de travail|organisation',
  );
  const f = fold(text);
  let days: number | null = null;
  const remoteWord = '(?:teletravail\\w*|tt|remote)';
  const m1 = f.match(
    new RegExp(
      `(\\d)\\s*(?:j|jours?|days?)\\s*(?:par semaine|/\\s*sem\\w*|/s)?\\s*(?:de|en)?\\s*${remoteWord}`,
    ),
  );
  const m2 = f.match(
    new RegExp(
      `${remoteWord}\\s*[:\\-]?\\s*(?:jusqu\\W?a\\s*|up to\\s*|max(?:imum)?\\s*)?(?:de\\s*)?(\\d)\\s*(?:j\\b|jours?|days?|/5)`,
    ),
  );
  const m3 = f.match(
    /(\d)\s*(?:j|jours?|days?)\s*(?:par semaine\s*|\/\s*sem\w*\s*)?(?:sur site|en presentiel|de presentiel|presentiel|sur place|onsite|on site)/,
  );
  if (
    /full\s*remote|100\s*%\s*(?:teletravail|remote|tt)|full\s*tt|totalement a distance/.test(
      f,
    )
  )
    days = 5;
  else if (m1) days = Number(m1[1]);
  else if (m2) days = Number(m2[1]);
  else if (m3) days = 5 - Number(m3[1]);
  else if (
    /100\s*%\s*(?:sur site|presentiel)|pas de (?:teletravail|tt|remote)|sans teletravail/.test(
      f,
    )
  )
    days = 0;
  if (days !== null && (days < 0 || days > 5)) days = null;

  let remote = label;
  if (!remote) {
    const phrase = text.match(
      /(full remote|t[ée]l[ée]travail (?:partiel|possible|total|occasionnel)|hybride|\d\s*(?:j|jours?)\s*(?:de\s*)?(?:t[ée]l[ée]travail|tt|remote)(?:\s*(?:par|\/)\s*sem\w*)?)/i,
    );
    remote = tidy(phrase?.[1]);
  }
  return { remote, days };
}

function extractLocation(text: string): string | null {
  const label = labelled(
    text,
    'lieu|localisation|location|ville|site|lieu de (?:la )?mission|bas[ée]e?\\s*(?:à|a)?|o[uù]',
  );
  if (label) return label.replace(/\s*\(\s*\d{2,5}\s*\)$/, '').slice(0, 100);
  const f = fold(text);
  let best: { place: string; at: number } | null = null;
  for (const place of PLACES) {
    const m = wordRe(place).exec(f);
    if (m && (!best || m.index < best.at)) best = { place, at: m.index };
  }
  return best?.place ?? null;
}

function extractDuration(text: string): string | null {
  const label = labelled(text, 'dur[ée]e(?: de la mission)?|duration');
  if (label) return label.slice(0, 100);
  const re =
    /(\d+\s*(?:à|-)?\s*\d*\s*(mois|ans?|années?|semaines?)(?:\s*(?:renouvelables?|\+|minimum))?)/gi;
  for (const line of text.split('\n')) {
    for (const m of line.matchAll(re)) {
      const before = fold(line.slice(Math.max(0, m.index - 30), m.index));
      const after = fold(
        line.slice(m.index + m[0].length, m.index + m[0].length + 25),
      );
      // « 7 ans d'expérience », « expérience de 5 ans » : pas une durée de mission.
      if (
        /^\s*(minimum\s*)?(d['’]\s*)?(exp|anciennete|seniorite)/.test(after) ||
        /(experience|exp\.?|anciennete)\s*(de|d['’]au moins|minimum|:)?\s*(\+\s*de\s*|plus de\s*)?$/.test(
          before,
        )
      ) {
        continue;
      }
      // En années, seulement si la phrase parle de la mission ou du contrat.
      const years = !/mois|semaine/i.test(m[2]);
      if (
        years &&
        !/mission|contrat|duree|renouvel|engagement|projet/.test(fold(line))
      ) {
        continue;
      }
      return tidy(m[1]);
    }
  }
  if (/longue dur[ée]e|long terme|long[- ]term/i.test(text))
    return 'Longue durée';
  return null;
}

function extractStart(text: string): string | null {
  const label = labelled(
    text,
    'd[ée]marrage|d[ée]but|start|date de d[ée]but|disponibilit[ée]',
  );
  if (label) return label.slice(0, 60);
  const m = text.match(
    /(?:d[ée]marrage|d[ée]but|start)\s*:?\s*(asap|imm[ée]diat|d[èe]s que possible|(?:d[ée]but|mi|fin)?[\s-]*(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)(?:\s*\d{4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i,
  );
  return tidy(m?.[1]);
}

function extractContract(text: string): ContractKind | null {
  const f = fold(text);
  if (/freelance|free-lance|independant|\btjm\b|\bsasu\b/.test(f))
    return 'Freelance';
  if (/portage/.test(f)) return 'Portage salarial';
  if (/\bcdi\b/.test(f)) return 'CDI';
  if (/\bcdd\b/.test(f)) return 'CDD';
  return null;
}

/** Intitulé : « Poste : … », « recherche un(e) … », titre entre crochets ou première ligne. */
function extractTitle(text: string): string | null {
  const label = labelled(
    text,
    'poste|intitul[ée](?: du poste)?|r[ôo]le|profil(?: recherch[ée])?|job|mission',
  );
  if (label && !/^(nouvelle|freelance|à pourvoir|a pourvoir)\b/i.test(label))
    return label.slice(0, 120);
  const m = text.match(
    /(?:recherche|recherchons|cherche|cherchons|recrute|recrutons|looking for)\s+(?:actuellement\s+)?(?:un\(e\)|une?|d'une?|d'un\(e\)|des|an?)\s+(.+?)(?=\s+(?:motiv|pour|afin|qui|capable|exp[ée]riment|confirm[ée]|senior|h\/f|f\/h)\b|\s*[(,.!:\n]|$)/i,
  );
  if (m) {
    // « Tech Lead Angular (H/F) » → « Tech Lead Angular ».
    return tidy(m[1].replace(/\s*\(?[hf]\s*\/\s*[hf]\)?/i, ''));
  }
  return null;
}

function extractTechs(text: string, known: string[]): string[] {
  const f = fold(text);
  const found = new Map<string, string>();
  const add = (name: string) => {
    const key = fold(name);
    if (!found.has(key)) found.set(key, name);
  };
  for (const [name, variants] of Object.entries(TECHS)) {
    if (variants.some((v) => wordRe(v).test(f))) add(name);
  }
  // AngularJS contient « angular » : pas de faux Angular si seul AngularJS est cité.
  if (found.has('angularjs') && !/\bangular(?!js)\b/i.test(text))
    found.delete('angular');
  for (const tag of known) if (tag.trim() && wordRe(tag).test(f)) add(tag);
  // Liste étiquetée : « 🧰 Skills : Product Ownership, Relation client ».
  const listed = labelled(
    text,
    'skills|stack(?: technique)?|comp[ée]tences(?: techniques)?|technos?|technologies|environnement(?: technique)?|outils',
  );
  for (const item of listed?.split(/\s*[,;/•|]\s*|\s+et\s+/) ?? []) {
    const name = tidy(item, 40);
    if (name && name.length >= 2) add(name);
  }
  return [...found.values()].slice(0, 20);
}

/** Société de l'auteur : « Recruteuse IT chez Acme », « Talent @Acme », page entreprise. */
function extractIntermediary(post: PostForExtraction): string | null {
  if (post.authorUrl?.includes('/company/')) return tidy(post.author, 100);
  const m = post.authorTitle?.match(
    /(?:\bchez|@|\bat|\bpour)\s+([^|,•\-–/(]+)/i,
  );
  return tidy(m?.[1], 100);
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/;

export function extractRules(
  post: PostForExtraction,
  knownTags: string[] = [],
): Extraction {
  const text = post.text;
  const tjm = extractTjm(text);
  const remote = extractRemote(text);
  const email = text.match(EMAIL)?.[0] ?? null;
  return {
    title: extractTitle(text),
    contractType: extractContract(text),
    location: extractLocation(text),
    tjmMin: tjm.min,
    tjmMax: tjm.max,
    remoteDays: remote.days,
    remote: remote.remote,
    duration: extractDuration(text),
    start: extractStart(text),
    techs: extractTechs(text, knownTags),
    intermediary: extractIntermediary(post),
    client: null,
    contactName: post.authorUrl?.includes('/company/')
      ? null
      : tidy(post.author, 200),
    contactTitle: post.authorUrl?.includes('/company/')
      ? null
      : tidy(post.authorTitle, 200),
    contactEmail: email,
    contactPhone: text.match(PHONE)?.[0]?.replace(/[\s.-]/g, ' ') ?? null,
    contactLinkedin: post.authorUrl?.includes('/in/') ? post.authorUrl : null,
  };
}

/** Valeur renvoyée par Claude, contrôlée : type, bornes, longueur. */
function checked(key: keyof Extraction, value: unknown): unknown {
  switch (key) {
    case 'tjmMin':
    case 'tjmMax':
      return Number.isInteger(value) && plausibleTjm(value as number)
        ? value
        : null;
    case 'salaryMin':
    case 'salaryMax':
      return Number.isInteger(value) &&
        (value as number) >= 10000 &&
        (value as number) <= 500000
        ? value
        : null;
    case 'remoteDays':
      return Number.isInteger(value) &&
        (value as number) >= 0 &&
        (value as number) <= 5
        ? value
        : null;
    case 'contractType':
      return ['Freelance', 'Portage salarial', 'CDI', 'CDD'].includes(
        value as string,
      )
        ? value
        : null;
    case 'techs':
      return Array.isArray(value)
        ? value
            .filter((t): t is string => typeof t === 'string' && !!t.trim())
            .map((t) => t.trim().slice(0, 50))
        : null;
    default:
      return typeof value === 'string' ? tidy(value, 200) : null;
  }
}

/** Complète les règles avec Claude : ses valeurs priment, sauf quand il n'a rien trouvé. */
export function mergeExtraction(
  rules: Extraction,
  ai: Partial<Extraction>,
): Extraction {
  const merged = { ...rules };
  for (const [key, raw] of Object.entries(ai) as [
    keyof Extraction,
    unknown,
  ][]) {
    if (!(key in rules) && key !== 'salaryMin' && key !== 'salaryMax') continue;
    const value = checked(key, raw);
    if (value === null || value === undefined || value === '') continue;
    if (key === 'techs') {
      const techs = new Map<string, string>();
      for (const t of [...(value as string[]), ...rules.techs]) {
        if (!techs.has(fold(t))) techs.set(fold(t), t);
      }
      merged.techs = [...techs.values()].slice(0, 20);
    } else {
      (merged as Record<string, unknown>)[key] = value;
    }
  }
  return merged;
}

/**
 * Technos que l'offre cite seulement comme optionnelles ou en exemple (« Python is a
 * plus », « e.g. React ») : absentes de l'intitulé, présentes dans le texte, mais
 * jamais exigées (findRequiredWord). Une techno introuvable telle quelle dans le texte
 * (nommée autrement par Claude) est comptée exigée.
 */
export function optionalTechs(
  techs: string[],
  title: string | null | undefined,
  text: string,
): string[] {
  return techs.filter(
    (t) =>
      !findWord(title ?? '', [t]) &&
      findWord(text, [t]) &&
      !findRequiredWord(text, [t]),
  );
}
