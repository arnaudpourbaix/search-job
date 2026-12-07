import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Posts envoyés en une requête par l'extension (elle regroupe ses envois). */
export const MAX_POSTS_PER_REQUEST = 20;
/** Texte gardé d'un post : au-delà, il est tronqué par l'extension. */
export const MAX_TEXT_LENGTH = 6000;

const HTTPS = /^https:\/\//i;

/** Chaîne nettoyée ; une chaîne vide devient null. */
const Trim = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const text = value.trim();
    return text === '' ? null : text;
  });

export class CapturedPostDto {
  /** Plateforme (valeur de la liste « Plateformes »), ex. « LinkedIn ». */
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  source: string;

  /** Identifiant du post sur la plateforme (URN LinkedIn « urn:li:activity:… »). */
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  externalId: string;

  @Trim()
  @Matches(HTTPS, { message: "L'adresse du post doit commencer par https://" })
  @MaxLength(2000)
  url: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  author?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  authorTitle?: string | null;

  @Trim()
  @IsOptional()
  @Matches(HTTPS, {
    message: "L'adresse de l'auteur doit commencer par https://",
  })
  @MaxLength(2000)
  authorUrl?: string | null;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Le texte du post est vide' })
  @MaxLength(MAX_TEXT_LENGTH)
  text: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  keywords?: string[];

  /** true : ajouté avec le bouton de l'extension (pas seulement repéré). */
  @IsOptional()
  @IsBoolean()
  starred?: boolean;
}

export class CapturePostsDto {
  @IsArray()
  @ArrayMaxSize(MAX_POSTS_PER_REQUEST)
  @ValidateNested({ each: true })
  @Type(() => CapturedPostDto)
  posts: CapturedPostDto[];
}

export const CAPTURE_STATUSES = [
  'inbox',
  'pending',
  'starred',
  'dismissed',
  'linked',
] as const;
export type CaptureStatus = (typeof CAPTURE_STATUSES)[number];

export class ListCapturesQuery {
  /**
   * inbox (défaut) : ni écartés ni rattachés ; starred : ajoutés avec le bouton et à
   * traiter ; dismissed : écartés ; linked : rattachés à une piste.
   */
  @IsOptional()
  @IsIn(CAPTURE_STATUSES)
  status?: CaptureStatus;
}

export class UpdateCaptureDto {
  /** true : écarté (hors de la boîte de réception) ; false : remis. */
  @IsOptional()
  @IsBoolean()
  dismissed?: boolean;

  @IsOptional()
  @IsBoolean()
  starred?: boolean;

  /** Piste créée à partir du post ; null pour défaire le lien. */
  @IsOptional()
  @IsInt()
  opportunityId?: number | null;
}

/** Mail d'alerte transmis par le script Gmail (texte brut). */
export class CaptureEmailDto {
  /** Expéditeur, ex. « Free-Work <jobs@free-work.com> » : choisit le lecteur. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  from: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  subject?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60000)
  body: string;

  /** HTML allégé (LinkedIn : mode de travail des offres). */
  @IsOptional()
  @IsString()
  @MaxLength(90000)
  html?: string;
}

/** Page d'une offre LinkedIn téléchargée par le script Gmail. */
export class LinkedInPageDto {
  /** Code HTTP de la réponse de LinkedIn. */
  @IsInt()
  @Min(100)
  @Max(599)
  status: number;

  /** HTML allégé de la page (réponse 200). */
  @IsOptional()
  @IsString()
  @MaxLength(90000)
  html?: string;
}
