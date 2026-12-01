import type { Http } from './auth.js';

/** Identifiant d'une entreprise désignée par son nom, créée au besoin. */
export async function companyIdOf(http: Http, name: string): Promise<number> {
  const list = (await http().get('/companies').expect(200)).body as {
    id: number;
    name: string;
  }[];
  const found = list.find((c) => c.name === name);
  if (found) return found.id;
  const created = await http().post('/companies').send({ name }).expect(201);
  return (created.body as { id: number }).id;
}
