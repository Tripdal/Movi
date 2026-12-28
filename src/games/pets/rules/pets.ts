export type PetId = 'puppy' | 'kitten' | 'bunny' | 'hedgehog' | 'owl' | 'dragon';
export type Treat = 'bone' | 'fish' | 'carrot' | 'berry' | 'acorn' | 'pepper';
export type Hat = 'flowers' | 'bow' | 'party' | 'wizard' | 'crown';
/** What a pet can do on its own, shown at the end of a visit. */
export type Star = 'chase' | 'pounce' | 'hops' | 'roll' | 'flight' | 'smoke';

export interface PetKind {
  id: PetId;
  likes: Treat;
  star: Star;
  /** Length of the fur in metres. */
  fur: number;
  /** Notes of its voice, in Hz. */
  voice: number;
  /** Colour of its name plate. */
  colour: string;
}

export const PETS: readonly PetKind[] = [
  { id: 'hedgehog', likes: 'berry', star: 'roll', fur: 0.016, voice: 720, colour: '#8a5636' },
  { id: 'kitten', likes: 'fish', star: 'pounce', fur: 0.021, voice: 620, colour: '#7d6ab0' },
  { id: 'puppy', likes: 'bone', star: 'chase', fur: 0.024, voice: 380, colour: '#c26f2c' },
  { id: 'dragon', likes: 'pepper', star: 'smoke', fur: 0, voice: 260, colour: '#2f8577' },
  { id: 'bunny', likes: 'carrot', star: 'hops', fur: 0.026, voice: 820, colour: '#4f8a3e' },
  { id: 'owl', likes: 'acorn', star: 'flight', fur: 0.022, voice: 440, colour: '#46728f' },
];
export const TREATS: readonly Treat[] = ['bone', 'fish', 'carrot', 'berry', 'acorn', 'pepper'];
export const HATS: readonly Hat[] = ['flowers', 'bow', 'party', 'wizard', 'crown'];
