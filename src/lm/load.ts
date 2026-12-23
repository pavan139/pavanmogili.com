/**
 * The language model's files, fetched once for the whole page. Every caller gets a model of its
 * own, because a model keeps what it has read.
 */
import metaUrl from '../generated/site-lm.json?url';
import weightsUrl from '../generated/site-lm.bin?url';
import { SiteLm, type LmMeta } from './model';

const fetched = async (url: string): Promise<Response> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};

let files: Promise<[LmMeta, ArrayBuffer]> | null = null;

export async function loadModel(): Promise<SiteLm> {
  files ??= Promise.all([fetched(metaUrl).then((r) => r.json() as Promise<LmMeta>), fetched(weightsUrl).then((r) => r.arrayBuffer())]);
  try {
    return new SiteLm(...(await files));
  } catch (err) {
    // whoever comes next asks for them again
    files = null;
    throw err;
  }
}
