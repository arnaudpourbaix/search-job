import { INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { AiExtractor } from '../src/captures/ai-extractor.js';
import { FreeWorkPages } from '../src/captures/free-work-page.js';
import { PrismaExceptionFilter } from '../src/common/prisma-exception.filter.js';
import { type Http, signIn } from './auth.js';
import { companyIdOf } from './company-id.js';

type Capture = {
  id: number;
  source: string;
  externalId: string;
  url: string;
  text: string;
  keywords: string[];
  starred: boolean;
  dismissedAt: string | null;
  opportunity: { id: number; title: string | null } | null;
};

let counter = 0;
/** Post LinkedIn de test, d'identifiant unique. */
const post = (extra: Record<string, unknown> = {}) => ({
  source: 'LinkedIn',
  externalId: `urn:li:activity:${Date.now()}${++counter}`,
  url: 'https://www.linkedin.com/feed/update/urn:li:activity:1/',
  author: 'Julie Martin',
  authorTitle: 'Recruteuse IT',
  authorUrl: 'https://www.linkedin.com/in/julie-martin',
  text: 'Mission freelance Tech Lead Angular / NestJS, TJM 650 €, La Défense',
  keywords: ['Angular', 'mission', 'Angular'],
  ...extra,
});

describe('Captures (e2e)', () => {
  let app: INestApplication<App>;
  let http: Http;
  let token: string;
  /** Pages Free-Work renvoyées par le faux lecteur, par adresse. */
  const pages = new Map<
    string,
    { extraction: Record<string, unknown>; description: string }
  >();

  /** Requête de l'extension : jeton, origine chrome-extension://, sans cookie. */
  const extension = (
    method: 'get' | 'post' | 'patch',
    url: string,
    t = token,
  ) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${t}`)
      .set('Origin', 'chrome-extension://abcdefghijklmnop');

  const list = async (status?: string) =>
    (
      await http()
        .get('/captures' + (status ? `?status=${status}` : ''))
        .expect(200)
    ).body as Capture[];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Pas d'appel à Claude pendant les tests : règles seules.
      .overrideProvider(AiExtractor)
      .useValue({ enabled: false, extract: () => Promise.resolve(null) })
      // Pages Free-Work simulées : pas d'appel au vrai site.
      .overrideProvider(FreeWorkPages)
      .useValue({
        fetch: (url: string) => Promise.resolve(pages.get(url) ?? null),
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(
      new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
    );
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    http = await signIn(app, 'captures');
    await http().post('/campaigns').send({ name: 'Campagne de test' });
    const created = await http()
      .post('/settings/api-tokens')
      .send({ label: 'Chrome perso' })
      .expect(201);
    token = (created.body as { token: string }).token;
  });

  afterAll(async () => {
    await app.close();
  });

  describe("jetons d'accès", () => {
    it('ne montre le jeton en clair qu’à sa création', async () => {
      expect(token).toMatch(/^sjx_/);
      const tokens = (await http().get('/settings/api-tokens').expect(200))
        .body as Record<string, unknown>[];
      expect(tokens).toHaveLength(1);
      expect(tokens[0]).toMatchObject({ label: 'Chrome perso' });
      expect(tokens[0].token).toBeUndefined();
      expect(String(tokens[0].prefix)).toBe(token.slice(0, 8));
    });

    it("identifie l'utilisateur sur /auth/me", async () => {
      const me = await extension('get', '/auth/me').expect(200);
      expect((me.body as { email: string }).email).toMatch(/^captures-/);
    });

    it('refuse un jeton inconnu', async () => {
      await extension('get', '/auth/me', 'sjx_inconnu').expect(401);
      await extension('get', '/auth/me', 'pas-un-jeton').expect(401);
    });

    it('refuse le jeton sur les routes qui ne l’acceptent pas', async () => {
      await extension('get', '/opportunities').expect(403);
      await extension('get', '/captures').expect(403);
      await extension('get', '/settings/api-tokens').expect(403);
    });

    it("n'accepte pas un jeton créé avec un jeton", async () => {
      await extension('post', '/settings/api-tokens')
        .send({ label: 'pirate' })
        .expect(403);
    });

    it('révoque un jeton', async () => {
      const created = await http()
        .post('/settings/api-tokens')
        .send({ label: 'À révoquer' })
        .expect(201);
      const { id, token: other } = created.body as {
        id: string;
        token: string;
      };
      await extension('get', '/auth/me', other).expect(200);
      await http().delete(`/settings/api-tokens/${id}`).expect(204);
      await extension('get', '/auth/me', other).expect(401);
      await http().delete(`/settings/api-tokens/${id}`).expect(404);
    });

    it("ne révoque pas le jeton d'un autre utilisateur", async () => {
      const other = await signIn(app, 'captures-autre');
      const tokens = (await http().get('/settings/api-tokens').expect(200))
        .body as { id: string }[];
      await other().delete(`/settings/api-tokens/${tokens[0].id}`).expect(404);
      await extension('get', '/auth/me').expect(200);
    });
  });

  describe('envoi des posts', () => {
    it('enregistre un post, puis le met à jour sans doublon', async () => {
      const p = post();
      const first = await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      expect(first.body).toEqual({ created: 1, updated: 0, promoted: [] });

      const again = await extension('post', '/captures')
        .send({ posts: [{ ...p, text: 'Texte modifié' }] })
        .expect(200);
      expect(again.body).toEqual({ created: 0, updated: 1, promoted: [] });

      const found = (await list()).filter((c) => c.externalId === p.externalId);
      expect(found).toHaveLength(1);
      expect(found[0].text).toBe('Texte modifié');
      // Mots-clés dédoublonnés, en minuscules.
      expect(found[0].keywords).toEqual(['angular', 'mission']);
      expect(found[0].starred).toBe(false);
    });

    it('valide les posts reçus', async () => {
      await extension('post', '/captures')
        .send({ posts: [post({ url: 'javascript:alert(1)' })] })
        .expect(400);
      await extension('post', '/captures')
        .send({ posts: [post({ text: '   ' })] })
        .expect(400);
      await extension('post', '/captures')
        .send({ posts: Array.from({ length: 21 }, () => post()) })
        .expect(400);
    });

    it('marque un post ajouté avec le bouton et le sort des écartés', async () => {
      const p = post();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;
      await http()
        .patch(`/captures/${id}`)
        .send({ dismissed: true })
        .expect(204);
      expect((await list()).some((c) => c.id === id)).toBe(false);
      expect((await list('dismissed')).some((c) => c.id === id)).toBe(true);

      // Revu au défilement : reste écarté.
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      expect((await list('dismissed')).some((c) => c.id === id)).toBe(true);

      // Ajouté avec le bouton : revient, marqué.
      await extension('post', '/captures')
        .send({ posts: [{ ...p, starred: true }] })
        .expect(200);
      const starred = (await list('starred')).find((c) => c.id === id);
      expect(starred?.starred).toBe(true);
      expect(starred?.dismissedAt).toBeNull();

      // Un passage au défilement ne retire pas la marque.
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      expect((await list('starred')).some((c) => c.id === id)).toBe(true);
    });

    it('compte les repérages à traiter', async () => {
      const counts = (await http().get('/captures/counts').expect(200))
        .body as {
        inbox: number;
        starred: number;
      };
      expect(counts.inbox).toBe((await list()).length);
      expect(counts.starred).toBe((await list('starred')).length);
    });
  });

  describe('extraction et création de piste', () => {
    const mission = (extra: Record<string, unknown> = {}) =>
      post({
        authorTitle: 'Recruteuse IT chez ESN Repérage',
        text: `Nous recherchons un Tech Lead Angular confirmé pour un client bancaire.
📍 Lieu : La Défense
TJM : 600-700 €
2 jours de télétravail par semaine, 12 mois renouvelables, démarrage ASAP.`,
        ...extra,
      });

    it('extrait les infos du post à sa réception', async () => {
      const p = mission();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const found = (await list()).find(
        (c) => c.externalId === p.externalId,
      ) as
        | (Capture & {
            extraction: Record<string, unknown>;
            extractedBy: string;
          })
        | undefined;
      expect(found?.extractedBy).toBe('rules');
      expect(found?.extraction).toMatchObject({
        title: 'Tech Lead Angular confirmé',
        location: 'La Défense',
        tjmMin: 600,
        tjmMax: 700,
        remoteDays: 2,
        duration: '12 mois renouvelables',
        intermediary: 'ESN Repérage',
        contactName: 'Julie Martin',
      });
    });

    it('crée la piste d’un post ajouté avec le bouton', async () => {
      const p = mission({ starred: true });
      const res = await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const [promoted] = (
        res.body as {
          promoted: {
            externalId: string;
            opportunityId: number | null;
            error: string | null;
          }[];
        }
      ).promoted;
      expect(promoted).toMatchObject({ externalId: p.externalId, error: null });
      expect(promoted.opportunityId).toEqual(expect.any(Number));

      const o = (
        await http().get(`/opportunities/${promoted.opportunityId}`).expect(200)
      ).body as Record<string, unknown> & {
        intermediary: { name: string } | null;
        contacts: { name: string }[];
        tags: string[];
      };
      expect(o).toMatchObject({
        title: 'Tech Lead Angular confirmé',
        platform: 'LinkedIn',
        contractType: 'Freelance',
        location: 'La Défense',
        tjmMin: 600,
        tjmMax: 700,
        remoteDays: 2,
        duration: '12 mois renouvelables',
        url: p.url,
      });
      expect(o.intermediary?.name).toBe('ESN Repérage');
      expect(o.contacts.map((c) => c.name)).toEqual(['Julie Martin']);
      expect(o.tags).toContain('Angular');
      expect(
        (await list('linked')).some((c) => c.externalId === p.externalId),
      ).toBe(true);

      // Renvoyé : pas de seconde piste.
      const again = await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      expect((again.body as { promoted: unknown[] }).promoted).toEqual([]);
    });

    it('réutilise l’intermédiaire et le contact déjà connus', async () => {
      const a = mission({ starred: true });
      const b = mission({ starred: true, text: `${a.text}\nAutre mission.` });
      await extension('post', '/captures')
        .send({ posts: [a] })
        .expect(200);
      await extension('post', '/captures')
        .send({ posts: [b] })
        .expect(200);
      const companies = (await http().get('/companies').expect(200)).body as {
        name: string;
      }[];
      expect(companies.filter((c) => c.name === 'ESN Repérage')).toHaveLength(
        1,
      );
      const contacts = (await http().get('/contacts').expect(200)).body as {
        name: string;
      }[];
      expect(contacts.filter((c) => c.name === 'Julie Martin')).toHaveLength(1);
    });

    it('crée la piste à la demande depuis les repérages', async () => {
      const p = mission();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;
      const res = await http().post(`/captures/${id}/promote`).expect(200);
      const { opportunityId } = res.body as { opportunityId: number };
      await http().get(`/opportunities/${opportunityId}`).expect(200);
      // Déjà faite : la même piste est renvoyée.
      const again = await http().post(`/captures/${id}/promote`).expect(200);
      expect(again.body).toEqual({ opportunityId });
    });

    it('laisse le post à compléter sans intermédiaire', async () => {
      const p = mission({ starred: true, authorTitle: 'Recruteuse IT' });
      const res = await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const [promoted] = (
        res.body as {
          promoted: { opportunityId: number | null; error: string | null }[];
        }
      ).promoted;
      expect(promoted.opportunityId).toBeNull();
      expect(promoted.error).toMatch(/introuvable/);
      const found = (await list('starred')).find(
        (c) => c.externalId === p.externalId,
      ) as (Capture & { promoteError: string | null }) | undefined;
      expect(found?.promoteError).toMatch(/introuvable/);
      await http().post(`/captures/${found!.id}/promote`).expect(400);
    });

    it('refait l’extraction à la demande', async () => {
      const p = mission();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;
      const res = await http().post(`/captures/${id}/extract`).expect(200);
      expect(
        (res.body as { extraction: { tjmMin: number } }).extraction.tjmMin,
      ).toBe(600);
      await extension('post', `/captures/${id}/extract`).expect(403);
    });

    it('signale si Claude est disponible', async () => {
      const counts = (await http().get('/captures/counts').expect(200))
        .body as {
        ai: boolean;
      };
      expect(counts.ai).toBe(false);
    });
  });

  describe("mails d'alerte", () => {
    const body = readFileSync(
      join(
        import.meta.dirname,
        '..',
        'src',
        'captures',
        'fixtures',
        'free-work-alert.txt',
      ),
      'utf8',
    );
    const mail = {
      from: 'Free-Work <jobs@free-work.com>',
      subject: '2 offres',
      body,
    };

    it('enregistre les offres d’une alerte Free-Work, sans doublon', async () => {
      const first = await extension('post', '/captures/emails')
        .send(mail)
        .expect(200);
      expect(first.body).toEqual({ offers: 1, created: 1, updated: 0 });
      const again = await extension('post', '/captures/emails')
        .send(mail)
        .expect(200);
      expect(again.body).toEqual({ offers: 1, created: 0, updated: 1 });

      const offer = (await list()).find((c) => c.source === 'Free-Work') as
        (Capture & { extraction: Record<string, unknown> }) | undefined;
      expect(offer?.keywords).toEqual(['angular', 'nestjs']);
      expect(offer?.extraction).toMatchObject({
        contractType: 'Freelance',
        duration: '6 mois',
        tjmMin: 610,
        tjmMax: 610,
        location: 'Paris',
      });
    });

    it('complète une nouvelle offre avec sa page, puis crée la piste', async () => {
      const url =
        'https://www.free-work.com/fr/tech-it/job-mission/dev/lead-dev-nestjs';
      pages.set(url, {
        extraction: {
          intermediary: 'YGL consulting',
          remote: 'Télétravail partiel',
          start: 'Dès que possible',
          techs: ['RabbitMQ'],
          tjmMin: 999, // le mail prime sur la page
        },
        description: 'Au sein de l’équipe de développement…',
      });
      const body = `votre alerte **NestJS**- [ **Lead dev NestJS - Freelance** \n 12 mois - 500-600 € - Paris, France ](${url}?mtm_campaign=x)`;
      await extension('post', '/captures/emails')
        .send({ ...mail, body })
        .expect(200);
      const offer = (await list()).find((c) => c.url === url) as
        | (Capture & { url: string; extraction: Record<string, unknown> })
        | undefined;
      expect(offer?.extraction).toMatchObject({
        title: 'Lead dev NestJS',
        intermediary: 'YGL consulting',
        remote: 'Télétravail partiel',
        start: 'Dès que possible',
        tjmMin: 500,
        tjmMax: 600,
      });
      expect(offer?.text).toContain('Au sein de l’équipe');

      const res = await http()
        .post(`/captures/${offer!.id}/promote`)
        .expect(200);
      const o = (
        await http()
          .get(
            `/opportunities/${(res.body as { opportunityId: number }).opportunityId}`,
          )
          .expect(200)
      ).body as {
        intermediary: { name: string };
        platform: string;
        contacts: unknown[];
      };
      expect(o.intermediary.name).toBe('YGL consulting');
      expect(o.platform).toBe('Free-Work');
      expect(o.contacts).toEqual([]);
    });

    it("enregistre les offres d'emploi LinkedIn et crée la piste chez l'employeur", async () => {
      const fixture = (name: string) =>
        readFileSync(
          join(import.meta.dirname, '..', 'src', 'captures', 'fixtures', name),
          'utf8',
        );
      const res = await extension('post', '/captures/emails')
        .send({
          from: 'LinkedIn <jobs-noreply@linkedin.com>',
          subject: 'Nouvelles offres d’emploi similaires',
          body: fixture('linkedin-jobs.txt'),
          html: fixture('linkedin-jobs.html'),
        })
        .expect(200);
      expect(res.body).toMatchObject({ offers: 10, created: 10 });

      const offer = (await list()).find(
        (c) => c.externalId === 'job:4486367070',
      ) as (Capture & { extraction: Record<string, unknown> }) | undefined;
      expect(offer?.extraction).toMatchObject({
        title: 'Lead Engineer Front-End',
        client: 'Quadient',
        location: 'Paris',
        remoteDays: 0,
      });

      const promoted = await http()
        .post(`/captures/${offer!.id}/promote`)
        .expect(200);
      const o = (
        await http()
          .get(
            `/opportunities/${(promoted.body as { opportunityId: number }).opportunityId}`,
          )
          .expect(200)
      ).body as {
        company: { name: string } | null;
        intermediary: unknown;
        remoteDays: number;
        platform: string;
      };
      expect(o.company?.name).toBe('Quadient');
      expect(o.intermediary).toBeNull();
      expect(o.remoteDays).toBe(0);
      expect(o.platform).toBe('LinkedIn');
    });

    it('refuse un expéditeur non pris en charge', async () => {
      await extension('post', '/captures/emails')
        .send({ ...mail, from: 'Inconnu <news@example.com>' })
        .expect(422);
    });
  });

  describe('rattachement à une piste', () => {
    it('rattache un repérage à une piste de l’utilisateur', async () => {
      const p = post();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;
      const opportunity = await http()
        .post('/opportunities')
        .send({
          title: 'Tech Lead Angular',
          intermediaryId: await companyIdOf(http, 'ESN repérée'),
          platform: 'LinkedIn',
          url: p.url,
        })
        .expect(201);
      const opportunityId = (opportunity.body as { id: number }).id;

      await http().patch(`/captures/${id}`).send({ opportunityId }).expect(204);
      expect((await list()).some((c) => c.id === id)).toBe(false);
      const linked = (await list('linked')).find((c) => c.id === id);
      expect(linked?.opportunity).toEqual({
        id: opportunityId,
        title: 'Tech Lead Angular',
      });
    });

    it("refuse la piste ou le repérage d'un autre utilisateur", async () => {
      const other = await signIn(app, 'captures-intrus');
      await other().post('/campaigns').send({ name: 'Campagne intrus' });
      const theirs = await other()
        .post('/opportunities')
        .send({ intermediaryId: await companyIdOf(other, 'ESN intrus') })
        .expect(201);
      const p = post();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;

      await http()
        .patch(`/captures/${id}`)
        .send({ opportunityId: (theirs.body as { id: number }).id })
        .expect(404);
      await other()
        .patch(`/captures/${id}`)
        .send({ dismissed: true })
        .expect(404);
      await other().delete(`/captures/${id}`).expect(404);
      expect(await other().get('/captures').expect(200)).toHaveProperty(
        'body',
        [],
      );
    });

    it('supprime un repérage', async () => {
      const p = post();
      await extension('post', '/captures')
        .send({ posts: [p] })
        .expect(200);
      const id = (await list()).find((c) => c.externalId === p.externalId)!.id;
      await http().delete(`/captures/${id}`).expect(204);
      await http().delete(`/captures/${id}`).expect(404);
    });
  });
});
