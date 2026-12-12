/**
 * Calculs des finances (EURL à l'IS, gérant majoritaire) : fonctions pures, sans base.
 * Montants en euros, non arrondis sauf l'impôt (à l'euro, comme l'avis d'imposition).
 */
import type { CafValue, TaxValue } from './parameters.js';

const DAY_MS = 86_400_000;
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const key = (d: Date) => d.toISOString().slice(0, 10);

/** Dimanche de Pâques (algorithme de Meeus / Jones / Butcher). */
export function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

/**
 * Jours fériés chômés en métropole (hors Alsace-Moselle), au format YYYY-MM-DD, avec
 * leur nom. Le lundi de Pentecôte n'y est pas : en freelance, la journée de solidarité
 * ne s'applique pas, c'est un jour ouvré (travaillé si le client travaille, sinon congé
 * à saisir).
 */
export function frenchHolidays(year: number): Map<string, string> {
  const e = easter(year).getTime();
  const after = (days: number) => key(new Date(e + days * DAY_MS));
  return new Map([
    [key(utc(year, 1, 1)), 'Jour de l’an'],
    [after(1), 'Lundi de Pâques'],
    [key(utc(year, 5, 1)), 'Fête du Travail'],
    [key(utc(year, 5, 8)), 'Victoire 1945'],
    [after(39), 'Ascension'],
    [key(utc(year, 7, 14)), 'Fête nationale'],
    [key(utc(year, 8, 15)), 'Assomption'],
    [key(utc(year, 11, 1)), 'Toussaint'],
    [key(utc(year, 11, 11)), 'Armistice'],
    [key(utc(year, 12, 25)), 'Noël'],
  ]);
}

export const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;

/** Partage de la marge : tout est versé en rémunération, cotisations comprises. */
export function remuneration(revenue: number, charges: number, socialRate: number) {
  const margin = revenue - charges;
  const net = margin > 0 ? margin / (1 + socialRate) : 0;
  return { margin, net, contributions: margin > 0 ? margin - net : 0 };
}

/** Abattement forfaitaire de 10 % d'un revenu, borné, sans dépasser le revenu. */
export function allowanceOf(income: number, a: TaxValue['allowance']) {
  if (income <= 0) return 0;
  // Arrondi à l'euro, comme sur l'avis d'impôt.
  return Math.round(Math.min(income, Math.max(a.min, Math.min(a.max, income * a.rate))));
}

/** Impôt d'un revenu imposable réparti sur n parts (barème progressif). */
function taxForParts(taxable: number, parts: number, brackets: TaxValue['brackets']) {
  const perPart = taxable / parts;
  let tax = 0;
  brackets.forEach((b, i) => {
    const upper = brackets[i + 1]?.from ?? Infinity;
    if (perPart > b.from) tax += (Math.min(perPart, upper) - b.from) * b.rate;
  });
  return tax * parts;
}

export type IncomeTax = {
  /** Abattement de 10 % total (déclarant et conjoint). */
  allowance: number;
  /** Revenu net imposable, après abattement et déductions (PER). */
  taxable: number;
  /** Impôt avant plafonnement du quotient familial et décote. */
  beforeCap: number;
  /** Impôt après plafonnement du quotient familial. */
  afterCap: number;
  decote: number;
  /** Impôt après décote, avant réductions et crédits. */
  beforeReductions: number;
  /** Réductions et crédits d'impôt retenus (sans rendre l'impôt négatif). */
  reductions: number;
  /** Impôt dû, à l'euro. */
  tax: number;
};

/**
 * Impôt sur le revenu du foyer : abattement de 10 % par salaire (pas sur un
 * bénéfice d'entreprise individuelle, passé dans freeIncomes), déduction PER,
 * barème par part, plafonnement du quotient familial, décote, puis réductions.
 */
