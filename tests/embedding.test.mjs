/**
 * The map of passages that the retrieval instrument shows is made by hand from the corpus the
 * search reads (scripts/embed.py). If the corpus changes, the map has to be made again.
 *
 *   node --test tests/embedding.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/generated/${name}.json`, import.meta.url)));
const corpus = read('corpus');
const map = read('embedding');

test('the map has every passage of the corpus, README by README', () => {
  const counts = new Map();
  for (const { repo } of corpus.passages) counts.set(repo, (counts.get(repo) ?? 0) + 1);
  assert.deepEqual(map.repos, [...counts]);
  assert.equal(map.passages.length, corpus.passages.length * 3);
});

test('every question is joined to passages that exist, the nearest one first', () => {
  for (const { text, nearest } of map.questions) {
    assert.ok(nearest.length >= 5, text);
    for (const [i, percent] of nearest) assert.ok(corpus.passages[i] && percent > 0 && percent <= 100, text);
    assert.deepEqual(nearest, [...nearest].sort((a, b) => b[1] - a[1]), text);
  }
});
