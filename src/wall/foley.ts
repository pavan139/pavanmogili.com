/**
 * What the parts of each instrument are heard as. All of them are made of metal, so what has to
 * tell one instrument from the next is not the material but the thing: type that is set into a
 * stick, a lid that closes on its own air, a bolt that runs in oil; and what it comes to lie on.
 * No surface says that. So every instrument has a row here, and neighbors on the page share
 * neither their main voice nor their ground.
 *
 * A row says what the larger parts are heard as (`main`) and names only the exceptions. ear.ts
 * reads the shape of a part and its finish, and `heardAs` goes from the most particular entry to
 * the most general. An instrument can get new parts and still sounds like itself.
 */
import type { Hit, Shape, Stuff } from './ear';
import type { Bed, Thing } from './takes';

/** a thing, and how loud it is in dB. What an instrument is about is at 0, everything else below. */
type Cast = readonly [thing: Thing, db: number];
/** At this and below it is not played at all. */
export const SILENT = -60;

type Row = {
  /** what things land on here */
  bed: Bed;
  main: Cast;
  /** parts of which there are a great many (`main`, only softer, if not given) */
  crowd?: Cast;
  /** what it asks for by itself: see Note in sound.ts */
  asks?: readonly (number | Thing)[];
} & { [part in Shape | Stuff | `${Stuff} ${Shape}`]?: Cast };

