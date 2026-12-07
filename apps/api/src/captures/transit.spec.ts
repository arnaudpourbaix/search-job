import { describe, expect, it } from 'vitest';
import { destinationOf, formatMinutes, nextWorkdayMorning } from './transit.js';

describe('temps de trajet', () => {
  it('ignore les lieux trop vagues pour un itinéraire', () => {
    expect(destinationOf('Lyon')).toBe('Lyon');
    expect(destinationOf('  Paris  La Défense ')).toBe('Paris La Défense');
    expect(destinationOf('Ile de France')).toBeNull();
    expect(destinationOf('Full Remote')).toBeNull();
    expect(destinationOf('france')).toBeNull();
    expect(destinationOf(null)).toBeNull();
    expect(destinationOf('')).toBeNull();
  });

  it('écrit les durées en minutes ou en heures', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1 h 00');
    expect(formatMinutes(125)).toBe('2 h 05');
  });

  it('part le prochain matin de semaine à 8 h 15, heure de Paris', () => {
    // Vendredi soir (hiver, UTC+1) : départ lundi 8 h 15 → 7 h 15 UTC.
    expect(
      nextWorkdayMorning(new Date('2026-12-04T20:00:00Z')).toISOString(),
    ).toBe('2026-12-07T07:15:00.000Z');
    // Lundi (été, UTC+2) : départ mardi 8 h 15 → 6 h 15 UTC.
    expect(
      nextWorkdayMorning(new Date('2026-06-01T10:00:00Z')).toISOString(),
    ).toBe('2026-06-02T06:15:00.000Z');
  });
});
