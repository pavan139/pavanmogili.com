/**
 * The small language model of the homepage, run from the committed weights by the engine the
 * page uses. Fed each term, it has to write that term's definition word for word.
 *
 *   node --test tests/site-lm.test.mjs
 *
 * If a definition in src/content.ts has changed, train again: scripts/site_lm/train.py
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { concepts } from '../src/content.ts';
import { SiteLm } from '../src/lm/model.ts';

const file = (name) => readFileSync(new URL(`../src/generated/${name}`, import.meta.url));
const bin = file('site-lm.bin');
const lm = new SiteLm(JSON.parse(file('site-lm.json')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const { layers, heads, ctx, vocab, end } = lm.config;

/** Feeds a term, then always the most likely next token, until the end token. */
function write(term, onStep = () => {}) {
  lm.reset();
  let step;
  for (const id of lm.encode(term)) step = lm.feed(id);
  const out = [];
  while (step.top[0] !== end && step.pos < ctx - 1) {
    onStep(step);
    out.push(step.top[0]);
    step = lm.feed(step.top[0]);
  }
  onStep(step);
  return out;
}

test('every text survives encode and decode', () => {
  for (const { term, plain } of concepts) for (const text of [term, plain]) assert.equal(lm.decode(lm.encode(text)), text);
  assert.equal(lm.decode(lm.encode('a model\u00e9 \u2603')), 'a model ', 'characters outside the texts are left out');
});

test('greedy decoding writes every definition word for word', (t) => {
  let gap = Infinity;
  const tops = [];
  let written = 0;
  for (const { term, plain } of concepts) {
    const out = write(term, ({ probs, top }) => {
      // the difference of two logits is the log of the ratio of their probabilities
      gap = Math.min(gap, Math.log(probs[top[0]] / probs[top[1]]));
      tops.push(probs[top[0]]);
    });
    assert.equal(lm.decode(out), plain, term);
    assert.deepEqual(out, lm.encode(plain), `${term}: the same tokens as in training`);
    written++;
  }
  tops.sort((a, b) => a - b);
  const at = (q) => tops[Math.floor(q * (tops.length - 1))].toFixed(2);
  t.diagnostic(`${written} of ${concepts.length} definitions, smallest logit gap ${gap.toFixed(2)}`);
  t.diagnostic(`top probability: lowest ${at(0)}, median ${at(0.5)}, highest ${at(1)}`);
  assert.ok(gap > 0.5, `a gap of ${gap} could flip on a device that rounds differently`);
});

test('the views hold what they say', () => {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  for (const { term } of concepts) {
    write(term, ({ pos, attn, mlp, probs, top }) => {
      for (let h = 0; h < layers * heads; h++) {
        const row = attn.subarray(h * ctx, (h + 1) * ctx);
        assert.ok(Math.abs(sum(row.subarray(0, pos + 1)) - 1) < 1e-4, 'attention adds up to 1');
        assert.equal(sum(row.subarray(pos + 1)), 0, 'and there is none on tokens to come');
      }
      assert.ok(mlp.every((a) => a >= 0 && Number.isFinite(a)));
      assert.ok(Math.abs(sum(probs) - 1) < 1e-4, 'probabilities add up to 1');
      const best = Array.from({ length: vocab }, (_, i) => i).sort((a, b) => probs[b] - probs[a] || a - b);
      assert.deepEqual([...top], best.slice(0, top.length));
    });
  }
});

test('the third head of layer 4 looks one token back', (t) => {
  // (README.md says so, and on the first screen its high keys form a diagonal)
  const head = 3 * heads + 2;
  let sum = 0;
  let steps = 0;
  for (const { term } of concepts) {
    write(term, ({ pos, attn }) => {
      sum += attn[head * ctx + pos - 1];
      steps++;
    });
  }
  t.diagnostic(`${((100 * sum) / steps).toFixed(1)}% of its attention goes there, on average over ${steps} steps`);
  assert.ok(sum / steps > 0.9);
});

test('reset forgets everything', () => {
  const run = () => {
    const seen = [];
    write(concepts[0].term, ({ probs }) => seen.push([...probs]));
    return seen;
  };
  const first = run();
  write(concepts[5].term);
  assert.deepEqual(run(), first);
});
