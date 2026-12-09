import {
  findRequiredWord,
  findWord,
  extractRemote,
  extractRules,
  extractTjm,
  isIncomplete,
  mergeExtraction,
  optionalTechs,
  withoutWords,
} from './extraction.js';

const post = (
  text: string,
  extra: Partial<Parameters<typeof extractRules>[0]> = {},
) =>
  extractRules({
    text,
    author: 'Julie Martin',
    authorTitle: 'Recruteuse IT chez Acme Conseil',
    authorUrl: 'https://www.linkedin.com/in/julie-martin/',
    ...extra,
  });

describe('extractRules', () => {
  it('lit un post structuré avec des étiquettes', () => {
    const e = extractRules({
      text: `📢 [Nouvelle mission / job à pourvoir]
Bonjour à tous !
Je suis à la recherche d'un(e) Product Owner Relation Client motivé(e) et prêt(e) à relever de nouveaux défis.

📝 Contrat : Freelance, Intercontrat
📍 Lieu : Lille
⏱️ Rythme télétravail : Télétravail partiel
🧰 Skills : Product Ownership, Relation client

#job #mission #freelance`,
      author: 'Sandrine Presse De Nève',
      authorTitle:
        'Directrice Exécutive Come Together/Co-fondatrice Feelgood Portage/Membre du conseil',
      authorUrl: 'https://www.linkedin.com/in/sandrinedenevepresse/',
    });
    expect(e).toMatchObject({
      title: 'Product Owner Relation Client',
      contractType: 'Freelance',
      location: 'Lille',
      remote: 'Télétravail partiel',
      remoteDays: null,
      tjmMin: null,
      contactName: 'Sandrine Presse De Nève',
      contactLinkedin: 'https://www.linkedin.com/in/sandrinedenevepresse/',
    });
    expect(e.techs).toEqual(['Product Ownership', 'Relation client']);
    // Société de l'auteur non déductible du titre : Claude complètera.
    expect(e.intermediary).toBeNull();
    expect(isIncomplete(e)).toBe(true);
  });

  it('lit un post en prose', () => {
    const e = post(
      `Nous recherchons un Tech Lead Angular / NestJS confirmé pour un grand compte bancaire à La Défense.
Démarrage ASAP, 12 mois renouvelables, 2 jours de télétravail par semaine.
TJM : 600-700 € HT. Contact : julie.martin@acme.fr ou 06 12 34 56 78`,
    );
    expect(e).toMatchObject({
      title: 'Tech Lead Angular / NestJS confirmé',
      location: 'La Défense',
      tjmMin: 600,
      tjmMax: 700,
      remoteDays: 2,
      duration: '12 mois renouvelables',
      start: 'ASAP',
      intermediary: 'Acme Conseil',
      contactEmail: 'julie.martin@acme.fr',
      contactPhone: '06 12 34 56 78',
      contractType: 'Freelance',
    });
    expect(e.techs).toEqual(expect.arrayContaining(['Angular', 'NestJS']));
    expect(isIncomplete(e)).toBe(false);
  });

  it('prend la page entreprise comme intermédiaire, sans contact', () => {
    const e = post('Mission React à Lyon', {
      author: 'Acme Conseil',
      authorTitle: '12 000 abonnés',
      authorUrl: 'https://www.linkedin.com/company/acme-conseil/',
    });
    expect(e.intermediary).toBe('Acme Conseil');
    expect(e.contactName).toBeNull();
    expect(e.location).toBe('Lyon');
  });

  it('distingue AngularJS et Angular', () => {
    expect(post('Maintenance AngularJS').techs).toEqual(['AngularJS']);
    expect(post('Migration AngularJS vers Angular 19').techs).toEqual(
      expect.arrayContaining(['AngularJS', 'Angular']),
    );
  });

  it('reconnaît les technos du carnet de tags', () => {
    const e = extractRules(
      {
        text: 'Mission Workato et Mulesoft',
        author: null,
        authorTitle: null,
        authorUrl: null,
      },
      ['Workato'],
    );
    expect(e.techs).toEqual(['Workato']);
  });
});

describe('extractTjm', () => {
  it.each([
    ['TJM : 550-650 €', 550, 650],
    ['TJM 650€', 650, 650],
    ['Tarif : 500 à 600 euros HT / jour', 500, 600],
    ['600 € HT/jour', 600, 600],
    ['TJM max 700', null, 700],
    ['TJM : 1 000 €', 1000, 1000],
    ['TJM : selon profil', null, null],
    ['Salaire 55k€ annuel', null, null],
    ['Équipe de 600 personnes', null, null],
  ])('%s', (text, min, max) => {
    expect(extractTjm(text)).toEqual({ min, max });
  });
});

describe('durée', () => {
  it.each([
    ['Minimum 7 ans d’expérience sur des environnements Télécom / ToIP.', null],
    ['Expérience de 5 ans minimum. Mission de 6 mois.', '6 mois'],
    ['Bac+5, 3 ans en ESN, démarrage ASAP', null],
    ['Mission longue : 3 ans renouvelables', '3 ans renouvelables'],
    ['12 mois renouvelables', '12 mois renouvelables'],
    ['Projet sur 2 ans', '2 ans'],
    ['Durée : 6 mois', '6 mois'],
    ['Mission longue durée', 'Longue durée'],
  ])('%s', (text, duration) => {
    expect(post(text).duration).toBe(duration);
  });
});

