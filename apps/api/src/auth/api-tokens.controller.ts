import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { UserId } from './auth.decorators.js';
import { ApiTokensService } from './api-tokens.service.js';

class CreateApiTokenBody {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Nommer le jeton (ex. « Chrome perso »)' })
  @MaxLength(100)
  label: string;
}

/**
 * Jetons d'accès de l'extension navigateur. Gérés uniquement depuis le site
 * (session) : un jeton ne permet pas d'en créer d'autres.
 */
@Controller('settings/api-tokens')
export class ApiTokensController {
  constructor(private readonly tokens: ApiTokensService) {}

  @Get()
  list(@UserId() userId: number) {
    return this.tokens.list(userId);
  }

  /** Le jeton en clair n'est renvoyé qu'ici, une seule fois. */
  @Post()
  create(@UserId() userId: number, @Body() body: CreateApiTokenBody) {
    return this.tokens.create(userId, body.label);
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@UserId() userId: number, @Param('id') id: string) {
    // Identifiant affiché : 16 caractères hexadécimaux (début de l'empreinte).
    if (!/^[0-9a-f]{16}$/.test(id) || !(await this.tokens.revoke(userId, id))) {
      throw new NotFoundException('Jeton introuvable');
    }
  }
}
