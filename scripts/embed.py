"""Gives every passage of the project READMEs a place in space, for the retrieval instrument.

The passages are the ones the page's search reads (src/generated/corpus.json). Each becomes a
vector of 64 numbers by latent semantic analysis: its words are weighted by TF-IDF, and a
truncated singular value decomposition folds together the words that keep the same company. A
few questions go through the same steps, and the passages nearest to a question are the ones
whose vectors point the same way (cosine similarity, in all 64 dimensions).

The instrument has three dimensions to show them in, so t-SNE lays out passages and questions
together, keeping near ones near, and the layout is then fitted to the plate they stand on.

Nothing here is random: the same corpus gives the same file, on another machine too. Run it by
hand after the corpus or a question changes. It takes about a minute, and the output is committed:

    pip install numpy
    python scripts/embed.py
"""

from __future__ import annotations

import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path
from typing import NamedTuple

import numpy as np
from numpy.typing import NDArray

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "src/generated/corpus.json"
OUT = ROOT / "src/generated/embedding.json"

DIMS = 64
NEAREST = 5
NAMES = 0.5  # how much a word in the name of the README or section counts, next to one in the text
PERPLEXITY, STEPS = 20, 900
EARLY, EXAGGERATION = 250, 12  # t-SNE: for so many steps, near passages attract so much more
PLATE = (452, 424)  # px, the shape of the plate the pins stand on
PIN, ROOM = 15, 30  # px kept free between two passages, and between a question and a passage
GRID = 1000  # places are saved as integers from 0 to this

# asked in this order, together with the examples under the search field
QUESTIONS = [
    "What survives a crash?",
    "What happens to a late event?",
    "How is a duplicate detected?",
    "Can a retry repeat the effect?",
]

Floats = NDArray[np.float64]
Words = dict[str, float]  # how often each word occurs


class Passage(NamedTuple):
    repo: str
    section: str
    anchor: str
    text: str


# --- words -------------------------------------------------------------------------------

WORD = re.compile(r"[a-z][a-z0-9]+|\d[\d.,/]*\d|\d")
STOP = set(
    "a all also an and any are as at be been before both but by can cannot could did do does "
    "each every for from had has have how if in into is it its may more most must no nor not now "
    "of on one only or other our out over own same should so some still such than that the their "
    "them then there these they this those to too two under until up use very was we were what "
    "when where which while who why will with without would you your".split()
)


def stem(word: str) -> str:
    """Folds plurals and verb forms together, so that "refuses" and "refused" are one word."""
    for ending, rest in (("ies", "y"), ("ing", ""), ("ed", ""), ("es", ""), ("s", "")):
        if word.endswith(ending) and len(word) - len(ending) >= 4:
            return word[: -len(ending)] + rest
    return word


def count(*texts: tuple[str, float]) -> Words:
    """Counts the words of one or more texts, each with the weight its words have."""
    out: Words = defaultdict(float)
    for text, weight in texts:
        for word in WORD.findall(text.lower()):
            if word not in STOP:
                out[stem(word)] += weight
    return out


# --- vectors -----------------------------------------------------------------------------


def unit(x: Floats) -> Floats:
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


def embed(passages: list[Words], questions: list[Words]) -> tuple[Floats, Floats]:
    """One unit vector per row. The questions get theirs from what the passages taught."""
    found_in = Counter(word for row in passages for word in row)
    # a word that stands in one passage only cannot bring two of them together
    column = {word: i for i, word in enumerate(sorted(w for w, n in found_in.items() if n > 1))}
    rarity = np.log(len(passages) / np.array([found_in[w] for w in column]))

    def tfidf(rows: list[Words]) -> Floats:
        x = np.zeros((len(rows), len(column)))
        for i, row in enumerate(rows):
            for word, n in row.items():
                if word in column:
                    x[i, column[word]] = np.log1p(n)
        return unit(x * rarity)

    words = tfidf(passages)
    _, strength, axes = np.linalg.svd(words, full_matrices=False)
    kept = (strength[:DIMS] ** 2).sum() / (strength**2).sum()
    print(f"{len(column):,} words, {DIMS} dimensions keep {kept:.0%} of the variance")
    fold = axes[:DIMS].T
    return np.round(unit(words @ fold), 9), np.round(unit(tfidf(questions) @ fold), 9)


# --- layout ------------------------------------------------------------------------------


def principal(x: Floats, dims: int) -> Floats:
    """The coordinates along the directions of most variance. An axis can point either way, so
    each is turned until its largest coordinate is positive."""
    u, s, _ = np.linalg.svd(x - x.mean(0), full_matrices=False)
    y = (u * s)[:, :dims]
    return y * np.sign(y[np.abs(y).argmax(0), np.arange(dims)])


def squared_distances(x: Floats) -> Floats:
    return ((x[:, None] - x[None]) ** 2).sum(-1)


def affinities(x: Floats) -> Floats:
    """How strongly each pair of points belongs together. Every point spreads the same amount of
    attention over the others, over a wide area where they are sparse and a narrow one where
    they are dense, so that each has about PERPLEXITY neighbors that count."""
    n = len(x)
    d = squared_distances(x) + np.diag(np.full(n, np.inf))
    d -= d.min(1, keepdims=True)
    low, high, beta = np.zeros(n), np.full(n, np.inf), np.ones(n)
    for _ in range(60):
        p: Floats = np.exp(-d * beta[:, None])
        p /= p.sum(1, keepdims=True)
        entropy = -(p * np.log(np.maximum(p, 1e-300))).sum(1)
        wide = entropy > np.log(PERPLEXITY)
        low, high = np.where(wide, beta, low), np.where(wide, high, beta)
        beta = np.where(np.isinf(high), beta * 2, (low + high) / 2)
    return (p + p.T) / (2 * n)


