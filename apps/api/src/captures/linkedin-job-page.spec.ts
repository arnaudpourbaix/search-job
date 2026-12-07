import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLinkedInJobPage } from './linkedin-job-page.js';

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
