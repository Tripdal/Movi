/** All spells are data. A new one needs a line here, a drawing in `tracking/drawing/templates.ts` and a look in `spellShow.ts`. */
export type SpellId = 'shield' | 'lightning' | 'fire' | 'meteor' | 'wind' | 'ice' | 'vines' | 'slow' | 'heart' | 'wall';
/** How the player fights: with drawn spells, with the magic sword, or sneaking with daggers of shadow. */
export type Style = 'mage' | 'sword' | 'shadow';
/** Where a sword has to come from. */
export type Cut = 'across' | 'down' | 'up';
export type Answer = SpellId | Cut | 'dagger';
export type EnemyKind = 'straw' | 'bucket' | 'umbrella' | 'boss';

export interface Spell {
  id: SpellId;
  /** Name of the shape in the drawing recogniser. */
  shape: string;
  colour: string;
  /** Second colour for sparks. */
  spark: string;
  /** Seconds until it can be used again. */
  rest: number;
  /** Seconds from the drawing to the hit. */
  flight: number;
  /** One enemy, everyone, or the player. */
  reach: 'one' | 'all' | 'self';
  /** Seconds of protection. */
  guards?: number;
  /** Seconds during which everybody else is slow. */
  slows?: number;
  /** Fireflies that come back. */
  heals?: number;
  /** The creatures that cannot stand it. */
  beats?: EnemyKind[];
}

export const SPELLS: Record<SpellId, Spell> = {
  shield: { id: 'shield', shape: 'circle', colour: '#ffcf5a', spark: '#fff0b8', rest: 2.5, flight: 0, reach: 'self', guards: 4.5 },
  lightning: { id: 'lightning', shape: 'zigzag', colour: '#b9a4ff', spark: '#eee8ff', rest: 0.5, flight: 0.28, reach: 'one', beats: ['bucket'] },
  fire: { id: 'fire', shape: 'triangle', colour: '#ff8a34', spark: '#ffd27a', rest: 0.5, flight: 0.55, reach: 'one', beats: ['straw'] },
  meteor: { id: 'meteor', shape: 'spiral', colour: '#ff5fa8', spark: '#ffc2dd', rest: 7, flight: 1.1, reach: 'all' },
  wind: { id: 'wind', shape: 'vee', colour: '#7df0c8', spark: '#defff2', rest: 0.5, flight: 0.45, reach: 'one', beats: ['umbrella'] },
  ice: { id: 'ice', shape: 'caret', colour: '#6fd6ff', spark: '#e6f9ff', rest: 0.5, flight: 0.4, reach: 'one', beats: ['bucket', 'umbrella'] },
  vines: { id: 'vines', shape: 'snake', colour: '#8fdc4f', spark: '#e2ffb8', rest: 0.5, flight: 0.5, reach: 'one', beats: ['straw', 'umbrella'] },
  slow: { id: 'slow', shape: 'eight', colour: '#8f9bff', spark: '#dfe3ff', rest: 9, flight: 0, reach: 'self', slows: 6 },
  heart: { id: 'heart', shape: 'heart', colour: '#ff7d8e', spark: '#ffd9dd', rest: 9, flight: 0, reach: 'self', heals: 6 },
  wall: { id: 'wall', shape: 'square', colour: '#e0b27a', spark: '#ffeccb', rest: 7, flight: 0, reach: 'self', guards: 9 },
};

/** What a new mage knows. At most five spells are ready at a time. */
export const STARTER: SpellId[] = ['shield', 'lightning', 'fire', 'meteor', 'wind'];

/** The chosen spells out of those the player knows. There is always one that can win a fight. */
export function atHand(known: readonly SpellId[], chosen: readonly SpellId[]): SpellId[] {
  const mine = known.filter((id) => chosen.includes(id));
  if (mine.length === 0) return [...STARTER];
  return mine.some((id) => SPELLS[id].reach !== 'self') ? mine : [...mine.slice(0, 4), 'fire'];
}

export const spellOf = (shape: string | null): Spell | null => Object.values(SPELLS).find((s) => s.shape === shape) ?? null;

/** The spell a creature cannot stand, out of those the player has with them. Any other attack will do if there is none. */
export function feared(kind: EnemyKind, equipped: readonly SpellId[]): SpellId {
  return equipped.find((id) => SPELLS[id].beats?.includes(kind)) ?? equipped.find((id) => SPELLS[id].reach === 'one') ?? equipped.find((id) => SPELLS[id].reach === 'all') ?? 'fire';
}

/** A bucket protects from above, straw is chopped, and an umbrella is open below. */
export const OPEN_SIDE: Record<Exclude<EnemyKind, 'boss'>, Cut> = { bucket: 'across', straw: 'down', umbrella: 'up' };
export const CUTS: Cut[] = ['across', 'down', 'up'];

export interface Stop {
  /** Place on the road, in metres from the village. */
  at: number;
  wave: EnemyKind[];
  /** Spell that is shown and tried before the first enemy comes. */
  teaches?: SpellId;
}

export const QUEST: Stop[] = [
  { at: 26, wave: ['straw', 'straw'], teaches: 'fire' },
  { at: 48, wave: ['bucket', 'bucket', 'straw'], teaches: 'lightning' },
  { at: 70, wave: ['umbrella', 'umbrella', 'bucket'], teaches: 'wind' },
  { at: 92, wave: ['straw', 'bucket', 'umbrella', 'straw', 'umbrella'], teaches: 'meteor' },
  { at: 118, wave: ['boss'] },
];