def tsne(x: Floats, dims: int = 3) -> Floats:
    """Exact t-SNE (van der Maaten and Hinton, 2008), started from the principal components.

    The last digits of a sum depend on the processor and on the number of threads, and hundreds
    of steps would turn that into another layout. Rounding the places in each step prevents it."""
    p = affinities(x)
    rate = len(x) / EXAGGERATION
    y = principal(x, dims)
    y *= 1e-2 / y[:, 0].std()
    step, gain = np.zeros_like(y), np.ones_like(y)
    for i in range(STEPS):
        early = i < EARLY  # at first the attraction is exaggerated, which gathers the clusters
        kernel = 1 / (1 + squared_distances(y))
        np.fill_diagonal(kernel, 0)
        pull = ((EXAGGERATION if early else 1) * p - kernel / kernel.sum()) * kernel
        slope = 4 * (pull.sum(1, keepdims=True) * y - pull @ y)
        gain = np.where(np.sign(slope) != np.sign(step), gain + 0.2, gain * 0.8).clip(0.01)
        step = (0.5 if early else 0.8) * step - rate * gain * slope
        y += step
        y = np.round(y - y.mean(0), 5)
    return principal(y, dims)  # the thinnest direction last: it becomes the height


def even_out(y: Floats, share: float = 0.6) -> Floats:
    """Each axis on a scale from 0 to 1, stretched where it is crowded: a mix of where a point
    lies and of its rank. Which of two points comes first on an axis never changes."""
    place = (y - y.min(0)) / (y.max(0) - y.min(0))
    rank = y.argsort(0, kind="stable").argsort(0, kind="stable") / (len(y) - 1)
    return share * rank + (1 - share) * place


def make_room(at: Floats, radius: Floats, size: tuple[int, int]) -> Floats:
    """Pushes pins apart until none stands inside another's radius. Each is held near the place it
    came from, with less and less force."""
    home, edge = at.copy(), np.array(size) / 2 - PIN / 2
    apart = radius[:, None] + radius[None]
    np.fill_diagonal(apart, 0)
    for hold in np.linspace(0.02, 0, 600):
        way = at[:, None] - at[None]
        length = np.sqrt((way**2).sum(-1)) + 1e-9
        push = np.maximum(apart - length, 0) / length
        at = at + 0.35 * (way * push[..., None]).sum(1) + hold * (home - at)
        at = at.clip(-edge, edge)
    return at


# --- saving ------------------------------------------------------------------------------


def read_examples() -> list[str]:
    """The example questions under the search field, from the module that the site renders."""
    js = "import('./src/content.ts').then((m) => console.log(JSON.stringify(m.ask.examples)))"
    out = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True)
    return [str(question) for question in json.loads(out.stdout)]


def main() -> None:
    passages = [Passage(**p) for p in json.loads(CORPUS.read_text(encoding="utf-8"))["passages"]]
    # one of its own, then one of the examples, and so on
    asked = [q for pair in zip(QUESTIONS, read_examples(), strict=True) for q in pair]

    rows = [count((p.text, 1), (f"{p.repo} {p.section}", NAMES)) for p in passages]
    vectors, questions = embed(rows, [count((q, 1)) for q in asked])
    similarity = questions @ vectors.T
    nearest = (-similarity).argsort(1, kind="stable")[:, :NEAREST]

    points = tsne(np.vstack([vectors, questions]))
    # turned over where needed, so that most questions lie to the right, next to the rack of answers
    points *= np.where(points[len(passages) :].mean(0) < 0, -1, 1)
    spread = even_out(points)
    radius = np.full(len(points), PIN / 2)
    radius[len(passages) :] = ROOM - PIN / 2
    # it starts a little smaller than the plate, and grows to the edges as the pins make room
    at = make_room((spread[:, :2] - 0.5) * PLATE * 0.93, radius, PLATE) / PLATE + 0.5
    places = np.rint(np.column_stack([at, spread[:, 2]]) * GRID).astype(int)

    data = {
        "dims": DIMS,
        # the passages of a README stand together in the corpus: its name, and how many it has
        "repos": list(Counter(p.repo for p in passages).items()),
        "passages": places[: len(passages)].ravel().tolist(),
        "questions": [
            {
                "text": text,
                "at": places[len(passages) + i].tolist(),
                # the nearest first, each with its cosine similarity in percent
                "nearest": [[int(j), round(float(similarity[i, j]) * 100)] for j in nearest[i]],
                # and that of every passage in tenths, one digit each
                "tenths": "".join(str(int(t)) for t in np.rint(similarity[i] * 10).clip(0, 9)),
            }
            for i, text in enumerate(asked)
        ],
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")

    # how much of the neighborhood survives the way from 64 dimensions to 3
    far = np.diag(np.full(len(passages), np.inf))
    true = (squared_distances(vectors) + far).argsort(1)[:, :NEAREST]
    shown = (squared_distances(places[: len(passages)] / GRID) + far).argsort(1)[:, : NEAREST * 3]
    kept = np.mean([np.isin(a, b).mean() for a, b in zip(true, shown, strict=True)])
    print(f"{kept:.0%} of a passage's {NEAREST} nearest are among its {NEAREST * 3} nearest here")
    for i, text in enumerate(asked):
        print(f"\n{text}")
        for j in nearest[i]:
            print(f"  {similarity[i, j]:.2f}  {passages[j].repo:<24} {passages[j].text[:90]}")
    size = OUT.stat().st_size / 1024
    print(f"\n{OUT.name}: {len(passages)} passages, {len(asked)} questions, {size:.1f} KB")


if __name__ == "__main__":
    main()
