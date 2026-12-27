import { STARTER, type SpellId } from './spells';

/** What stands in the village. Lives in the storage of the browser. */
export interface VillageState {
  /** Finished pieces, for example `houseA-roofL`. */
  built: string[];
  /** Pieces that were won and wait to be used. */
  pieces: number;
  quests: number;
}

export const BUILDINGS = [
  { id: 'houseA', pieces: ['base', 'walls', 'frame', 'roofL', 'roofR', 'chimney'] },
  { id: 'houseB', pieces: ['base', 'walls', 'frame', 'roofL', 'roofR', 'chimney'] },
] as const;

export const isBuilt = (v: VillageState, building: string): boolean => {
  const found = BUILDINGS.find((b) => b.id === building);
  return !!found && found.pieces.every((p) => v.built.includes(`${building}-${p}`));
};

const firstGap = (v: VillageState) => {
  for (const { id, pieces } of BUILDINGS) for (const piece of pieces) if (!v.built.includes(`${id}-${piece}`)) return { building: id, piece };
  return null;
};

/** The piece to place next, or null when there is nothing to place. */
export const nextPiece = (v: VillageState) => (v.pieces > 0 ? firstGap(v) : null);

/** The reward for a finished quest: enough for the building in progress. */
export function pay(v: VillageState): VillageState {
  const gap = firstGap(v);
  const missing = gap ? BUILDINGS.find((b) => b.id === gap.building)!.pieces.filter((p) => !v.built.includes(`${gap.building}-${p}`)).length : 0;
  return { ...v, pieces: missing, quests: v.quests + 1 };
}

export function place(v: VillageState): VillageState {
  const next = nextPiece(v);
  return next ? { ...v, pieces: v.pieces - 1, built: [...v.built, `${next.building}-${next.piece}`] } : v;
}

/** A finished house brings its people back, and they know spells of their own. */
const PAGES: Record<string, SpellId[]> = { houseA: ['ice', 'slow', 'heart'], houseB: ['vines', 'wall'] };

export const spellbook = (v: VillageState): SpellId[] => [...STARTER, ...BUILDINGS.flatMap(({ id }) => (isBuilt(v, id) ? PAGES[id]! : []))];
