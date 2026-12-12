// The nine film studios (0.25.0, #683): word plays on real ones. A studio supplies films, documentaries or both
// to whoever holds its exclusive contract. Prices and lengths are in FILM_STUDIOS (config/balance.ts); the rules in sim/filmStudios.ts.
// ("Film studio" and not "studio": a studio is a room where shows are made.)

export type StudioTier = 'big' | 'medium' | 'small';

export type StudioGenre = 'movies' | 'documentary';

export interface FilmStudio {
  id: string;
  name: string;
  tier: StudioTier;
  genres: readonly StudioGenre[];
  /** The most titles the studio will put in a contract. The fewest and the steps come from the tier (FILM_STUDIOS.titles). */
  catalogue: number;
  /** The range of quality its titles are drawn from (before the lowest quality of the year lifts it). */
  quality: readonly [number, number];
  /** Times the tier's price per airing (1 when missing). A documentary costs the market about 0.4 of what a film does, so the documentary-only studios ask that (#687). */
  priceFactor?: number;
}

/** What a documentary-only studio asks of the tier price: the market's documentary to film price ratio (400 against 1,250). */
const DOCUMENTARY_PRICE = 0.4;

export const FILM_STUDIO_LIST: readonly FilmStudio[] = [
  { id: 'gmg', name: 'GMG', tier: 'big', genres: ['movies', 'documentary'], catalogue: 300, quality: [0.65, 0.95] },
  { id: 'sheep17', name: '17th Century Sheep', tier: 'big', genres: ['movies'], catalogue: 300, quality: [0.6, 0.95] },
  { id: 'warmerSisters', name: 'Warmer Sisters', tier: 'big', genres: ['movies', 'documentary'], catalogue: 250, quality: [0.6, 0.9] },
  { id: 'paramountain', name: 'Paramountain', tier: 'medium', genres: ['movies'], catalogue: 150, quality: [0.5, 0.8] },
  { id: 'univershal', name: 'Univershal', tier: 'medium', genres: ['movies', 'documentary'], catalogue: 120, quality: [0.45, 0.8] },
  { id: 'geograffiti', name: 'National Geograffiti', tier: 'medium', genres: ['documentary'], catalogue: 100, quality: [0.5, 0.8], priceFactor: DOCUMENTARY_PRICE },
  { id: 'miramaxi', name: 'Miramaxi', tier: 'small', genres: ['movies'], catalogue: 60, quality: [0.4, 0.65] },
  { id: 'a2447', name: 'A24/7', tier: 'small', genres: ['movies'], catalogue: 50, quality: [0.4, 0.65] },
  { id: 'discovelry', name: 'Discovelry', tier: 'small', genres: ['documentary'], catalogue: 40, quality: [0.35, 0.6], priceFactor: DOCUMENTARY_PRICE },
];

export const getFilmStudio = (id: string): FilmStudio => {
  const studio = FILM_STUDIO_LIST.find((s) => s.id === id);
  if (!studio) throw new Error(`Unknown film studio: ${id}`);
  return studio;
};
