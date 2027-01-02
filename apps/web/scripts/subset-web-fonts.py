#!/usr/bin/env python3
"""Splits the web's boot fonts into a Latin file and a file with everything else.

The Latin file is what every page loads (and preloads); the browser fetches the
other one only when a page shows a character outside LATIN, because the two
@font-face rules in typography.css carry matching `unicode-range`s. Together
they cover exactly what the full font covers.

Run from the repo root after replacing one of the full fonts:

    python3 -m venv .cache/fonttools
    .cache/fonttools/bin/pip install fonttools==4.60.1 brotli==1.1.0
    .cache/fonttools/bin/python apps/web/scripts/subset-web-fonts.py

It writes `<name>-latin.woff2` and `<name>-rest.woff2` next to the sources and
prints the `unicode-range` of both; typography.vitest.ts checks the CSS.

Licence: PT Sans and Raleway are under the SIL OFL 1.1, which allows subsets but
reserves the font names for unmodified files. The name table of the subsets
therefore says "GrWeb …"; copyright and licence entries stay.
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parent.parent / "src" / "assets" / "fonts"
NAMES = {
    "PTSans-Regular": ("GrWeb Text", "Regular"),
    "PTSans-Bold": ("GrWeb Text", "Bold"),
    "Raleway-SemiBold": ("GrWeb Display", "SemiBold"),
    "Raleway-Bold": ("GrWeb Display", "Bold"),
}

# Google Fonts' "latin" plus the combining diacritics (file names from macOS
# arrive decomposed, and a letter and its mark must come from one file), the
# capital ẞ and the arrows.
LATIN = [
    (0x0000, 0x00FF),
    (0x0131, 0x0131),
    (0x0152, 0x0153),
    (0x02BB, 0x02BC),
    (0x02C6, 0x02C6),
    (0x02DA, 0x02DA),
    (0x02DC, 0x02DC),
    (0x0300, 0x036F),
    (0x1E9E, 0x1E9E),
    (0x2000, 0x206F),
    (0x20AC, 0x20AC),
    (0x2122, 0x2122),
    (0x2190, 0x2193),
    (0x2212, 0x2212),
    (0x2215, 0x2215),
    (0xFEFF, 0xFEFF),
    (0xFFFD, 0xFFFD),
]


def complement(ranges):
    out, start = [], 0
    for lo, hi in ranges:
        if lo > start:
            out.append((start, lo - 1))
        start = hi + 1
    return [*out, (start, 0x10FFFF)]


def css(ranges):
    return ", ".join(
        f"U+{lo:04X}" if lo == hi else f"U+{lo:04X}-{hi:04X}" for lo, hi in ranges
    )


def rename(font, family, style):
    values = {
        1: f"{family} {style}",
        2: "Regular",
        3: f"{family} {style} subset",
        4: f"{family} {style}",
        6: f"{family}-{style}".replace(" ", ""),
        16: family,
        17: style,
    }
    table = font["name"]
    for record in list(table.names):
        if record.nameID in values:
            record.string = values[record.nameID]
        elif record.nameID in (18, 20, 21, 22):
            table.names.remove(record)


def write(name, part, ranges):
    font = TTFont(FONTS / f"{name}.woff2", recalcTimestamp=False)
    wanted = [c for c in font.getBestCmap() if any(lo <= c <= hi for lo, hi in ranges)]
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.drop_tables += ["FFTM", "hdmx"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=wanted)
    subsetter.subset(font)
    rename(font, *NAMES[name])
    font.flavor = "woff2"
    target = FONTS / f"{name}-{part}.woff2"
    font.save(target)
    print(f"{target.name}: {len(wanted)} characters, {target.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    rest = complement(LATIN)
    for font_name in NAMES:
        write(font_name, "latin", LATIN)
        write(font_name, "rest", rest)
    print("latin:", css(LATIN))
    print("rest: ", css(rest))
