import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mapLimit } from '../common/map-limit.js';
import { PrismaService } from '../prisma/prisma.service.js';

const API_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TIMEOUT = 10_000;
/** Heure de départ des trajets calculés : un matin de semaine, heure de Paris. */
const DEPARTURE = { hour: 8, minute: 15 };

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Lieux trop vagues pour un itinéraire (région, pays, télétravail). */
const VAGUE = new Set(
  [
    'France',
    'Île-de-France',
    'IDF',
    'Région parisienne',
    'Paris et région parisienne',
    'Remote',
    'Full remote',
    'Télétravail',
    'Teletravail total',
    'À distance',
    'Hybride',
    'Europe',
  ].map(fold),
);

/** Lieu d'une offre utilisable comme destination d'itinéraire, ou null. */
export function destinationOf(location: string | null | undefined) {
  const place = location?.trim().replace(/\s+/g, ' ');
  if (!place || place.length < 2) return null;
  return VAGUE.has(fold(place)) ? null : place;
}

/**
 * Lieu qui ne précise rien de plus que la ville de l'adresse de départ : « Paris »,
 * « Paris 8e », « 75013 Paris », « Ville de Paris », « Paris et périphérie » depuis
 * « 12 rue X, 75011 Paris ». Une offre ne donne jamais l'adresse exacte : Google
 * placerait le lieu au centre de la ville, et le trajet (quelques minutes) ne dirait
 * rien du vrai lieu. Une adresse avec rue, ou une autre ville (« Paris La Défense »),
 * se calcule.
 */
export function isHomeCity(home: string, place: string) {
  const city = cityOf(place);
  if (!city) return false;
  // Ville de l'adresse : après la dernière virgule (« 12 rue de Lyon, 75012 Paris »).
  const comma = home.lastIndexOf(',');
  return comma >= 0
    ? cityOf(home.slice(comma + 1)) === city
    : ` ${fold(home)} `.includes(` ${city} `);
}

/** Nom de ville seul : sans code postal, arrondissement ni « ville de », « et périphérie ». */
function cityOf(place: string) {
  return (
    fold(place)
      // « 75013 », « 8e », « 13eme arrondissement ».
      .replace(/(^| )\d{5}(?= |$)/g, ' ')
      .replace(
        /(^| )\d{1,2} ?(e|er|eme|ieme)?( arr(ondissement)?)?(?= |$)/g,
        ' ',
      )
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(ville|commune|agglomeration|region|secteur) (de |d )?/, '')
      .replace(
        / (et )?(sa |ses )?(peripherie|proche banlieue|petite couronne|banlieue|alentours|environs|agglomeration|region|metropole|centre|intra muros|centre ville)$/,
        '',
      )
      .trim()
  );
}

/** « 45 min », « 1 h 05 ». */
export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

/** Décalage de Paris par rapport à UTC, en minutes, à cet instant (+60 l'hiver). */
function parisOffset(at: Date) {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    timeZoneName: 'longOffset',
  })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 60;
}

/**
 * Prochain jour de semaine (au moins demain, pour que l'heure soit à venir) à 8 h 15,
 * heure de Paris : le trajet type d'un matin de travail.
 */
export function nextWorkdayMorning(now = new Date()) {
  const day = new Date(now);
  do {
    day.setUTCDate(day.getUTCDate() + 1);
  } while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  const local = Date.UTC(
    day.getUTCFullYear(),
    day.getUTCMonth(),
    day.getUTCDate(),
    DEPARTURE.hour,
    DEPARTURE.minute,
  );
  return new Date(local - parisOffset(new Date(local)) * 60_000);
}

/**
 * Temps de trajet en transports en commun (API Google Routes), gardé en base pour ne le
 * demander qu'une fois par couple départ / lieu. Désactivé sans GOOGLE_MAPS_API_KEY.
 */
@Injectable()
export class TransitTimes {
  private readonly logger = new Logger(TransitTimes.name);
  private readonly apiKey: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.apiKey = config.get<string>('GOOGLE_MAPS_API_KEY') || undefined;
  }

  get enabled() {
    return !!this.apiKey;
  }

  /**
   * Minutes de trajet de `origin` à `destination` ; null sans itinéraire, undefined si
   * le calcul est impossible (pas de clé, erreur de l'API : réessayé la fois suivante).
   */
  async minutes(
    userId: number,
    origin: string,
    destination: string,
  ): Promise<number | null | undefined> {
    if (!this.apiKey) return undefined;
    const key = { userId, origin, destination };
    const known = await this.prisma.transitTime.findUnique({
      where: { userId_origin_destination: key },
      select: { minutes: true },
    });
    if (known) return known.minutes;

    const minutes = await this.fetchMinutes(origin, destination);
    if (minutes === undefined) return undefined;
    await this.prisma.transitTime.upsert({
      where: { userId_origin_destination: key },
      create: { ...key, minutes },
      update: { minutes, computedAt: new Date() },
    });
    return minutes;
  }

  private async fetchMinutes(origin: string, destination: string) {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.apiKey!,
          'x-goog-fieldmask': 'routes.duration',
        },
        body: JSON.stringify({
          origin: { address: origin },
          destination: { address: destination },
          travelMode: 'TRANSIT',
          departureTime: nextWorkdayMorning().toISOString(),
          languageCode: 'fr',
          regionCode: 'FR',
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) {
        this.logger.warn(
          `Temps de trajet refusé : ${res.status} ${await res.text()}`,
        );
        return undefined;
      }
      const body = (await res.json()) as { routes?: { duration?: string }[] };
      const seconds = parseInt(body.routes?.[0]?.duration ?? '', 10);
      return Number.isFinite(seconds) ? Math.round(seconds / 60) : null;
    } catch (e) {
      this.logger.warn(`Temps de trajet impossible : ${(e as Error).message}`);
      return undefined;
    }
  }
}

/**
 * Minutes de trajet depuis `home` vers chaque lieu (destinationOf), quelques calculs à la
 * fois (ils sont gardés en base). Ville de départ seule (isHomeCity) : null, trajet
 * inconnu, sauf pour une adresse exacte (`exact` : adresse saisie de l'entreprise).
 * Lieu absent de la table : calcul impossible pour l'instant (pas de clé, erreur de
 * l'API). Sans départ ou sans clé : table vide.
 */
export async function transitByPlace(
  transit: Pick<TransitTimes, 'enabled' | 'minutes'>,
  userId: number,
  home: string | null,
  places: Iterable<string>,
  exact: ReadonlySet<string> = new Set(),
) {
  const minutesOf = new Map<string, number | null>();
  if (!home || !transit.enabled) return minutesOf;
  await mapLimit([...new Set(places)], 4, async (place) => {
    if (!exact.has(place) && isHomeCity(home, place)) {
      minutesOf.set(place, null);
      return;
    }
    const minutes = await transit.minutes(userId, home, place);
    if (minutes !== undefined) minutesOf.set(place, minutes);
  });
  return minutesOf;
}
