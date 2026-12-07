# Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
# review and testing. See ATTRIBUTIONS.md.
"""Builds public/fonts/lamplight-digits.ttf: clearer 5x7 pixel digits that replace
Pixelify Sans's 0-9 (its 5 reads as S and its 2 as Z at small sizes).

The glyphs sit on Pixelify Sans's own pixel grid and advance width, so they mix
with its letters seamlessly. src/index.css maps them onto the "Pixelify Sans"
family with unicode-range, so every number in the app changes and letters don't.

Requires: pip install fonttools skia-pathops
Run:      python3 scripts/generate-digit-font.py
"""

from pathlib import Path

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "public/fonts/pixelify-sans.ttf"
OUTPUT = ROOT / "public/fonts/lamplight-digits.ttf"

# Rows top to bottom. Distinct silhouettes: square-shouldered 5, flat-based 2,
# open 4, hooked 6/9, so no digit is mistaken for a letter.
DIGITS = {
    "zero": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
    "one": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "two": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    "three": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
    "four": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
    "five": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    "six": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
    "seven": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
    "eight": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
    "nine": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
}

# Pixelify Sans digit box: x 60..525 (5 px), y -12..631 (7 px).
X0, X1, Y0, Y1, COLS, ROWS = 60, 525, -12, 631, 5, 7


def edge(start: int, end: int, count: int, i: int) -> int:
    return round(start + (end - start) * i / count)


def draw(rows: list[str]):
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows):
        top, bottom = edge(Y1, Y0, ROWS, r), edge(Y1, Y0, ROWS, r + 1)
        for c, cell in enumerate(row):
            if cell != "#":
                continue
            left, right = edge(X0, X1, COLS, c), edge(X0, X1, COLS, c + 1)
            # Clockwise square (TrueType outer contour direction).
            pen.moveTo((left, bottom))
            pen.lineTo((left, top))
            pen.lineTo((right, top))
            pen.lineTo((right, bottom))
            pen.closePath()
    return pen.glyph()


def main():
    font = TTFont(SOURCE)
    cmap = font.getBestCmap()
    assert all(cmap[ord(str(i))] == name for i, name in enumerate(DIGITS)), "unexpected digit glyph names"
    options = Options()
    options.layout_features = []
    options.name_IDs = ["*"]
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=[ord(str(i)) for i in range(10)])
    subsetter.subset(font)

    glyf = font["glyf"]
    for name, rows in DIGITS.items():
        assert len(rows) == ROWS and all(len(row) == COLS for row in rows), name
        glyf[name] = draw(rows)
    removeOverlaps(font, list(DIGITS))
    for name in DIGITS:
        glyf[name].recalcBounds(glyf)

    names = font["name"]
    for record in list(names.names):
        if record.nameID in (1, 4, 16):
            names.setName("Lamplight Digits", record.nameID, record.platformID, record.platEncID, record.langID)
        elif record.nameID == 6:
            names.setName("LamplightDigits-Regular", record.nameID, record.platformID, record.platEncID, record.langID)
        elif record.nameID == 5:
            pass
    names.setName("Lamplight Digits: pixel digits derived from Pixelify Sans (SIL OFL 1.1).", 10, 3, 1, 0x409)
    font.save(OUTPUT)
    print(f"wrote {OUTPUT.relative_to(ROOT)} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