/** (in the order of the page) */
const TABLE: Record<string, Row> = {
  // The sign: a ball in its grooves, a note for every ring it hops over, and the cup. All of it
  // hangs on wires and swings, so it asks for what matters, and the rest is hardly heard.
  offer: { bed: 'leather', main: ['slab', -17], ball: ['ball', -99], red: ['latch', -99], 'light block': ['key', -8], 'light turn': ['slab', -17], 'dark turn': ['slab', -99], asks: ['latch', 2, 4, 5, 6, 7, 8, 9, 10, 'ball', 'cup'] },
  // type set into a composing stick, over the patter of a few hundred pins
  model: { bed: 'stick', main: ['type', 0], crowd: ['pin', -3], rod: ['notch', -14], steel: ['gauge', -8] },
  // editions that a cam lifts, the page that is drawn out of one, and the letters it is held against
  plandesk: { bed: 'leather', main: ['slab', 0], sheet: ['shim', -2], 'red sheet': ['shim', -2], tile: ['shim', -6], red: ['latch', -5], block: ['notch', -8], 'light turn': ['notch', -8] },
  // steel balls that a comb rolls over the others, and the caliper that closes on them
  lineages: { bed: 'felt', main: ['gauge', -2], ball: ['ball', 0], 'red ball': ['ball', 0], gear: ['tooth', -21] },
  // the plugs that a row of cams lifts one after the other, and the four gates
  turtledove: { bed: 'case', main: ['blade', 0], turn: ['blade', 0], plate: ['plug', -1], 'dark turn': ['plug', -3], sheet: ['iron', -4], rod: ['latch', -9] },
  // the carriage comes to rest at a stop like a weight put down on leather
  path: { bed: 'leather', main: ['weight', -1], red: ['weight', 0], crowd: ['pin', -8] },
  // thin sheets let down onto a carrier that runs on rails
  request: { bed: 'case', main: ['plug', -6], tile: ['shim', -1], red: ['plug', -4], dark: ['latch', -8], steel: ['latch', -9], crowd: ['pin', -10], turn: ['latch', -10] },
  // hundreds of thin rods, and the red one
  retrieval: { bed: 'chest', main: ['rod', -5], crowd: ['rod', -4], red: ['rod', 0] },
  // records laid over each other, and the stylus that rides up on them
  'temporal-rag': { bed: 'plate', main: ['notch', -8], red: ['ring', 0], sheet: ['ring', -2], plate: ['ring', -2], turn: ['notch', -6] },
  // eight lids that open and close
  'hard-negative-retrieval': { bed: 'chest', main: ['lid', -4], 'dark turn': ['lid', 0], dark: ['lid', 0], rod: ['latch', -8], red: ['notch', -7] },
  // a press, and the blocks it closes on
  inference: { bed: 'rubber', main: ['iron', 0], light: ['gauge', -4], 'steel rod': ['iron', -8], tile: ['latch', -8], gear: ['tooth', -20], turn: ['iron', -12] },
  // steel balls dropped into tubes
  'speculative-decoding': { bed: 'tube', main: ['latch', -9], ball: ['ball', 0], 'red ball': ['ball', 0], turn: ['latch', -11] },
  // the keys of a heavy machine, and the bars that hold them back
  'constrained-generation': { bed: 'leather', main: ['key', 0], tile: ['latch', -8], rod: ['latch', -7], steel: ['latch', -8], gear: ['tooth', -18], turn: ['latch', -9] },
  // small balls that are dealt out onto a thin pan
  'model-router': { bed: 'pan', main: ['latch', -7], ball: ['ball', 0], red: ['latch', -4] },
  // heavier balls that a wheel takes over and lays down on felt
  servegate: { bed: 'felt', main: ['boule', -7], crowd: ['boule', -2], light: ['boule', 0], ball: ['boule', 0], rod: ['latch', -10], gear: ['tooth', -7], turn: ['tooth', -9] },
  // a chain of small plates, a field of pins, and the heads that read them
  'pixel-to-program': { bed: 'case', main: ['notch', -7], 'steel rod': ['chain', 0], 'light rod': ['notch', -10], crowd: ['pin', -6], turn: ['chain', -11] },
  // brass pins in a lock, and the key
  agents: { bed: 'plate', main: ['brass', -1], rod: ['brass', 0], red: ['bolt', -2], plate: ['bolt', -2], tile: ['brass', -6], gear: ['tooth', -12], turn: ['latch', -9] },
  // the knife of a big switch between its springs, and a plug
  product: { bed: 'rubber', main: ['plug', 0], red: ['plug', 0], crowd: ['pin', -7], tile: ['notch', -7], sheet: ['shim', -7], ball: ['puck', -5], turn: ['plug', -7] },
  // a bar that a spring pushes home, and the pawls that take two ratchet wheels along
  'capability-guard': { bed: 'plate', main: ['bolt', 0], gear: ['tooth', -8], rod: ['latch', -7], tile: ['latch', -8], sheet: ['shim', -8], turn: ['bolt', -5], asks: ['latch'] },
  // what a chain sets down in front of a slide, and the balance that the slide turns
  'resilient-agent-runtime': { bed: 'leather', main: ['coin', 0], rod: ['latch', -7], steel: ['latch', -7], turn: ['latch', -10] },
  // weighted pieces with a felt foot, and the walls that two arms set down at once
  'agent-arena': { bed: 'plate', main: ['pawn', 0], crowd: ['pin', -9], rod: ['pawn', -7], tile: ['pin', -9] },
  // a wheel that goes on by a sixth of a turn and stands still again, like the film in a camera
  'tool-calling-lab': { bed: 'chest', main: ['latch', -4], plate: ['latch', 0], sheet: ['shim', -4], red: ['weight', -3], light: ['notch', -8], turn: ['latch', -9] },
  // flat plates laid on felt, and the gate
  evaluation: { bed: 'felt', main: ['iron', -2], plate: ['plate', 0], tile: ['plate', 0], crowd: ['pin', -9], rod: ['lath', -8], steel: ['pin', -9], turn: ['notch', -13] },
  // the pins of a turning disk that a roller presses in, a note for every field that is done as in a
  // music box, and the gate
  'agent-regression': { bed: 'stick', main: ['latch', -4], crowd: ['key', -4], rod: ['key', 0], 'light block': ['key', -4], tile: ['latch', 0], gear: ['tooth', -20], turn: ['latch', -9], asks: [2, 3, 4, 5, 6, 7, 8, 9] },
  // a ratchet wheel that a cylinder moves on by a tooth, on rubber feet
  'drift-sentinel': { bed: 'rubber', main: ['puck', -1], rod: ['puck', -3], turn: ['puck', -7] },
  // ground blocks that glide onto each other
  'model-ledger': { bed: 'plate', main: ['gauge', 0], crowd: ['shim', -11], steel: ['weight', -8], dark: ['weight', -6], rod: ['gauge', -4], tile: ['shim', -11], gear: ['tooth', -18] },
  // a cover of nested plates, and the trays that it lets out
  chronofeature: { bed: 'case', main: ['latch', -4], crowd: ['lath', -14], rod: ['lath', 0], plate: ['lath', -2], red: ['latch', -2], turn: ['lath', -13] },
  // a platform that climbs its rack row by row, and the batch that goes up as one
  'incremental-lakehouse': { bed: 'leather', main: ['bolt', -2], rod: ['bolt', 0], red: ['bolt', 0], plate: ['slab', -4], block: ['latch', -5] },
  // toothed bars that turn a wheel by their weight in teeth, and a shutter
  eventflow: { bed: 'pan', main: ['weight', 0], block: ['latch', -9], rod: ['notch', -11] },
  // pegs let into holes they just fit
  'query-forge': { bed: 'tube', main: ['peg', -1.5], crowd: ['pin', -8], rod: ['latch', -10] },
  // slides that cranks move in their guides, and the weights that hang on them
  'quorum-lab': { bed: 'case', main: ['chain', -2], rod: ['gauge', -1], plate: ['gauge', 0], red: ['chain', 0], gear: ['tooth', -16], turn: ['latch', -9] },
  // hundreds of small caps, and the head that runs over them
  passages: { bed: 'chest', main: ['plug', -4], crowd: ['lid', -6] },
  // the ring of a diver's watch, which clicks from flute to flute
  portrait: { bed: 'case', main: ['notch', -8], gear: ['tooth', -4], turn: ['notch', -10] },
  // the type once more, running up against a buffer
  end: { bed: 'stick', main: ['type', 0], steel: ['puck', 0], dark: ['puck', -4] },
  // the carriage in the margin: its wheels run out as the page comes to rest, like the crown of a watch
  lift: { bed: 'case', main: ['notch', -99], turn: ['notch', -99], gear: ['tooth', 1] },
};
const PLAIN: Row = { bed: 'leather', main: ['weight', -4] };