describe('extractRemote', () => {
  it.each([
    ['2 jours de télétravail par semaine', 2],
    ['Télétravail : 3j/semaine', 3],
    ['Full remote possible', 5],
    ['3 jours sur site par semaine', 2],
    ['100% présentiel', 0],
    ['Hybride', null],
    [
      'Un accord télétravail pour télétravailler jusqu’à 2 jours par semaine selon vos missions.',
      2,
    ],
    ["Télétravail jusqu'à 3 jours", 3],
    ['Remote up to 2 days a week', 2],
  ])('%s', (text, days) => {
    expect(extractRemote(text).days).toBe(days);
  });
});

describe('mergeExtraction', () => {
  it("garde les règles quand Claude n'a rien trouvé, fusionne les technos", () => {
    const rules = post('Mission Angular à Lille, TJM 600');
    const merged = mergeExtraction(rules, {
      title: 'Développeur Angular',
      location: null,
      techs: ['angular', 'RxJS'],
    });
    expect(merged.title).toBe('Développeur Angular');
    expect(merged.location).toBe('Lille');
    expect(merged.techs).toEqual(['angular', 'RxJS']);
  });
});

describe('findWord', () => {
  const stack = 'Fullstack JS\nReact\nNode.js\nTypeScript\nMongoDB';

  it('trouve un mot entier, sans casse ni accents', () => {
    expect(findWord(stack, ['Vue', 'react'])).toBe('react');
    expect(findWord('Développeur PHP Symfony', ['developpeur php'])).toBe(
      'developpeur php',
    );
    expect(findWord('Stack : React.js, Redux', ['React'])).toBe('React');
  });

  it('ignore un mot contenu dans un autre, et les mots vides', () => {
    expect(findWord('Expérience ReactJS', ['React'])).toBeNull();
    expect(findWord('Angular, NestJS', ['Java', ' ', 'Nest'])).toBeNull();
    expect(findWord(stack, [])).toBeNull();
  });
});

describe('withoutWords', () => {
  const excluded = ['Chef de projet', 'Project Manager'];
  const kept = ['Chef de projet technique', 'Technical Project Manager'];
  const find = (text: string) => findWord(withoutWords(text, kept), excluded);

  it('écarte une expression, sauf dans une exception', () => {
    expect(find('Chef de Projet MOA')).toBe('Chef de projet');
    expect(find('Senior Project Manager')).toBe('Project Manager');
    expect(find('Chef de projet technique Java')).toBeNull();
    expect(find('Technical Project Manager')).toBeNull();
  });

  it("garde l'expression exclue présente ailleurs", () => {
    expect(
      find('Chef de projet technique, en lien avec le chef de projet métier'),
    ).toBe('Chef de projet');
  });
});

describe('findRequiredWord', () => {
  it('retient un mot exigé', () => {
    const lemlist = [
      'About You',
      'Must have',
      '8+ years in TypeScript / JavaScript (frontend + backend)',
      'Solid skills in Node.js, React, MongoDB',
    ].join('\n');
    expect(findRequiredWord(lemlist, ['React'])).toBe('React');
  });

  it('ignore une phrase qui le dit optionnel', () => {
    const skello =
      "Agnosticisme technique & adaptabilité : Tu as une solide expérience en développement. Si tu ne connais pas encore notre stack, tu as la capacité et l'envie de monter rapidement en compétences dessus. C'est un plus si tu la maîtrises déjà : Node JS / React / JS.";
    expect(findRequiredWord(skello, ['React'])).toBeNull();
    expect(
      findRequiredWord('Stack : Angular. React apprécié.', ['React', 'Vue']),
    ).toBeNull();
    expect(
      findRequiredWord('Requis : React. Vue est un plus.', ['Vue', 'React']),
    ).toBe('React');
  });

  it("ignore un mot cité en exemple parmi d'autres", () => {
    expect(
      findRequiredWord(
        'Experience using modern web technologies (e.g., TypeScript, Angular, React, and HTML/CSS).',
        ['React'],
      ),
    ).toBeNull();
    expect(
      findRequiredWord(
        'Experience using web technologies e.g. Angular or React. Node.js required.',
        ['React', 'Node.js'],
      ),
    ).toBe('Node.js');
    expect(
      findRequiredWord(
        'Hands-on experience and willingness to learn across frontend (TypeScript, React, Angular)',
        ['React'],
      ),
    ).toBeNull();
  });

  it("ignore une section optionnelle jusqu'à la suivante", () => {
    const text = [
      'Must have',
      'Angular, NestJS',
      'Nice to have:',
      'React',
      'Docker',
      'Avantages',
      'Mutuelle, React Conf offerte',
    ].join('\n');
    expect(findRequiredWord(text, ['React'])).toBe('React');
    expect(findRequiredWord(text, ['Docker'])).toBeNull();
    expect(
      findRequiredWord('Bonus\nReact\n\nKubernetes requis', ['React']),
    ).toBeNull();
  });
});

describe('optionalTechs', () => {
  it('sépare les technos exigées de celles citées comme optionnelles', () => {
    const text = [
      'Technical Requirements:',
      '5+ years building scalable software systems',
      'Strong backend experience (Python is a plus)',
      'Solid TypeScript skills',
    ].join('\n');
    expect(
      optionalTechs(
        ['TypeScript', 'Python', 'Node.js'],
        'Fullstack Engineer',
        text,
      ),
    ).toEqual(['Python']);
    // Dans l'intitulé : exigée.
    expect(optionalTechs(['Python'], 'Développeur Python', text)).toEqual([]);
  });
});
