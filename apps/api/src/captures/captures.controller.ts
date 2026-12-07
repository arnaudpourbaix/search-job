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

  @Delete(':id')
  @HttpCode(204)
  remove(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.captures.remove(userId, id);
  }
}
