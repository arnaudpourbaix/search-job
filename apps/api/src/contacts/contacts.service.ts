import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { formatDay } from '../common/dates.js';
import { assertCompany } from '../common/ownership.js';
import { stageRef } from '../common/stages.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateContactDto,
  ListContactsQuery,
  UpdateContactDto,
} from './contacts.dto.js';

const companyRef = { select: { id: true, name: true } } as const;

const contactInclude = {
  company: companyRef,
  opportunities: {
    orderBy: { createdAt: 'asc' },
    select: {
      opportunity: {
        select: {
          id: true,
          reference: true,
          title: true,
          stage: stageRef,
          company: companyRef,
          intermediary: companyRef,
          campaign: { select: { id: true, name: true } },
        },
      },
    },
  },
  interactions: {
    select: { date: true },
    orderBy: { date: 'desc' },
    take: 1,
  },
  _count: { select: { interactions: true, interviews: true } },
} satisfies Prisma.ContactInclude;

/** Ce qui identifie un contact : son nom ou, à défaut, ses coordonnées. */
type Identity = {
  name: string | null;
  email: string | null;
  phone: string | null;
  companyId: number | null;
};

type ContactRow = Prisma.ContactGetPayload<{ include: typeof contactInclude }>;

/** Carnet de contacts, partagé entre pistes et campagnes. */
@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: number, query: ListContactsQuery) {
    const where: Prisma.ContactWhereInput = { userId };
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      where.OR = [
        { name: contains },
        { title: contains },
        { email: contains },
        { phone: contains },
        { company: { name: contains } },
      ];
    }
    const rows = await this.prisma.contact.findMany({
      where,
      include: contactInclude,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map((c) => this.format(c));
  }

  async create(userId: number, dto: CreateContactDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertIdentity(tx, userId, {
        name: dto.name ?? null,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        companyId: dto.companyId ?? null,
      });
      const { id } = await tx.contact.create({
        data: { ...this.fields(dto), userId },
        select: { id: true },
      });
      return this.format(
        await tx.contact.findUniqueOrThrow({
          where: { id },
          include: contactInclude,
        }),
      );
    });
  }

  async update(userId: number, id: number, dto: UpdateContactDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.contact.findFirst({ where: { id, userId } });
      if (!current) throw new NotFoundException(`Contact ${id} introuvable`);
      const after = <T>(value: T | undefined, before: T) =>
        value === undefined ? before : value;
      await this.assertIdentity(
        tx,
        userId,
        {
          name: after(dto.name, current.name),
          email: after(dto.email, current.email),
          phone: after(dto.phone, current.phone),
          companyId: after(dto.companyId, current.companyId),
        },
        id,
      );
      await tx.contact.update({ where: { id }, data: this.fields(dto) });
      return this.format(
        await tx.contact.findUniqueOrThrow({
          where: { id },
          include: contactInclude,
        }),
      );
    });
  }

  /** Le contact disparaît des pistes ; les échanges restent, sans interlocuteur. */
  async remove(userId: number, id: number) {
    const { count } = await this.prisma.contact.deleteMany({
      where: { id, userId },
    });
    if (!count) throw new NotFoundException(`Contact ${id} introuvable`);
  }

  private fields(dto: UpdateContactDto) {
    return {
      name: dto.name,
      companyId: dto.companyId,
      title: dto.title,
      email: dto.email,
      phone: dto.phone,
      linkedin: dto.linkedin,
      notes: dto.notes,
    };
  }

  /**
   * Un nom, un email ou un téléphone au moins ; entreprise de l'utilisateur ; pas de
   * doublon dans la même entreprise : même nom (casse ignorée) ou, entre contacts sans
   * nom, même email ou même téléphone.
   */
  private async assertIdentity(
    tx: Prisma.TransactionClient,
    userId: number,
    { name, email, phone, companyId }: Identity,
    exceptId?: number,
  ) {
    if (!name && !email && !phone) {
      throw new BadRequestException(
        'Renseigner au moins un nom, un email ou un téléphone.',
      );
    }
    if (companyId !== null) await assertCompany(tx, userId, companyId);
    const same: Prisma.ContactWhereInput = name
      ? { name: { equals: name, mode: 'insensitive' } }
      : {
          name: null,
          OR: [
            ...(email
              ? [{ email: { equals: email, mode: 'insensitive' as const } }]
              : []),
            ...(phone ? [{ phone }] : []),
          ],
        };
    const duplicate = await tx.contact.findFirst({
      where: {
        ...same,
        userId,
        companyId,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        `${name ?? email ?? phone} existe déjà dans le carnet${companyId ? ' pour cette entreprise' : ''}.`,
      );
    }
  }

  private format(c: ContactRow) {
    return {
      id: c.id,
      name: c.name,
      title: c.title,
      email: c.email,
      phone: c.phone,
      linkedin: c.linkedin,
      notes: c.notes,
      company: c.company,
      opportunities: c.opportunities.map((o) => o.opportunity),
      interactionCount: c._count.interactions,
      interviewCount: c._count.interviews,
      lastInteractionAt: c.interactions[0]
        ? formatDay(c.interactions[0].date)
        : null,
    };
  }
}
