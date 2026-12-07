/* oxlint-disable no-unused-vars -- globales utilisées par les autres scripts (pas de modules) */
/*
 * Code partagé, chargé en premier par le script de contenu, le service worker et la
 * page d'options (scripts classiques, sans import) : types, réglages, repérage.
 */

/** Post envoyé à l'API (POST /api/captures). */
interface CapturedPost {
  source: string
  externalId: string
  url: string
  author: string | null
  authorTitle: string | null
  authorUrl: string | null
  text: string
  keywords: string[]
  /** Ajouté avec le bouton (et pas seulement repéré au défilement). */
  starred: boolean
}

interface ExtensionSettings {
  /** Adresse du site Job Search (l'API est sous /api). */
  apiUrl: string
  /** Jeton d'accès créé dans Paramètres → Extension navigateur. */
  token: string
  /** Mots qui signalent une mission (freelance, TJM…). */
  signals: string[]
  /** Technos ou postes recherchés. */
  techs: string[]
  /** true : un mot de chaque liste est exigé ; false : un seul suffit. */
  requireBoth: boolean
  /** Envoyer d'office les posts repérés (sinon, seulement les surligner). */
  autoSend: boolean
}

type ExtensionMessage =
  | { type: 'capture'; posts: CapturedPost[]; immediate?: boolean }
  | { type: 'test' }

/** Piste créée (ou non) pour un post ajouté avec le bouton. */
interface PromoteResult {
  externalId: string
  opportunityId: number | null
  error: string | null
}

type ExtensionResponse =
  | {
      ok: true
      created?: number
      updated?: number
      promoted?: PromoteResult[]
      email?: string
    }
  | { ok: false; error: string }

const DEFAULT_SETTINGS: ExtensionSettings = {
  apiUrl: 'https://jobs.arnaudpourbaix.fr',
  token: '',
  signals: [
    'mission',
    'freelance',
    'free-lance',
    'indépendant',
    'tjm',
    'portage',
    'régie',
    'consultant',
  ],
  techs: [
    'angular',
    'nestjs',
    'node.js',
    'nodejs',
    'typescript',
    'tech lead',
    'lead dev',
    'lead développeur',
  ],
  requireBoth: true,
  autoSend: true,
}

/** Texte comparable : minuscules, sans accents, espaces normalisés. */
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/** Mot ou expression entière : « tjm » ne trouve pas « tjms », « node.js » reste littéral. */
function keywordPattern(keyword: string): RegExp {
  const escaped = normalizeText(keyword.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u')
}

/**
 * Mots-clés trouvés dans le texte, ou null si le post ne correspond pas aux réglages
 * (un signal de mission et une techno, ou l'un des deux selon requireBoth).
 */
function matchKeywords(
  text: string,
  settings: Pick<ExtensionSettings, 'signals' | 'techs' | 'requireBoth'>,
): string[] | null {
  const normalized = normalizeText(text)
  const found = (list: string[]) =>
    list.filter((k) => k.trim() && keywordPattern(k).test(normalized))
  const signals = found(settings.signals)
  const techs = found(settings.techs)
  const matches = settings.requireBoth
    ? signals.length > 0 && techs.length > 0
    : signals.length + techs.length > 0
  return matches ? [...signals, ...techs] : null
}

async function loadSettings(): Promise<ExtensionSettings> {
  const stored = (await chrome.storage.sync.get('settings')) as {
    settings?: Partial<ExtensionSettings>
  }
  return { ...DEFAULT_SETTINGS, ...stored.settings }
}

async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chrome.storage.sync.set({ settings })
}

/** Adresse du site sans « / » final. */
const siteUrl = (s: Pick<ExtensionSettings, 'apiUrl'>) => s.apiUrl.replace(/\/+$/, '')
