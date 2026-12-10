import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  linkedInPageResult,
  parseCompensation,
  parseLinkedInJobPage,
} from './linkedin-job-page.js';

describe('parseCompensation', () => {
  it.each([
    ['60 000,00 €/an - 65 000,00 €/an', 60000, 65000],
    ['€60,000.00/yr - €65,000.00/yr', 60000, 65000],
    ['60K € par an - 65K € par an', 60000, 65000],
    ['55 000,00 €/an', 55000, 55000],
    ['4 000,00 €/mois - 5 000,00 €/mois', 48000, 60000],
  ])('%s → salaire', (text, min, max) => {
    expect(parseCompensation(text)).toMatchObject({
      salaryMin: min,
      salaryMax: max,
    });
  });

  it('un montant par jour est un TJM', () => {
    expect(parseCompensation('500,00 €/jour - 600,00 €/jour')).toMatchObject({
      tjmMin: 500,
      tjmMax: 600,
      salaryMin: null,
    });
  });

  it.each(['25,00 €/h - 30,00 €/h', '$90,000.00/yr', '60 €/an'])(
    '%s → rien',
    (text) => {
      expect(parseCompensation(text)).toBeNull();
    },
  );
});

describe('parseLinkedInJobPage', () => {
  // Vraie réponse de jobs-guest/jobs/api/jobPosting/4491573374 (déc. 2026).
  const html = readFileSync(
    join(import.meta.dirname, 'fixtures', 'linkedin-job-page.html'),
    'utf8',
  );

  it('lit intitulé, société, lieu, candidats et contrat', () => {
    const page = parseLinkedInJobPage(html)!;
    expect(page.extraction).toMatchObject({
      title: 'Lead Developer Fullstack – Dominante Front-end',
      client: 'CACD2 - Crédit Agricole Conseil & Développement Digital',
      location: 'Paris',
      contractType: 'CDI',
    });
    expect(page.applicants).toBe('68 candidats');
    expect(page.companySlug).toBe('cacd2');
    expect(page.posted).toBe('il y a 2 semaines');
  });

  it('garde la description et en tire les technos', () => {
    const page = parseLinkedInJobPage(html)!;
    expect(page.description).toMatch(/^💻 Lead Developer Fullstack/);
    expect(page.description!.length).toBeGreaterThan(500);
    expect(page.extraction.techs?.length).toBeGreaterThan(0);
  });

  it('renvoie null pour une page sans offre (connexion, vérification)', () => {
    expect(
      parseLinkedInJobPage('<html><title>Connexion</title></html>'),
    ).toBeNull();
  });

  it('lit la fourchette de salaires', () => {
    // Vraie réponse de jobs-guest/jobs/api/jobPosting/4496178123 (déc. 2026).
    const page = parseLinkedInJobPage(
      readFileSync(
        join(import.meta.dirname, 'fixtures', 'linkedin-job-page-salary.html'),
        'utf8',
      ),
    )!;
    expect(page.extraction).toMatchObject({
      title: 'TECH LEAD FULL STACK JAVA & IA',
      salaryMin: 60000,
      salaryMax: 65000,
    });
    // Pas de fourchette sur la page : rien.
    expect(parseLinkedInJobPage(html)!.extraction.salaryMin).toBeUndefined();
  });

  it('distingue « Plus de 100 candidats » du lieu', () => {
    const page = parseLinkedInJobPage(
      '<h2 class="top-card-layout__title topcard__title">Senior Software Engineer</h2>' +
        '<a class="topcard__org-name-link">QuantumBlack, AI by McKinsey</a>' +
        '<span class="topcard__flavor topcard__flavor--bullet">Paris, Île-de-France, France</span>' +
        '<figcaption class="num-applicants__caption">Plus de 100 candidats</figcaption>',
    )!;
    expect(page.extraction).toMatchObject({
      title: 'Senior Software Engineer',
      client: 'QuantumBlack, AI by McKinsey',
      location: 'Paris',
    });
    expect(page.applicants).toBe('Plus de 100 candidats');
  });
});

describe('linkedInPageResult', () => {
  const html = readFileSync(
    join(import.meta.dirname, 'fixtures', 'linkedin-job-page.html'),
    'utf8',
  );

  it('page lue, offre disparue ou refus', () => {
    expect(linkedInPageResult(200, html).status).toBe('ok');
    expect(linkedInPageResult(404, undefined)).toEqual({ status: 'gone' });
    expect(linkedInPageResult(429, undefined)).toEqual({
      status: 'blocked',
      reason: 'HTTP 429',
    });
    // Page de connexion à la place de l'offre.
    expect(
      linkedInPageResult(200, '<html><body>Sign in</body></html>'),
    ).toEqual({ status: 'blocked', reason: 'page sans offre' });
  });

  it('lit le HTML allégé par le script Gmail', () => {
    // Même allègement que lightenPage dans tools/gmail-alerts/Code.gs.
    const light = html
      .replace(/<(script|style|svg|code|head)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\s(data-[\w-]+|aria-[\w-]+|style|alt|src|srcset)="[^"]*"/gi, '')
      .replace(/\s+/g, ' ');
    expect(light.length).toBeLessThan(90000);
    const result = linkedInPageResult(200, light);
    expect(result.status).toBe('ok');
    expect(result.status === 'ok' && result.page).toEqual(
      parseLinkedInJobPage(html),
    );
  });
});
