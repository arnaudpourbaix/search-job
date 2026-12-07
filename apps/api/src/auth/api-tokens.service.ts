import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.decorators.js';
import { authUserSelect } from './sessions.service.js';

/** Préfixe des jetons : les rend reconnaissables (journaux, gestionnaire de secrets). */
export const TOKEN_PREFIX = 'sjx_';
/** Nombre de jetons actifs par utilisateur (un par navigateur, en pratique). */
export const MAX_TOKENS = 10;
/** La date de dernière utilisation n'est réécrite qu'une fois par heure au plus. */
const LAST_USED_RESOLUTION = 3_600_000;

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const listSelect = {
  id: true,
  prefix: true,
  label: true,
  createdAt: true,
  lastUsedAt: true,
} as const;

/** Jetons d'accès de l'extension navigateur. Seule leur empreinte est stockée. */
@Injectable()
export class ApiTokensService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: number) {
    const tokens = await this.prisma.apiToken.findMany({
      where: { userId },
      select: listSelect,
      orderBy: { createdAt: 'desc' },
    });
    // L'empreinte sert d'identifiant interne : on expose seulement son début.
    return tokens.map(({ id, ...t }) => ({ ...t, id: id.slice(0, 16) }));
  }

  /** Crée un jeton et le renvoie en clair : il ne sera plus jamais lisible ensuite. */
  async create(userId: number, label: string) {
    const count = await this.prisma.apiToken.count({ where: { userId } });
    if (count >= MAX_TOKENS) {
      throw new BadRequestException(
        `${MAX_TOKENS} jetons au plus : révoque un jeton inutilisé.`,
      );
    }
    const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const created = await this.prisma.apiToken.create({
      data: {
        id: hash(token),
        prefix: token.slice(0, TOKEN_PREFIX.length + 4),
        label,
        userId,
      },
      select: listSelect,
    });
    return { ...created, id: created.id.slice(0, 16), token };
  }

  /** Révoque le jeton dont l'identifiant affiché est `id` (début de l'empreinte). */
  async revoke(userId: number, id: string) {
    const { count } = await this.prisma.apiToken.deleteMany({
      where: { userId, id: { startsWith: id } },
    });
    return count;
  }

  /** Utilisateur du jeton, sinon null. */
  async validate(token: string): Promise<AuthUser | null> {
    if (!token.startsWith(TOKEN_PREFIX)) return null;
    const id = hash(token);
    const found = await this.prisma.apiToken.findUnique({
      where: { id },
      select: { lastUsedAt: true, user: { select: authUserSelect } },
    });
    if (!found) return null;
    const now = Date.now();
    if (
      !found.lastUsedAt ||
      now - found.lastUsedAt.getTime() > LAST_USED_RESOLUTION
    ) {
      await this.prisma.apiToken.update({
        where: { id },
        data: { lastUsedAt: new Date(now) },
      });
    }
    return found.user;
  }
}