/** What these are heard as wherever the row says nothing else. A light part that turns is a drum
    with letters on it. */
const TOOTH: Cast = ['tooth', -19];
const DRUM: Cast = ['notch', -12];
const TURN: Cast = ['latch', -11];
/** So many copies are a crowd, whatever their shape; and so many, if they are small. A word on its
    tile is not one of a crowd. */
const MANY = 240;
const SOME = 40;
const SMALL = 14;
/** what is small and only there once or a few times is a detail: softer by so many dB for each unit */
const FEW = 12;
const SOFTER = 2.5;

export interface Heard {
  thing: Thing;
  bed: Bed;
  /** in dB, 0 for what the instrument is about */
  loud: number;
}
/** What to hear when this part of the instrument `name` touches something. */
export function heardAs(name: string, h: Pick<Hit, 'stuff' | 'shape' | 'size' | 'copies'>): Heard {
  const row = TABLE[name] ?? PLAIN;
  const { stuff, shape, size, copies } = h;
  const usual = shape === 'gear' ? TOOTH : shape !== 'turn' ? undefined : stuff === 'light' ? DRUM : (row.turn ?? TURN);
  const many = shape !== 'ball' && shape !== 'turn' && (copies > MANY || (copies > SOME && size < SMALL)) ? (row.crowd ?? [row.main[0], row.main[1] - 6] as const) : undefined;
  const [thing, loud] = many ?? row[`${stuff} ${shape}`] ?? (stuff === 'red' ? row.red : undefined) ?? (usual === DRUM ? DRUM : row[shape]) ?? usual ?? row[stuff] ?? row.main;
  return { thing, bed: row.bed, loud: copies > FEW ? loud : loud - Math.max(0, SMALL - size) * SOFTER };
}

export const askedBy = (name: string): readonly (number | Thing)[] => TABLE[name]?.asks ?? [];
export const bedOf = (name: string): Bed => (TABLE[name] ?? PLAIN).bed;
export const NAMES = Object.keys(TABLE);
