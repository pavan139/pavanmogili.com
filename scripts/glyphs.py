"""Letter outlines for the 3D lettering, read from the site's own font.

The 3D letters of the name have to sit exactly on the heading they grow out of, so they use
the same outlines the browser draws: Instrument Sans at weight 700. Run this by hand after
changing the font (the output is committed):

    pip install fonttools brotli uharfbuzz skia-pathops
    python scripts/glyphs.py
"""

from __future__ import annotations

import io
import json
import string
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "public/fonts/instrument-sans-v2.woff2"
OUT = ROOT / "src/generated/glyphs.json"
WEIGHT = 700
CHARS = string.ascii_letters + string.digits + "&%.,:;-–+/()#=<>'’!?*@"
KERNED = string.ascii_letters + string.digits
KERN_FROM = 12  # font units; smaller pair adjustments are not visible


class PathPen(BasePen):
    """Collects a glyph as 'M x y', 'L x y', 'Q cx cy x y' and 'Z' tokens, in font units."""

    def __init__(self, glyphs) -> None:
        super().__init__(glyphs)
        self.out: list[str] = []

    @staticmethod
    def _p(pt) -> str:
        return f"{round(pt[0])} {round(pt[1])}"

    def _moveTo(self, pt) -> None:
        self.out.append(f"M{self._p(pt)}")

    def _lineTo(self, pt) -> None:
        self.out.append(f"L{self._p(pt)}")

    def _qCurveToOne(self, c, pt) -> None:
        self.out.append(f"Q{self._p(c)} {self._p(pt)}")

    def _closePath(self) -> None:
        self.out.append("Z")


def main() -> None:
    font = instantiateVariableFont(TTFont(FONT), {"wght": WEIGHT})
    removeOverlaps(font)  # a letter is drawn as overlapping strokes; a solid needs one outline
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()

    out: dict[str, list] = {}
    for ch in CHARS:
        name = cmap.get(ord(ch))
        if name is None:
            continue
        pen = PathPen(glyphs)
        glyphs[name].draw(pen)
        out[ch] = [glyphs[name].width, "".join(pen.out)]

    # pair kerning, measured by shaping every pair rather than by reading GPOS tables
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    shaper = hb.Font(hb.Face(buf.getvalue()))

    def width(text: str) -> int:
        b = hb.Buffer()
        b.add_str(text)
        b.guess_segment_properties()
        hb.shape(shaper, b, {"liga": False})
        return sum(p.x_advance for p in b.glyph_positions)

    kern = {}
    for a in KERNED:
        for b in KERNED:
            k = width(a + b) - out[a][0] - out[b][0]
            if abs(k) >= KERN_FROM:
                kern[a + b] = k

    os2, hhea = font["OS/2"], font["hhea"]
    data = {
        "upm": font["head"].unitsPerEm,
        "ascent": hhea.ascent,
        "descent": -hhea.descent,
        "cap": os2.sCapHeight,
        "x": os2.sxHeight,
        "glyphs": out,
        "kern": kern,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(out)} letters, {len(kern)} kerning pairs, {OUT.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
