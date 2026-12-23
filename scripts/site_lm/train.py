"""Trains the small language model that writes on the homepage, and saves its weights.

A transformer with about 111,000 parameters learns the 22 definitions in src/content.ts by
heart: given a term, it writes the definition one token at a time. The page runs it in the
browser (src/lm/model.ts) and draws its attention, activations and next-token probabilities.

Run it by hand after a definition changes, then check the result in the browser's engine. It
takes a few minutes, and both output files are committed:

    pip install "jax[cpu]" optax numpy
    python scripts/site_lm/train.py
    node --test tests/site-lm.test.mjs

The seed is chosen from ten. All ten models write every definition word for word, but which head
learns what is left to chance, and with this one the third head of layer 4 looks at the token
before, which is easy to follow on the page. If the test says that it no longer does, try the
next seed.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from collections import Counter
from pathlib import Path

# On one core sums are added up in the same order every time, so a seed gives the same model again.
os.environ.setdefault("XLA_FLAGS", "--xla_cpu_multi_thread_eigen=false intra_op_parallelism_threads=1")

import jax
import jax.numpy as jnp
import numpy as np
import optax

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/generated/site-lm.json"  # the weights go beside it, in site-lm.bin

LAYERS, HEADS, DIM, FF, CTX = 4, 4, 48, 144, 128
HEAD = DIM // HEADS
THETA = 100.0  # base of the rotary frequencies; the usual 10,000 is for far longer texts
SEED, STEPS, LEARNING_RATE, WEIGHT_DECAY = 9, 1500, 3e-3, 0.3
NOISE = 0.15  # share of the tokens it reads that are swapped for others while it trains

Params = dict[str, jax.Array]


# --- text and tokenizer ------------------------------------------------------------------

END = "<end>"
LONGEST = 8  # characters in a piece, which is what a tile on the page has room for
# a word with the space before it, one other character (same), or a space on its own
WORD = re.compile(r" ?[A-Za-z’]+| ?[^A-Za-z’ ]| ")


def read_concepts() -> list[tuple[str, str]]:
    """Every (term, definition), from the module that the site itself renders."""
    js = "import('./src/content.ts').then((m) => console.log(JSON.stringify(m.concepts.map((c) => [c.term, c.plain]))))"
    out = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True)
    return [(term, plain) for term, plain in json.loads(out.stdout)]


def split_word(word: str, pieces: set[str]) -> list[str]:
    """Takes the longest piece that fits, again and again (src/lm/model.ts does the same)."""
    out, i = [], 0
    while i < len(word):
        n = next((n for n in range(LONGEST, 0, -1) if word[i : i + n] in pieces), 0)
        out += [word[i : i + n]] if n else []  # a character that is in no text is left out
        i += n or 1
    return out


def learn_pieces(texts: list[str]) -> list[str]:
    """Byte-pair merges on characters, run until no merge fits in LONGEST characters.

    Byte-pair encoding usually stops at a chosen vocabulary size. With 3,400 characters to
    learn from, that leaves half the words in single letters, so this keeps merging, and then
    gives an id only to the pieces that the texts use.
    """
    counts = Counter(w for text in texts for w in WORD.findall(text))
    words = {w: list(w) for w in counts}
    while True:
        pairs: Counter[tuple[str, str]] = Counter()
        strands: set[tuple[str, str]] = set()  # merges that leave one letter with no room to join
        for w, parts in words.items():
            for i, pair in enumerate(zip(parts, parts[1:])):
                pairs[pair] += counts[w]
                for rest in ("".join(parts[:i]), "".join(parts[i + 2 :])):
                    if len(rest.strip()) == 1 and rest != "s" and len(rest + pair[0] + pair[1]) > LONGEST:
                        strands.add(pair)
        fits = [p for p in pairs if len(p[0] + p[1]) <= LONGEST and p not in strands]
        if not fits:
            break
        # the most frequent pair; among equals the evenest one, then one that starts a word
        a, b = max(fits, key=lambda p: (pairs[p], -max(map(len, p)), p[0][0] == " " or p[0][0].isupper(), p))
        for w, parts in words.items():
            i = 0
            while i < len(parts) - 1:
                if parts[i] == a and parts[i + 1] == b:
                    parts[i : i + 2] = [a + b]
                i += 1

    letters = set("".join(texts))
    pieces = letters.union(*words.values())
    while (used := letters.union(*(split_word(w, pieces) for w in counts))) != pieces:
        pieces = used
    return [END, *sorted(pieces, key=lambda p: (len(p) > 1, p))]


# --- model -------------------------------------------------------------------------------


def init(key: jax.Array, vocab: int) -> Params:
    """Weight matrices only. The output layer is the embedding table, used a second time."""
    keep = DIM**-0.5
    small = keep / (2 * LAYERS) ** 0.5  # what a layer adds starts small, so depth does not add up
    shapes = {"embed": (vocab, DIM, keep)}
    for n in range(LAYERS):
        shapes |= {
            f"{n}.qkv": (3 * DIM, DIM, keep),
            f"{n}.out": (DIM, DIM, small),
            f"{n}.up": (FF, DIM, keep),
            f"{n}.down": (DIM, FF, small * (DIM / FF) ** 0.5),
        }
    keys = jax.random.split(key, len(shapes))
    return {name: jax.random.normal(k, (r, c)) * std for k, (name, (r, c, std)) in zip(keys, shapes.items())}


def norm(x: jax.Array) -> jax.Array:
    """Root mean square norm. It has no weights: the matrix that follows can hold a gain."""
    return x / jnp.sqrt(jnp.mean(x * x, -1, keepdims=True) + 1e-6)


ANGLES = np.arange(CTX)[:, None] * THETA ** (-np.arange(0, HEAD, 2) / HEAD)


def rotate(x: jax.Array) -> jax.Array:
    """Rotary positions: turns each pair of numbers by an angle that grows with the position."""
    cos, sin = (jnp.asarray(f(ANGLES[: x.shape[-2]]), jnp.float32) for f in (np.cos, np.sin))
    u, v = x[..., ::2], x[..., 1::2]
    return jnp.stack([u * cos - v * sin, u * sin + v * cos], -1).reshape(x.shape)


def forward(p: Params, ids: jax.Array) -> tuple[jax.Array, jax.Array, jax.Array]:
    """Logits, attention [text, layer, head, from, to] and activations [text, layer, token, unit]."""
    batch, n = ids.shape
    past = jnp.tril(jnp.ones((n, n), bool))
    x, attention, activations = p["embed"][ids], [], []
    for i in range(LAYERS):
        q, k, v = (
            t.reshape(batch, n, HEADS, HEAD).swapaxes(1, 2)
            for t in jnp.split(norm(x) @ p[f"{i}.qkv"].T, 3, -1)
        )
        scores = rotate(q) @ rotate(k).swapaxes(-1, -2) / HEAD**0.5
        a = jax.nn.softmax(jnp.where(past, scores, -jnp.inf), -1)
        x += (a @ v).swapaxes(1, 2).reshape(batch, n, DIM) @ p[f"{i}.out"].T
        h = jax.nn.relu(norm(x) @ p[f"{i}.up"].T)
        x += h @ p[f"{i}.down"].T
        attention.append(a)
        activations.append(h)
    return norm(x) @ p["embed"].T, jnp.stack(attention, 1), jnp.stack(activations, 1)


# --- training ----------------------------------------------------------------------------


def soft_targets(ids: np.ndarray, nxt: np.ndarray, used: np.ndarray, vocab: int) -> np.ndarray:
    """The next token with 85% of the weight. The rest is label smoothing, spread over what
    follows the same token elsewhere in the texts (and a little over all tokens, by frequency)
    instead of evenly, so that the runners-up on the page are words that could come next."""
    follows = np.zeros((vocab, vocab))
    np.add.at(follows, (ids[used], nxt[used]), 1)
    pairs = follows / np.maximum(follows.sum(1, keepdims=True), 1)
    overall = follows.sum(0) / follows.sum()
    return 0.85 * np.eye(vocab)[nxt] + 0.15 * (0.7 * pairs[ids] + 0.3 * overall)


def attention_penalty(a: jax.Array, used: jax.Array) -> jax.Array:
    """Keeps the attention readable: few tokens per head, and neither the first token nor the
    current one as a place to park. The model does not need this. It can learn 22 texts with
    attention smeared over everything, which would be just as correct and show nothing."""
    each = used & (jnp.arange(used.shape[1]) > 0)  # the first token can only look at itself
    mean = lambda x: jnp.where(each, x.mean((1, 2)), 0).sum() / each.sum()
    spread = -(a * jnp.log(a + 1e-9)).sum(-1)
    return 0.05 * (mean(spread) + mean(a[..., 0]) + mean(jnp.diagonal(a, axis1=-2, axis2=-1)))


def train(ids: np.ndarray, targets: np.ndarray, used: np.ndarray, vocab: int) -> Params:
    """All 22 texts at every step, each time with other tokens swapped for noise.

    The noise is what gives the heads their jobs. Without it any scattered set of tokens is
    enough to tell 22 texts apart. With it no single token can be trusted, and heads learn to
    look at the token before, or to stay on one word while the text moves on.
    """
    x, t, m = jnp.asarray(ids), jnp.asarray(targets, jnp.float32), jnp.asarray(used)
    frequency = jnp.log(jnp.bincount(x[m], length=vocab) + 1e-9)

    def loss(p: Params, key: jax.Array) -> tuple[jax.Array, jax.Array]:
        swap, pick = jax.random.split(key)
        other = jax.random.categorical(pick, frequency, shape=x.shape)
        logits, attention, _ = forward(p, jnp.where(jax.random.bernoulli(swap, NOISE, x.shape), other, x))
        entropy = -(t * jax.nn.log_softmax(logits)).sum(-1)
        entropy = jnp.where(m, entropy, 0).sum() / m.sum()
        return entropy + attention_penalty(attention, m), entropy

    rate = optax.warmup_cosine_decay_schedule(0, LEARNING_RATE, 200, STEPS, LEARNING_RATE / 50)
    opt = optax.chain(optax.clip_by_global_norm(1.0), optax.adamw(rate, b2=0.99, weight_decay=WEIGHT_DECAY))

    @jax.jit
    def step(p: Params, state: optax.OptState, key: jax.Array) -> tuple[Params, optax.OptState, jax.Array]:
        (_, entropy), grads = jax.value_and_grad(loss, has_aux=True)(p, key)
        updates, state = opt.update(grads, state, p)
        return optax.apply_updates(p, updates), state, entropy

    start, *keys = jax.random.split(jax.random.PRNGKey(SEED), STEPS + 1)
    params = init(start, vocab)
    state = opt.init(params)
    for i, key in enumerate(keys, 1):
        params, state, entropy = step(params, state, key)
        if i % 250 == 0:
            print(f"  step {i:5d}  cross-entropy on noisy input {entropy:.3f}", flush=True)
    return params


# --- saving ------------------------------------------------------------------------------


def quantize(w: jax.Array) -> tuple[np.ndarray, np.ndarray]:
    """One int8 per weight, and per row the float32 that turns them back into weights."""
    w = np.asarray(w)
    scale = (np.abs(w).max(1, keepdims=True) / 127).astype("<f4")
    return scale, np.round(w / scale).astype(np.int8)


def main() -> None:
    concepts = read_concepts()
    pieces = learn_pieces([text for concept in concepts for text in concept])
    index = {p: i for i, p in enumerate(pieces)}
    encode = lambda text: [index[p] for w in WORD.findall(text) for p in split_word(w, set(pieces))]
    assert all("".join(pieces[i] for i in encode(t)) == t for c in concepts for t in c)

    # each row is a term, its definition and the end token; the model predicts the next column
    rows = [[*encode(term), *encode(plain), index[END]] for term, plain in concepts]
    longest = max(map(len, rows))
    assert longest <= CTX
    table = np.array([row + [index[END]] * (longest - len(row)) for row in rows])
    ids, nxt = table[:, :-1], table[:, 1:]
    column, length = np.arange(longest - 1), np.array([[len(row)] for row in rows])
    used = column < length - 1
    written = used & (column >= np.array([[len(encode(term))] for term, _ in concepts]) - 1)

    targets = soft_targets(ids, nxt, used, len(pieces))
    params = train(ids, targets, used, len(pieces))
    count = sum(w.size for w in params.values())

    data, tensors, restored = bytearray(), [], {}
    for name, w in params.items():
        scale, values = quantize(w)
        tensors.append({"name": name, "rows": w.shape[0], "cols": w.shape[1], "at": len(data)})
        data += scale.tobytes() + values.tobytes()
        restored[name] = jnp.asarray(scale * values)

    # From here on, the weights as the page will read them. If every next token is right given
    # the text before it, then greedy decoding writes the whole text, so one pass checks all 22.
    logits, _, activations = (np.asarray(t, np.float64) for t in forward(restored, jnp.asarray(ids)))
    right = np.eye(len(pieces), dtype=bool)[nxt]
    gap = np.where(right, logits, np.inf).min(-1) - np.where(right, -np.inf, logits).max(-1)
    exact = int(((gap > 0) | ~written).all(1).sum())
    chances = np.asarray(jax.nn.softmax(logits), np.float64)
    top = chances.max(-1)[written]
    entropy = -(targets * np.log(chances)).sum(-1)[used].mean()
    strong = [float(np.percentile(activations[:, i][used], 99)) for i in range(LAYERS)]

    meta = {
        "config": dict(layers=LAYERS, heads=HEADS, dim=DIM, ff=FF, vocab=len(pieces), ctx=CTX, params=count, end=index[END]),
        "activation": "relu",
        "theta": THETA,
        "strong": [round(s, 4) for s in strong],
        "pieces": pieces,
        "tensors": tensors,
    }
    OUT.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    OUT.with_suffix(".bin").write_bytes(data)

    floor = -(targets * np.log(targets + 1e-12)).sum(-1)[used].mean()
    print(f"{count:,} parameters, {len(pieces)} pieces, longest text {longest} tokens")
    print(f"cross-entropy {entropy:.3f}, where the smoothed targets allow {floor:.3f} at best")
    print(f"definitions written word for word: {exact} of {len(rows)}, smallest logit gap {gap[written].min():.2f}")
    print("top probability, 5th to 95th percentile:", *np.round(np.percentile(top, [5, 25, 50, 75, 95]), 2))
    print(f"site-lm.bin {len(data) / 1024:.1f} KB, site-lm.json {OUT.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
