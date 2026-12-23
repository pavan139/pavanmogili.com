/**
 * A small transformer language model that runs in the page.
 *
 * scripts/site_lm/train.py taught it the definitions in src/content.ts by heart: fed a term,
 * it predicts the definition one token at a time. This is the forward pass, and it keeps what
 * it computed on the way (attention, activations, probabilities), so what the page draws are
 * the numbers the model used.
 *
 * Each layer does two things to the vector x that stands for the current token:
 *   x += out * attention(norm(x))     mixes in what earlier tokens hold
 *   x += down * relu(up * norm(x))    the feed-forward part
 * The norm divides by the root mean square, positions are rotary, and the output layer is the
 * embedding table again. The keys and values of earlier tokens are kept, so nothing is
 * computed twice.
 */

export interface LmConfig {
  layers: number;
  heads: number;
  dim: number;
  ff: number;
  vocab: number;
  ctx: number;
  params: number;
  end: number;
}

/** What site-lm.json holds. */
export interface LmMeta {
  config: LmConfig;
  /** the feed-forward nonlinearity, 'relu' */
  activation: string;
  /** base of the rotary frequencies */
  theta: number;
  /** per layer, the activation to show as 1 (the 99th percentile over the texts) */
  strong: number[];
  pieces: string[];
  /** int8 matrices in site-lm.bin: at byte `at`, one float32 scale per row, then the rows */
  tensors: { name: string; rows: number; cols: number; at: number }[];
}

export interface StepView {
  /** index of the token just fed */
  pos: number;
  /** attention of that token over positions 0..pos: attn[(layer * heads + head) * ctx + j] */
  attn: Float32Array;
  /** feed-forward activations after the nonlinearity, layers * ff, scaled so 1 is a strong activation */
  mlp: Float32Array;
  /** next-token probabilities */
  probs: Float32Array;
  /** ids of the 12 most likely next tokens, best first */
  top: Int32Array;
}

interface Layer {
  qkv: Float32Array;
  out: Float32Array;
  up: Float32Array;
  down: Float32Array;
  /** ctx * dim each: one row per token read so far */
  keys: Float32Array;
  values: Float32Array;
}

const TOP = 12;
/** A word with the space before it, one other character (same), or a space on its own. */
const WORD = / ?[A-Za-z’]+| ?[^A-Za-z’ ]| /g;

/** out = matrix * x, the matrix stored row by row */
function multiply(matrix: Float32Array, x: Float32Array, out: Float32Array): void {
  const cols = x.length;
  for (let r = 0, i = 0; r < out.length; r++) {
    let sum = 0;
    for (let c = 0; c < cols; c++) sum += matrix[i++] * x[c];
    out[r] = sum;
  }
}

/** out = x divided by its root mean square */
function normalize(x: Float32Array, out: Float32Array): void {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  const scale = 1 / Math.sqrt(sum / x.length + 1e-6);
  for (let i = 0; i < x.length; i++) out[i] = x[i] * scale;
}

/** Turns n scores, from index `at` on, into weights that add up to 1. */
function softmax(v: Float32Array, at: number, n: number): void {
  let max = -Infinity;
  for (let i = at; i < at + n; i++) if (v[i] > max) max = v[i];
  let sum = 0;
  for (let i = at; i < at + n; i++) sum += v[i] = Math.exp(v[i] - max);
  for (let i = at; i < at + n; i++) v[i] /= sum;
}

export class SiteLm {
  readonly config: LmConfig;
  /** the text of each token, as shown (a leading space is part of the piece) */
  readonly pieces: string[];

  private readonly ids = new Map<string, number>();
  private readonly longest: number;
  private readonly embed: Float32Array;
  private readonly layers: Layer[] = [];
  private readonly strong: number[];
  private readonly cos: Float32Array;
  private readonly sin: Float32Array;
  // working memory, allocated once: feed() runs inside an animation frame
  private readonly x: Float32Array;
  private readonly normed: Float32Array;
  private readonly qkv: Float32Array;
  private readonly mixed: Float32Array;
  private readonly delta: Float32Array;
  private readonly hidden: Float32Array;
  private readonly view: StepView;
  private count = 0;

  constructor(meta: LmMeta, weights: ArrayBuffer) {
    const { layers, heads, dim, ff, vocab, ctx, end } = meta.config;
    if (meta.activation !== 'relu') throw new Error(`This engine has no ${meta.activation} activation.`);
    this.config = meta.config;
    this.pieces = meta.pieces;
    this.strong = meta.strong;
    for (let i = 0; i < vocab; i++) if (i !== end) this.ids.set(meta.pieces[i], i);
    this.longest = Math.max(...[...this.ids.keys()].map((p) => p.length));

    const matrices = new Map(meta.tensors.map((t) => [t.name, dequantize(weights, t.at, t.rows, t.cols)]));
    const matrix = (name: string): Float32Array => {
      const m = matrices.get(name);
      if (!m) throw new Error(`The model file has no matrix named ${name}.`);
      return m;
    };
    this.embed = matrix('embed');
    for (let l = 0; l < layers; l++) {
      this.layers.push({
        qkv: matrix(`${l}.qkv`),
        out: matrix(`${l}.out`),
        up: matrix(`${l}.up`),
        down: matrix(`${l}.down`),
        keys: new Float32Array(ctx * dim),
        values: new Float32Array(ctx * dim),
      });
    }

    const size = dim / heads;
    const half = size / 2;
    this.cos = new Float32Array(ctx * half);
    this.sin = new Float32Array(ctx * half);
    for (let pos = 0; pos < ctx; pos++) {
      for (let i = 0; i < half; i++) {
        const angle = pos * meta.theta ** ((-2 * i) / size);
        this.cos[pos * half + i] = Math.cos(angle);
        this.sin[pos * half + i] = Math.sin(angle);
      }
    }

    this.x = new Float32Array(dim);
    this.normed = new Float32Array(dim);
    this.qkv = new Float32Array(3 * dim);
    this.mixed = new Float32Array(dim);
    this.delta = new Float32Array(dim);
    this.hidden = new Float32Array(ff);
    this.view = {
      pos: -1,
      attn: new Float32Array(layers * heads * ctx),
      mlp: new Float32Array(layers * ff),
      probs: new Float32Array(vocab),
      top: new Int32Array(TOP),
    };
  }

