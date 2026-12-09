import {
  destinationOf,
  formatMinutes,
  isHomeCity,
  nextWorkdayMorning,
} from './transit.js';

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

  it('reconnaît la ville de départ, sans précision', () => {
    const home = '12 rue Oberkampf, 75011 Paris';
    expect(isHomeCity(home, 'Paris')).toBe(true);
    expect(isHomeCity(home, 'paris')).toBe(true);
    expect(isHomeCity(home, 'Ville de Paris')).toBe(true);
    expect(isHomeCity(home, 'Paris et périphérie')).toBe(true);
    expect(isHomeCity(home, 'Paris intra-muros')).toBe(true);
    // Arrondissement, code postal : toujours la ville seule.
    expect(isHomeCity(home, 'Paris 8e')).toBe(true);
    expect(isHomeCity(home, '75008 Paris')).toBe(true);
    expect(isHomeCity(home, 'Paris 13ème arrondissement')).toBe(true);
    // Une rue, une autre ville : calculé.
    expect(isHomeCity(home, '182 av. de France, 75013 Paris')).toBe(false);
    expect(isHomeCity(home, 'Paris La Défense')).toBe(false);
    expect(isHomeCity(home, 'Lyon')).toBe(false);
    expect(isHomeCity('Saint-Denis', 'Saint Denis')).toBe(true);
    expect(isHomeCity('Toulouse', 'Toulouse')).toBe(true);
    // Une rue qui porte le nom d'une ville n'est pas la ville de départ.
    expect(isHomeCity('12 rue de Lyon, 75012 Paris', 'Lyon')).toBe(false);
    expect(isHomeCity('12 rue de Lyon, 75012 Paris', 'Paris 12e')).toBe(true);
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
