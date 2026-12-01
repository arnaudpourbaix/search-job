import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Contrôles d'appartenance : un identifiant reçu du client n'est utilisé que s'il
 * désigne une donnée de l'utilisateur connecté. Une donnée d'un autre utilisateur
 * est traitée comme inexistante (404 / 400), sans révéler qu'elle existe.
 */
type Db = PrismaService | Prisma.TransactionClient;

/** Piste de l'utilisateur, sinon 404. */
export async function assertOpportunity(db: Db, userId: number, id: number) {
  const found = await db.opportunity.count({ where: { id, userId } });
  if (!found) throw new NotFoundException(`Piste ${id} introuvable`);
}

/** Campagne de l'utilisateur désignée dans un formulaire, sinon 400. */
export async function assertCampaign(db: Db, userId: number, id: number) {
  const found = await db.campaign.count({ where: { id, userId } });
  if (!found) throw new BadRequestException('Campagne introuvable.');
}

/** Étape de l'utilisateur désignée dans un formulaire, sinon 400. */
export async function assertStage(db: Db, userId: number, id: number) {
  const found = await db.pipelineStage.count({ where: { id, userId } });
  if (!found) throw new BadRequestException('Étape introuvable.');
}

/** Entreprise de l'utilisateur désignée dans un formulaire, sinon 400. */
export async function assertCompany(db: Db, userId: number, id: number) {
  const found = await db.company.count({ where: { id, userId } });
  if (!found) throw new BadRequestException('Entreprise introuvable.');
}