  /** The longest piece that fits, again and again, as in training. Unknown characters are left out. */
  encode(text: string): number[] {
    const out: number[] = [];
    for (const word of text.match(WORD) ?? []) {
      for (let i = 0; i < word.length; ) {
        let n = Math.min(this.longest, word.length - i);
        let id = this.ids.get(word.slice(i, i + n));
        while (id === undefined && n > 1) id = this.ids.get(word.slice(i, i + --n));
        if (id !== undefined) out.push(id);
        i += n;
      }
    }
    return out;
  }

  /** The text of some tokens. The end token has none. */
  decode(ids: ArrayLike<number>): string {
    let text = '';
    for (let i = 0; i < ids.length; i++) if (ids[i] !== this.config.end) text += this.pieces[ids[i]];
    return text;
  }

  /** forget everything read so far */
  reset(): void {
    this.count = 0;
    this.view.pos = -1;
    this.view.attn.fill(0); // so that positions after the current one always read 0
  }

  /** feed one token; the returned views are reused by the next call */
  feed(id: number): StepView {
    const { layers, heads, dim, ff, vocab, ctx } = this.config;
    const { x, normed, qkv, mixed, delta, hidden, view } = this;
    const pos = this.count;
    if (pos >= ctx) throw new RangeError(`The model reads at most ${ctx} tokens. Call reset() first.`);
    if (!(id >= 0 && id < vocab)) throw new RangeError(`There is no token with the id ${id}.`);

    for (let i = 0; i < dim; i++) x[i] = this.embed[id * dim + i];
    const size = dim / heads;
    const shrink = 1 / Math.sqrt(size);

    for (let l = 0; l < layers; l++) {
      const layer = this.layers[l];
      const { keys, values } = layer;

      normalize(x, normed);
      multiply(layer.qkv, normed, qkv); // the query, then the key, then the value
      this.rotate(pos, 0);
      this.rotate(pos, dim);
      for (let i = 0; i < dim; i++) {
        keys[pos * dim + i] = qkv[dim + i];
        values[pos * dim + i] = qkv[2 * dim + i];
      }
      mixed.fill(0);
      for (let h = 0; h < heads; h++) {
        const from = h * size;
        const row = (l * heads + h) * ctx;
        for (let j = 0; j <= pos; j++) {
          let score = 0;
          for (let i = from; i < from + size; i++) score += qkv[i] * keys[j * dim + i];
          view.attn[row + j] = score * shrink;
        }
        softmax(view.attn, row, pos + 1);
        for (let j = 0; j <= pos; j++) {
          const weight = view.attn[row + j];
          for (let i = from; i < from + size; i++) mixed[i] += weight * values[j * dim + i];
        }
      }
      multiply(layer.out, mixed, delta);
      for (let i = 0; i < dim; i++) x[i] += delta[i];

      normalize(x, normed);
      multiply(layer.up, normed, hidden);
      for (let i = 0; i < ff; i++) {
        if (hidden[i] < 0) hidden[i] = 0;
        view.mlp[l * ff + i] = hidden[i] / this.strong[l];
      }
      multiply(layer.down, hidden, delta);
      for (let i = 0; i < dim; i++) x[i] += delta[i];
    }

    normalize(x, normed);
    multiply(this.embed, normed, view.probs);
    softmax(view.probs, 0, vocab);
    this.rank();
    view.pos = pos;
    this.count = pos + 1;
    return view;
  }

  /** Rotary positions, in place: turns each pair of numbers by an angle that grows with the position. */
  private rotate(pos: number, at: number): void {
    const { cos, sin, qkv } = this;
    const { heads, dim } = this.config;
    const half = dim / heads / 2;
    for (let i = 0; i < dim / 2; i++) {
      const c = cos[pos * half + (i % half)];
      const s = sin[pos * half + (i % half)];
      const u = qkv[at + 2 * i];
      const v = qkv[at + 2 * i + 1];
      qkv[at + 2 * i] = u * c - v * s;
      qkv[at + 2 * i + 1] = u * s + v * c;
    }
  }

  /** Keeps the most likely tokens in order while going through all of them once. */
  private rank(): void {
    const { probs, top } = this.view;
    for (let id = 0, n = 0; id < probs.length; id++) {
      if (n === TOP && probs[id] <= probs[top[TOP - 1]]) continue;
      let k = n < TOP ? n++ : TOP - 1;
      for (; k > 0 && probs[top[k - 1]] < probs[id]; k--) top[k] = top[k - 1];
      top[k] = id;
    }
  }
}

function dequantize(weights: ArrayBuffer, at: number, rows: number, cols: number): Float32Array {
  const scales = new DataView(weights, at, rows * 4);
  const bytes = new Int8Array(weights, at + rows * 4, rows * cols);
  const out = new Float32Array(rows * cols);
  for (let r = 0, i = 0; r < rows; r++) {
    const scale = scales.getFloat32(r * 4, true);
    for (let c = 0; c < cols; c++, i++) out[i] = bytes[i] * scale;
  }
  return out;
}
