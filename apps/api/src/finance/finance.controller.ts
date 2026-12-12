import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { UserId } from '../auth/auth.decorators.js';
import { FinanceService } from './finance.service.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'doit être au format AAAA-MM-JJ';

/** Texte nettoyé ; vide : null. */
const Trim = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const text = value.trim().replace(/[ \t]+/g, ' ');
    return text === '' ? null : text;
  });

class MissionBody {
  @IsInt({ message: "L'entreprise est obligatoire" })
  companyId!: number;

  @IsInt({ message: 'Le TJM doit être un nombre entier d’euros' })
  @Min(1, { message: 'Le TJM doit être positif' })
  @Max(100_000)
  tjm!: number;

  @Matches(DAY, { message: `startDate ${DAY_MESSAGE}` })
  startDate!: string;

  @IsOptional()
  @Matches(DAY, { message: `endDate ${DAY_MESSAGE}` })
  endDate: string | null = null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  role: string | null = null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clientSigner: string | null = null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes: string | null = null;
}

class DayBody {
  /** 0, ½ ou 1 journée ; null : règle par défaut. */
  @IsOptional()
  @IsIn([0, 0.5, 1], { message: 'La présence vaut 0, 0,5 ou 1' })
  presence: number | null = null;
}

class HouseholdBody {
  @IsBoolean()
  couple!: boolean;

  @IsNumber({}, { message: 'Le nombre de parts est obligatoire' })
  @Min(1)
  @Max(20)
  taxParts!: number;

  @IsInt()
  @Min(0)
  @Max(20)
  cafChildren!: number;

  /** Salaire net imposable annuel, avant l'abattement de 10 %. */
  @IsInt({ message: 'Le salaire du conjoint est un nombre entier d’euros' })
  @Min(0)
  @Max(10_000_000)
  partnerIncome!: number;

  @IsInt({ message: 'Les versements PER sont un nombre entier d’euros' })
  @Min(0)
  @Max(1_000_000)
  perSelf!: number;

  @IsInt({ message: 'Les versements PER sont un nombre entier d’euros' })
  @Min(0)
  @Max(1_000_000)
  perPartner!: number;

  /** Bénéfice d'entreprise individuelle ; null : EURL à l'IS. */
  @IsOptional()
  @IsInt({ message: 'Le bénéfice est un nombre entier d’euros' })
  @Min(0)
  @Max(10_000_000)
  selfEmployedIncome!: number | null;

  @IsOptional()
  @IsInt({ message: 'Les réductions d’impôt sont un nombre entier d’euros' })
  @Min(0)
  @Max(1_000_000)
  taxReductions?: number;
}

class ParameterBody {
  /** Forme propre à chaque clé, vérifiée par le service. */
  @IsObject({ message: 'Valeur invalide' })
  value!: Record<string, unknown>;
}

class YearQuery {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

class CraQuery {
  @Type(() => Number)
  @IsInt()
  missionId!: number;

  @Matches(/^\d{4}-\d{2}$/, { message: 'month doit être au format AAAA-MM' })
  month!: string;
}

@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  summary(@UserId() userId: number, @Query() q: YearQuery) {
    return this.finance.summary(userId, q.year);
  }

  @Get('calendar')
  calendar(@UserId() userId: number, @Query() q: YearQuery) {
    return this.finance.calendar(userId, q.year);
  }

  @Put('days/:date')
  setDay(
    @UserId() userId: number,
    @Param('date') date: string,
    @Body() body: DayBody,
  ) {
    if (!DAY.test(date)) throw new BadRequestException(`date ${DAY_MESSAGE}`);
    return this.finance.setDay(userId, date, body);
  }

  @Get('cra')
  cra(@UserId() userId: number, @Query() q: CraQuery) {
    return this.finance.cra(userId, q.missionId, q.month);
  }

  @Get('missions')
  missions(@UserId() userId: number) {
    return this.finance.missions(userId);
  }

  @Post('missions')
  createMission(@UserId() userId: number, @Body() body: MissionBody) {
    return this.finance.createMission(userId, body);
  }

  @Patch('missions/:id')
  updateMission(
    @UserId() userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: MissionBody,
  ) {
    return this.finance.updateMission(userId, id, body);
  }

  @Delete('missions/:id')
  @HttpCode(204)
  removeMission(@UserId() userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.finance.removeMission(userId, id);
  }

  @Get('parameters')
  parameters(@UserId() userId: number) {
    return this.finance.parameters(userId);
  }

  @Put('parameters/:key/:year')
  @HttpCode(204)
  setParameter(
    @UserId() userId: number,
    @Param('key') key: string,
    @Param('year', ParseIntPipe) year: number,
    @Body() body: ParameterBody,
  ) {
    return this.finance.setParameter(userId, key, year, body.value);
  }

  @Delete('parameters/:key/:year')
  @HttpCode(204)
  removeParameter(
    @UserId() userId: number,
    @Param('key') key: string,
    @Param('year', ParseIntPipe) year: number,
  ) {
    return this.finance.removeParameter(userId, key, year);
  }

  @Put('households/:year')
  @HttpCode(204)
  setHousehold(
    @UserId() userId: number,
    @Param('year', ParseIntPipe) year: number,
    @Body() body: HouseholdBody,
  ) {
    return this.finance.setHousehold(userId, year, body);
  }

  @Delete('households/:year')
  @HttpCode(204)
  removeHousehold(
    @UserId() userId: number,
    @Param('year', ParseIntPipe) year: number,
  ) {
    return this.finance.removeHousehold(userId, year);
  }
}
