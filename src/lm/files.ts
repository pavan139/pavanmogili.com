/** The language model's files, its words and its weights, fetched once for the whole page. */
import metaUrl from '../generated/site-lm.json?url';
import weightsUrl from '../generated/site-lm.bin?url';
import type { LmMeta } from './model';

const fetched = async (url: string): Promise<Response> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};

let files: Promise<[LmMeta, ArrayBuffer]> | null = null;

export function modelFiles(): Promise<[LmMeta, ArrayBuffer]> {
  return (files ??= Promise.all([fetched(metaUrl).then((r) => r.json() as Promise<LmMeta>), fetched(weightsUrl).then((r) => r.arrayBuffer())]).catch((err) => {
    // whoever comes next asks for them again
    files = null;
    throw err;
  }));
}
