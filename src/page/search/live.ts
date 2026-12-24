/**
 * What the search is reading at the moment, for the wall of tiles under the search field
 * (src/wall/rigs/passages.ts). The search and the wall load separately and in either order, so
 * the last reading is kept for whoever comes second.
 */
export interface Reading {
  /** how well each passage matches what stands in the field, in the order of the corpus; null when the field is empty */
  scores: Float32Array | null;
  /** the passages that are quoted on the page, the best match first */
  quoted: readonly number[];
  /** the quotes answer what stands in the field: nothing was typed since */
  answered: boolean;
}

let last: Reading = { scores: null, quoted: [], answered: false };
const watching = new Set<(r: Reading) => void>();

export function publish(reading: Reading): void {
  last = reading;
  for (const tell of watching) tell(reading);
}

/** Calls back with the last reading, and with each one after it. Returns a function that ends it. */
export function watch(tell: (r: Reading) => void): () => void {
  watching.add(tell);
  tell(last);
  return () => void watching.delete(tell);
}