export function incomeTax(
  t: TaxValue,
  h: {
    couple: boolean;
    parts: number;
    incomes: number[];
    freeIncomes?: number[];
    perDeduction: number;
    reductions?: number;
  },
): IncomeTax {
  const allowance = h.incomes.reduce((s, i) => s + allowanceOf(i, t.allowance), 0);
  const gross = [...h.incomes, ...(h.freeIncomes ?? [])].reduce((s, i) => s + Math.max(0, i), 0);
  const taxable = Math.max(0, gross - allowance - h.perDeduction);
  const baseParts = h.couple ? 2 : 1;
  const parts = Math.max(baseParts, h.parts);
  const beforeCap = taxForParts(taxable, parts, t.brackets);
  const extraHalfParts = (parts - baseParts) * 2;
  const afterCap = Math.max(
    beforeCap,
    taxForParts(taxable, baseParts, t.brackets) - t.halfPartCap * extraHalfParts,
  );
  const d = h.couple ? t.decote.couple : t.decote.single;
  const decote = Math.min(afterCap, Math.max(0, d - t.decote.rate * afterCap));
  const beforeReductions = Math.round(afterCap - decote);
  const reductions = Math.min(beforeReductions, Math.max(0, h.reductions ?? 0));
  return {
    allowance,
    taxable,
    beforeCap,
    afterCap,
    decote,
    beforeReductions,
    reductions,
    tax: beforeReductions - reductions,
  };
}

/**
 * Ressources retenues par la CAF (revenu net catégoriel du foyer) : salaires après
 * l'abattement de 10 %, bénéfices d'entreprise individuelle tels quels (freeIncomes),
 * sans la déduction PER.
 */
export function cafResources(incomes: number[], a: TaxValue['allowance'], freeIncomes: number[] = []) {
  return (
    incomes.reduce((s, i) => s + Math.max(0, i) - allowanceOf(i, a), 0) +
    freeIncomes.reduce((s, i) => s + Math.max(0, i), 0)
  );
}

/** Plafonds pour un nombre d'enfants ; null sans allocations familiales (moins de 2 enfants). */
export function cafCeilings(c: CafValue, children: number) {
  if (children < 2) return null;
  const extra = (children - 2) * c.perExtraChild;
  return { tier1: c.tier1 + extra, tier2: c.tier2 + extra };
}

/**
 * Allocations familiales mensuelles pour des ressources : taux plein jusqu'au
 * premier plafond, moitié jusqu'au second, quart au-delà. Juste au-dessus d'un
 * plafond, le complément dégressif lisse la baisse : le foyer touche le montant
 * du palier précédent diminué d'un douzième du dépassement, sans descendre sous
 * celui de son palier.
 */
export function cafMonthly(full: number, resources: number, c: { tier1: number; tier2: number }) {
  const levels = [full, full / 2, full / 4];
  const tier = resources <= c.tier1 ? 0 : resources <= c.tier2 ? 1 : 2;
  if (tier === 0) return { tier, monthly: full, supplement: 0 };
  const excess = resources - (tier === 1 ? c.tier1 : c.tier2);
  const monthly = Math.max(levels[tier], levels[tier - 1] - excess / 12);
  return { tier, monthly, supplement: monthly - levels[tier] };
}

/**
 * Chiffre d'affaires annuel maximal pour que les ressources CAF du foyer restent
 * sous le plafond (recherche par dichotomie sur la rémunération du gérant).
 */
export function maxRevenueUnder(
  ceiling: number,
  o: {
    charges: number;
    socialRate: number;
    partnerIncome: number;
    allowance: TaxValue['allowance'];
  },
) {
  const resources = (net: number) => cafResources([net, o.partnerIncome], o.allowance);
  if (resources(0) > ceiling) return o.charges;
  let lo = 0;
  let hi = 10_000_000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (resources(mid) <= ceiling) lo = mid;
    else hi = mid;
  }
  return lo * (1 + o.socialRate) + o.charges;
}
