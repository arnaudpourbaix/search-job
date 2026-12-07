import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AuthConfig } from './auth.config.js';
import { ApiTokensService } from './api-tokens.service.js';
import {
  type AuthedRequest,
  IS_PUBLIC,
  TOKEN_ACCESS,
} from './auth.decorators.js';
import { readCookie } from './cookies.js';
import { SessionsService } from './sessions.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Jeton de l'en-tête « Authorization: Bearer … » ; undefined sans en-tête de ce type. */
function bearerToken(req: AuthedRequest): string | undefined {
  const header = req.headers.authorization;
  if (!header?.toLowerCase().startsWith('bearer ')) return undefined;
  return header.slice(7).trim();
}

/**
 * Garde globale : toute route exige une session valide, sauf celles marquées @Public().
 * Une route ajoutée plus tard est donc protégée par défaut.
 *
 * Les routes marquées @TokenAccess() acceptent aussi un jeton d'accès (extension
 * navigateur). Une requête avec jeton n'utilise jamais le cookie de session.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly tokens: ApiTokensService,
    private readonly config: AuthConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const bearer = bearerToken(req);
    if (bearer !== undefined) return this.authenticateToken(ctx, req, bearer);

    // Anti-CSRF, en plus des cookies SameSite=Lax : une requête qui modifie des
    // données doit venir du site lui-même.
    const origin = req.headers.origin;
    if (
      !SAFE_METHODS.has(req.method) &&
      origin &&
      origin !== this.config.appUrl.origin
    ) {
      throw new ForbiddenException('Origine de la requête refusée');
    }

    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (isPublic) return true;

    const token = readCookie(req, this.sessions.cookieName);
    const session = token ? await this.sessions.validate(token) : null;
    if (!token || !session) {
      throw new UnauthorizedException('Connexion requise');
    }
    if (session.renewedUntil) {
      this.sessions.setCookie(res, token, session.renewedUntil);
    }
    req.user = session.user;
    return true;
  }

  /**
   * Jeton d'accès : pas de contrôle d'origine (l'extension a sa propre origine, et
   * un site tiers ne peut pas poser l'en-tête Authorization sans CORS, désactivé).
   */
  private async authenticateToken(
    ctx: ExecutionContext,
    req: AuthedRequest,
    token: string,
  ) {
    const accepted = this.reflector.getAllAndOverride<boolean | undefined>(
      TOKEN_ACCESS,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (!accepted) {
      throw new ForbiddenException("Jeton d'accès refusé sur cette route");
    }
    const user = await this.tokens.validate(token);
    if (!user) throw new UnauthorizedException("Jeton d'accès invalide");
    req.user = user;
    return true;
  }
}
