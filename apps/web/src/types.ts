/** Nature d'une étape : pilote la clôture des pistes et les statistiques. */
export type StageKind = 'OPEN' | 'ADVANCED' | 'WON' | 'LOST'

/** Étape du pipeline, configurable dans les paramètres. */
export type Stage = { id: number; label: string; color: string; kind: StageKind }

export type Ref = { id: number; name: string }

/** Intermédiaire d'une piste, avec son type (porté par l'entreprise). */
export type IntermediaryRef = Ref & { intermediaryType: string | null }

/** Contact du carnet, tel qu'affiché sur une piste ou un échange. */
export type ContactRef = {
  id: number
  /** null tant qu'on n'a que ses coordonnées (affichage : contactName). */
  name: string | null
  /** Fonction : recruteur, RH, lead dev… */
  title: string | null
  email: string | null
  phone: string | null
  /** Entreprise du contact (intermédiaire ou client). */
  company: Ref | null
}

/** Fiche du carnet de contacts. */
export type Contact = ContactRef & {
  linkedin: string | null
  notes: string | null
  /** Pistes où il intervient (toutes campagnes). */
  opportunities: {
    id: number
    reference: string | null
    title: string | null
    stage: Stage
    company: Ref | null
    intermediary: Ref | null
    campaign: Ref
  }[]
  interactionCount: number
  interviewCount: number
  lastInteractionAt: Day | null
}

/** Entreprise : client ou intermédiaire, avec ses contacts et ses pistes. */
export type Company = Ref & {
  /** Adresse ; préremplit le lieu des pistes chez cette entreprise. */
  address: string | null
  /** ESN, cabinet de recrutement… ; null pour un client final. */
  intermediaryType: string | null
  notes: string | null
  contacts: Omit<ContactRef, 'company'>[]
  /** Pistes où elle est le client (CLIENT) ou l'intermédiaire (INTERMEDIARY). */
  opportunities: (Contact['opportunities'][number] & { role: 'CLIENT' | 'INTERMEDIARY' })[]
}

export type CompanyInput = Pick<Company, 'name' | 'address' | 'intermediaryType' | 'notes'>

/** Corps envoyé pour créer / modifier un contact (null = effacer). */
export type ContactInput = {
  name: string | null
  title: string | null
  companyId: number | null
  email: string | null
  phone: string | null
  linkedin: string | null
  notes: string | null
}

/** Dates « jour » au format YYYY-MM-DD. */
export type Day = string

/** Statut d'un tour du processus de recrutement. */
export type InterviewStatus = 'PLANNED' | 'DONE' | 'PASSED' | 'FAILED'

/** Tour du processus de recrutement (échange client, entretien RH, test…). */
export type InterviewRound = {
  id: number
  type: string
  /** Précision, ex. « anglais ». */
  label: string | null
  /** null = à planifier. */
  date: Day | null
  /** « HH:MM » */
  time: string | null
  status: InterviewStatus
  notes: string | null
  /** Interlocuteurs (carnet). */
  contacts: ContactRef[]
}

/** Où en est le processus : statut de chaque tour et tour en cours. */
export type InterviewProgress = {
  total: number
  passed: number
  failed: boolean
  steps: InterviewStatus[]
  /** Premier tour ni validé ni refusé. */
  current: Omit<InterviewRound, 'id' | 'notes'> | null
}

export type NextAction = { id: number; label: string; dueDate: Day | null }

