import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TokenAccess, UserId } from '../auth/auth.decorators.js';
import {
  CaptureEmailDto,
  CapturePostsDto,
  LinkedInPageDto,
  ListCapturesQuery,
  UpdateCaptureDto,
} from './captures.dto.js';
import { CapturesService } from './captures.service.js';

/** Posts repérés par l'extension navigateur (« Repérages »). */
@Controller('captures')
export class CapturesController {
  constructor(private readonly captures: CapturesService) {}

  /** Envoi de l'extension (jeton d'accès) : enregistre ou met à jour les posts. */
  @TokenAccess()
  @Post()
  @HttpCode(200)
  capture(@UserId() userId: number, @Body() dto: CapturePostsDto) {
    return this.captures.capture(userId, dto.posts);
  }

  /** Mail d'alerte transmis par le script Gmail (jeton d'accès). */
  @TokenAccess()
  @Post('emails')
  @HttpCode(200)
  captureEmail(@UserId() userId: number, @Body() dto: CaptureEmailDto) {
    return this.captures.captureEmail(userId, dto);
  }

  /**
   * Lit depuis l'API la page d'une offre LinkedIn en attente, si la dernière lecture date
   * d'au moins une minute (jeton d'accès). LinkedIn refuse les adresses de Vercel : en
   * production, le script Gmail télécharge les pages lui-même (pages/claim).
   */
  @TokenAccess()
  @Post('pages/next')
  @HttpCode(200)
  async readNextPage() {
    const read = await this.captures.readNextPage();
    return { status: read?.status ?? 'idle' };
  }

  /**
   * Réserve la page d'une offre LinkedIn à télécharger par le script Gmail (une par
   * minute au plus) ; « idle » s'il n'y a rien à lire pour l'instant.
   */
  @TokenAccess()
  @Post('pages/claim')
  @HttpCode(200)
  async claimPage(@UserId() userId: number) {
    return (await this.captures.claimPage(userId)) ?? { status: 'idle' };
  }

  /** Page téléchargée par le script Gmail pour le repérage `id`. */
  @TokenAccess()
  @Post('pages/:id')
  @HttpCode(200)
  async receivePage(
    @UserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LinkedInPageDto,
  ) {
    const read = await this.captures.receivePage(
      userId,
      id,
      dto.status,
      dto.html,
    );
    return { status: read.status };
  }

  @Get()
  list(@UserId() userId: number, @Query() query: ListCapturesQuery) {
    return this.captures.list(userId, query.status);
  }

  @Get('counts')
  counts(@UserId() userId: number) {
    return this.captures.counts(userId);
  }

  /** Refait l'extraction (lieu, TJM…), complétée par Claude s'il est configuré. */
  @Post(':id/extract')
  @HttpCode(200)
  extract(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.captures.extract(userId, id);
  }

  /** Crée la piste du repérage (intermédiaire, contact et infos extraites). */
  @Post(':id/promote')
  @HttpCode(200)
  promote(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.captures.promote(userId, id);
  }

  @Patch(':id')
  @HttpCode(204)
  update(
    @UserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCaptureDto,
  ) {
    return this.captures.update(userId, id, dto);
  }

  /** Supprime tous les repérages écartés (déclaré avant « :id »). */
  @Delete('dismissed')
  @HttpCode(200)
  removeDismissed(@UserId() userId: number) {
    return this.captures.removeDismissed(userId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.captures.remove(userId, id);
  }
}
