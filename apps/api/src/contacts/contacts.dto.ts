import { PartialType } from '@nestjs/mapped-types';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

/** Chaîne nettoyée ; une chaîne vide devient null (champ effacé). */
const Trim = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const text = value.trim().replace(/[ \t]+/g, ' ');
    return text === '' ? null : text;
  });

export class CreateContactDto {
  /** Facultatif si l'email ou le téléphone est renseigné (vérifié par le service). */
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string | null;

  /** Fonction : recruteur, RH, lead dev… */
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  /** Entreprise (intermédiaire ou client) ; null pour la retirer. */
  @IsOptional()
  @IsInt()
  companyId?: number | null;

  @Trim()
  @IsOptional()
  @IsEmail({}, { message: 'Email invalide' })
  @MaxLength(200)
  email?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @Trim()
  @IsOptional()
  @IsUrl({}, { message: 'Lien LinkedIn invalide' })
  @MaxLength(500)
  linkedin?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;
}

export class UpdateContactDto extends PartialType(CreateContactDto) {}

export class ListContactsQuery {
  /** Recherche : nom, fonction, société, email, téléphone. */
  @Trim()
  @IsOptional()
  @IsString()
  q?: string;
}