export type OpportunitySummary = {
  id: number
  /** Référence de l'annonce (facultative). */
  reference: string | null
  title: string | null
  stage: Stage
  platform: string | null
  contractType: string | null
  location: string | null
  /** Trajet en transports en commun depuis l'adresse de départ, en minutes (null : inconnu). */
  transitMinutes: number | null
  /** Adresse de l'entreprise, quand c'est elle la destination du trajet (sinon le lieu). */
  transitTo: string | null
  remoteDays: number | null
  salaryMin: number | null
  salaryMax: number | null
  tjmMin: number | null
  tjmMax: number | null
  /** Entreprise où l'on travaillerait (null si encore inconnue). */
  company: Ref | null
  /** Intermédiaire éventuel : apporteur d'affaires, portage, cabinet de recrutement… */
  intermediary: IntermediaryRef | null
  /** Interlocuteurs, choisis dans le carnet. */
  contacts: ContactRef[]
  tags: string[]
  firstContactAt: Day | null
  lastContactAt: Day | null
  /** Dernière réponse obtenue (échange répondu ou entretien ayant eu lieu). */
  lastReplyAt: Day | null
  /** Prochain entretien prévu (aujourd'hui ou plus tard) : tant qu'il y en a un, pas de relance. */
  nextInterviewAt: Day | null
  nextAction: NextAction | null
  openActions: number
  /** Processus de recrutement (null : aucun tour). */
  interviews: InterviewProgress | null
  /** Campagne de recherche de la piste. */
  campaign: { id: number; name: string; endDate: Day | null }
  /** Même entreprise proposée sur plusieurs pistes de la campagne. */
  duplicateCompany: boolean
  /** Relance prévue saisie sur la piste (null : calculée, dernier contact + délai). */
  followUpAt: Day | null
  /** Sans réponse à ce jour, la candidature est considérée non retenue (null : aucun délai). */
  responseDueAt: Day | null
  /** Où en est la relance, calculée par l'API. */
  followUp: FollowUp
  updatedAt: string
}

export type Interaction = {
  id: number
  date: Day
  channel: string | null
  summary: string
  /** false : relance restée sans réponse (message laissé, mail sans retour). */
  answered: boolean
  /** Interlocuteur de l'échange. */
  contact: ContactRef | null
}

export type Action = {
  id: number
  label: string
  dueDate: Day | null
  doneAt: string | null
}

/** Changement d'étape d'une piste (libellés figés au moment du changement). */
export type StageChange = {
  id: number
  /** null : création de la piste. */
  fromLabel: string | null
  toLabel: string
  /** Fait par l'application (premier entretien, étape supprimée). */
  auto: boolean
  /** Horodatage ISO. */
  at: string
}

export type OpportunityDetail = Omit<OpportunitySummary, 'openActions' | 'interviews'> & {
  /** Historique des étapes, du plus récent au plus ancien. */
  stageChanges: StageChange[]
  interviews: InterviewRound[]
  interviewProgress: InterviewProgress | null
  duration: string | null
  url: string | null
  notes: string | null
  createdAt: string
  interactions: Interaction[]
  actions: Action[]
}

/** Corps envoyé pour créer / modifier une piste (null = effacer). */
/**
 * État de la relance d'une piste :
 * - NONE : rien à suivre (piste close, ou jamais contactée sans date prévue) ;
 * - INTERVIEW : un entretien est prévu, pas de relance ;
 * - AWAITING : réponse attendue jusqu'à `date`, pas de relance d'ici là ;
 * - NO_RESPONSE : sans réponse, clôture proposée (`reason` : délai annoncé dépassé le
 *   `date`, ou silence depuis la dernière réponse du `date` malgré les relances) ;
 * - PLANNED : relance prévue le `date` ;
 * - DUE : à relancer depuis le `date`.
 */
export type FollowUpStatus = 'NONE' | 'INTERVIEW' | 'AWAITING' | 'NO_RESPONSE' | 'PLANNED' | 'DUE'

export type FollowUp = {
  status: FollowUpStatus
  date: Day | null
  /** La date de relance a été saisie (sinon : dernier contact + délai). */
  planned: boolean
  reason: NoResponseReason | null
}

export type NoResponseReason = 'DEADLINE' | 'SILENCE'

export type OpportunityInput = {
  reference: string | null
  title: string | null
  /** Absent à la création : première étape du pipeline. */
  stageId?: number
  campaignId: number
  platform: string | null
  contractType: string | null
  location: string | null
  remoteDays: number | null
  duration: string | null
  salaryMin: number | null
  salaryMax: number | null
  tjmMin: number | null
  tjmMax: number | null
  url: string | null
  notes: string | null
  companyId: number | null
  intermediaryId: number | null
  /** Liste complète des contacts de la piste (identifiants du carnet). */
  contactIds: number[]
  tags: string[]
  /** Relance prévue ; null = calculée ; absent = inchangée. */
  followUpAt?: Day | null
  /** Date au-delà de laquelle, sans réponse, la candidature est non retenue ; absent = inchangée. */
  responseDueAt?: Day | null
}

export type RefLists = {
  PLATFORM: string[]
  CONTRACT_TYPE: string[]
  CHANNEL: string[]
  INTERMEDIARY_TYPE: string[]
  INTERVIEW_TYPE: string[]
}
