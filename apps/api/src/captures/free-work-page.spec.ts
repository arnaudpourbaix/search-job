import {
  companyFromTitle,
  decodeEntities,
  htmlToText,
  parseFreeWorkPage,
} from './free-work-page.js';

describe('companyFromTitle', () => {
  it.each([
    [
      "YGL consulting — Offre d'emploi Développeur Node.JS / Nest.JS / Angular / RabbiMQ Paris (75) | Free-work",
      'YGL consulting',
    ],
    [
      'Come Together — Mission freelance Product Owner Relation Client (H/F) Lille | Free-work',
      'Come Together',
    ],
    ['Trouvez votre prochaine mission | Free-work', null],
  ])('%s', (title, company) => {
    expect(companyFromTitle(title)).toBe(company);
  });
});

describe('htmlToText', () => {
  it('garde un bloc par ligne et décode les entités', () => {
    expect(
      htmlToText(
        '<div><h1>Dév&#233;loppeur</h1><p>TJM&nbsp;: 400 &amp; plus<br>Paris</p><script>x()</script></div>',
      ),
    ).toBe('Dévéloppeur\nTJM : 400 & plus\nParis');
    expect(decodeEntities('l&rsquo;offre &#x2014; &euro;')).toBe('l’offre — €');
  });
});

describe('parseFreeWorkPage', () => {
  // Page reconstituée d'après une vraie offre (structure HTML simplifiée).
  const html = `<!doctype html><html><head>
<title>YGL consulting — Offre d'emploi Développeur Node.JS / Nest.JS / Angular / RabbiMQ Paris (75) | Free-work</title>
<meta name="description" content="Au sein de l&#39; équipe de développement, vous serez amené à travailler de manière autonome ou en équipe sur divers projets.">
</head><body>
<header><nav>Missions freelance</nav></header>
<main>
<h1>Développeur Node.JS / Nest.JS / Angular / RabbiMQ</h1>
<div><span>YGL consulting</span></div>
<ul>
<li>Freelance</li><li>Paris, Île-de-France</li>
<li>Télétravail partiel</li><li>12 mois renouvelables</li>
<li>Démarrage : Dès que possible</li><li>5 à 10 ans d'expérience</li>
</ul>
<h2>Description du poste</h2>
<p>Au sein de l'équipe de développement, vous travaillerez sur divers projets.</p>
<p>Environnement : Angular, NestJS, Node.js, RabbitMQ, PostgreSQL, Kubernetes, GraphQL</p>
</main>
<section><h2>Découvrir YGL consulting</h2><p>ESN de 20 à 99 salariés, Saint-Denis</p></section>
<footer>Ressources</footer>
</body></html>`;

  it('lit la société, le télétravail, la durée, le démarrage et les compétences', () => {
    const page = parseFreeWorkPage(html);
    expect(page.extraction).toMatchObject({
      intermediary: 'YGL consulting',
      remote: 'Télétravail partiel',
      duration: '12 mois renouvelables',
      start: 'Dès que possible',
    });
    expect(page.extraction.techs).toEqual(
      expect.arrayContaining([
        'Angular',
        'NestJS',
        'Node.js',
        'PostgreSQL',
        'Kubernetes',
        'GraphQL',
      ]),
    );
    // La présentation de la société et le pied de page sont exclus du texte.
    expect(page.description).toContain('divers projets');
    expect(page.description).not.toContain('Saint-Denis');
    expect(page.description).not.toContain('Ressources');
  });

  it('préfère les données structurées JobPosting quand elles existent', () => {
    const page = parseFreeWorkPage(
      `<html><head><title>Sans titre</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Lead dev","hiringOrganization":{"@type":"Organization","name":"Acme"},"description":"<p>Mission React</p>"}</script>
</head><body></body></html>`,
    );
    expect(page.extraction.intermediary).toBe('Acme');
    expect(page.description).toBe('Mission React');
  });
});
