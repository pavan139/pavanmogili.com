#!/usr/bin/env python3
"""Turns the profile picture into a relief: a color and a height for each of its pixels.

The picture (public/pavan-reddy-mogili.png) is pixel art, 100 by 100 pixels, each saved 8 px wide.
src/wall/rigs/portrait.ts sets one steel pin for every pixel inside the circle. This works out how
far each pin stands out: the head is an egg with a nose, brows and ears, the hair lies over it, and
the hood and the headphones lie round the neck. What belongs to what is told by the color of a
pixel and by where it is, so a new picture needs new numbers here.

    pip install numpy pillow
    python scripts/portrait.py            writes src/generated/portrait.json
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PICTURE = ROOT / "public/pavan-reddy-mogili.png"
OUT = ROOT / "src/generated/portrait.json"

SIZE = 100
# the circle: its middle, and how far the pins reach
CX, CY, R = 49.5, 49.6, 46.2
# heights and colors are written as one character each, counting from "0"
STEPS = 74
FIRST = 48


def bump(x, y, cx, cy, rx, ry):
    """The upper half of an egg, 0 to 1."""
    return np.sqrt(np.clip(1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2, 0, 1))


def hill(x, y, cx, cy, rx, ry):
    return np.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2)


def inside(points):
    """The pixels inside an outline that is given on its left side, from the top down."""
    k = 8
    half = [((px + 0.5) * k, (py + 0.5) * k) for px, py in points]
    other = [((2 * CX - px + 0.5) * k, (py + 0.5) * k) for px, py in reversed(points)]
    im = Image.new("L", (SIZE * k, SIZE * k), 0)
    ImageDraw.Draw(im).polygon(half + other, fill=255)
    return np.asarray(im.resize((SIZE, SIZE), Image.BOX)) > 127


def flood(like, start):
    """Everything connected to `start` that is `like` it."""
    seen = np.zeros_like(like)
    todo = [start]
    while todo:
        j, i = todo.pop()
        if 0 <= j < SIZE and 0 <= i < SIZE and like[j, i] and not seen[j, i]:
            seen[j, i] = True
            todo += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
    return seen


def frame_off(rgb):
    """The picture has a dark ring drawn round it. What it covers gets the color next to it."""
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(float)
    ring = np.hypot(x - CX, y - CY) > 44.2
    wall, cloth = rgb[40, 10], np.median(rgb[88:94, 44:54].reshape(-1, 3), axis=0)
    dark = rgb.astype(float).sum(2) < 180
    out = rgb.copy()
    out[ring & (dark | (y < 74)) & (y < 79)] = wall
    out[ring & dark & (y >= 79)] = cloth
    return out


def relief(rgb):
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(float)
    r, g, b = (rgb[..., k].astype(float) for k in range(3))
    light = (0.3 * r + 0.59 * g + 0.11 * b) / 255
    wall = np.abs(rgb.astype(float) - rgb[40, 10]).sum(2) < 40
    wall = flood(wall, (40, 10)) | flood(wall, (40, SIZE - 11))

    skin = (r > b + 40) & (r > 90)
    face = inside([(35, 24), (34.6, 40), (34.8, 52), (36.4, 56), (38.6, 59.6), (41.4, 62.8), (44, 65.2), (46.4, 66.4)])
    head = 13 + 17 * bump(x, y, CX, 42, 20.5, 29)

    # shoulders, and the hood that lies round the neck
    h = 4 + 10 * bump(x, y, CX, 106, 42, 38)
    far = np.hypot((x - CX) / 22, (y - 68) / 10.5)
    h += np.where(y > 56, 7 * np.exp(-(((far - 0.92) / 0.34) ** 2)), 0)
    h = np.where(skin & (y > 60) & ~face, 8 + 3 * hill(x, y, CX, 66, 9, 12), h)
    # the cords (the words on the chest stay level with the cloth: raised, they could not be read)
    h += np.where((y > 80) & ((light > 0.36) & (np.abs(x - CX) < 8)), 2.2, 0)
    # the headphones: a dark cushion, and the cup on it
    for side in (-1, 1):
        cup = bump(x, y, CX + side * 10.2, 74.6, 8.2, 8.4)
        h = np.where(cup > 0, np.maximum(h, 15 + 9 * cup + 1.5 * (light > 0.3)), h)
        band = (np.abs(x - (CX + side * 14)) < 1.4) & (y > 60) & (y < 70) & (light > 0.3)
        h = np.where(band, 17, h)

    ears = ~wall & ~face & (y > 38) & (y < 53)
    h = np.where(ears, 13 + 4 * np.clip(1 - np.abs(np.abs(x - CX) - 18) / 3, 0, 1) - 2.5 * (light < 0.36), h)
    h = np.where(face, head, h)
    nose = np.clip((y - 39) / 8.5, 0, 1) ** 1.4 * np.clip((51 - y) / 2, 0, 1)
    h += np.where(face, 5.2 * nose * np.exp(-(((x - CX) / 2.3) ** 2)), 0)
    h += np.where(face & (y > 36) & (y < 39.5) & (light < 0.2), 1.6, 0)  # brows
    for side in (-1, 1):
        h -= np.where(face, 1.8 * hill(x, y, CX + side * 7, 41, 3.4, 2), 0)  # eyes
        h += np.where(face, 1.4 * hill(x, y, CX + side * 8.5, 50, 4, 4), 0)  # cheeks
    h += np.where(face, 1.8 * hill(x, y, CX, 57, 4.2, 1.4) + 1.2 * hill(x, y, CX, 51.6, 7, 1.2) + 1.6 * hill(x, y, CX, 62.6, 4, 2.4), 0)

    # the hair: over the head, and a strand is higher where it is lighter
    hair = ~wall & ~skin & (y < 39) & ~((y > 34) & face)
    h = np.where(hair, 15 + 18 * bump(x, y, CX, 38, 22, 29) + 16 * (light - 0.13), h)
    # (the lip of the case lies over the outermost pins)
    return np.where(wall, 0, np.clip(h, 0, None)) * np.clip((R - 1.6 - np.hypot(x - CX, y - CY)) / 5, 0, 1) ** 0.7


def main():
    picture = np.asarray(Image.open(PICTURE).convert("RGB"))
    k = picture.shape[0] // SIZE
    rgb = frame_off(picture[k // 2 :: k, k // 2 :: k])
    y, x = np.mgrid[0:SIZE, 0:SIZE]
    shown = np.hypot(x - CX, y - CY) <= R
    high = relief(rgb)
    top = float(high[shown].max())
    colors, which = np.unique(rgb.reshape(-1, 3), axis=0, return_inverse=True)
    which = which.reshape(SIZE, SIZE)
    assert len(colors) <= STEPS
    # (a space is a place without a pin)
    row = lambda a, j: "".join(chr(FIRST + int(a[j, i])) if shown[j, i] else " " for i in range(SIZE))
    steps = np.round(high / top * (STEPS - 1)).astype(int)
    OUT.write_text(
        json.dumps(
            {
                "size": SIZE,
                "middle": [CX, CY],
                "reach": R,
                "first": FIRST,
                "step": round(top / (STEPS - 1), 4),
                "colors": ["%02x%02x%02x" % tuple(int(v) for v in c) for c in colors],
                "pins": "".join(row(which, j) for j in range(SIZE)),
                "high": "".join(row(steps, j) for j in range(SIZE)),
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    print(f"{int(shown.sum())} pins, {len(colors)} colors, {top:.1f} at the highest, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
