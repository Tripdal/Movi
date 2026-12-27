/** All spells are data. A new one needs a line here, a drawing in `tracking/drawing/templates.ts` and a look in `spellShow.ts`. */
export type SpellId = 'shield' | 'lightning' | 'fire' | 'meteor' | 'wind';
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
}

export const SPELLS: Record<SpellId, Spell> = {
  shield: { id: 'shield', shape: 'circle', colour: '#ffcf5a', spark: '#fff0b8', rest: 2.5, flight: 0, reach: 'self', guards: 4.5 },
  lightning: { id: 'lightning', shape: 'zigzag', colour: '#b9a4ff', spark: '#eee8ff', rest: 0.5, flight: 0.28, reach: 'one' },
  fire: { id: 'fire', shape: 'triangle', colour: '#ff8a34', spark: '#ffd27a', rest: 0.5, flight: 0.55, reach: 'one' },
  meteor: { id: 'meteor', shape: 'spiral', colour: '#ff5fa8', spark: '#ffc2dd', rest: 7, flight: 1.1, reach: 'all' },
  wind: { id: 'wind', shape: 'vee', colour: '#7df0c8', spark: '#defff2', rest: 0.5, flight: 0.45, reach: 'one' },
};

/** What a new mage knows. At most five spells are ready at a time. */
export const STARTER: SpellId[] = ['shield', 'lightning', 'fire', 'meteor', 'wind'];

export const spellOf = (shape: string | null): Spell | null => Object.values(SPELLS).find((s) => s.shape === shape) ?? null;

export const FEARS: Record<Exclude<EnemyKind, 'boss'>, SpellId> = { straw: 'fire', bucket: 'lightning', umbrella: 'wind' };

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
