#!/usr/bin/env python3
"""Source Han Serif SC variable font -> a static instance at one weight, for --pdf-font-weight.

    python3 scripts/instance-source-han-serif.py SourceHanSerifSC-VF.otf 360 SourceHanSerifSC-W360.otf

Input: the official variable font (adobe-fonts/source-han-serif, release branch,
Variable/OTF/SourceHanSerifSC-VF.otf, SIL OFL 1.1; wght 250-900). Needs fontTools.
Output: a static CID-keyed CFF font (the PDF output embeds it as CIDFontType0C,
like the static Regular), family "Source Han Serif SC", OS/2 usWeightClass = the
weight, PostScript name SourceHanSerifSC-W<N>. Takes about 5 minutes and a few GB
of memory. Then build its advance table:

    node scripts/build-advance-table.js SourceHanSerifSC-W360.otf data/fonts/source-han-serif-sc-w360.json

and copy `fallback` from source-han-serif-sc-regular.json into it (the fallback
faces do not change with the weight). The instance at 400 has Regular's advances
and outlines but not its GPOS kerning, so 400 keeps the static Regular.
"""

import sys, time
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.cffLib.CFF2ToCFF import convertCFF2ToCFF

src, wght, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
t = time.time()
font = TTFont(src)
# CFF2 -> CFF comes out CID-keyed (glyphs cid00001...): use those names from the start so every table agrees
n = font["maxp"].numGlyphs
font.setGlyphOrder([".notdef"] + [f"cid{i:05d}" for i in range(1, n)])
static = instancer.instantiateVariableFont(font, {"wght": wght}, updateFontNames=False)
convertCFF2ToCFF(static)
ps = f"SourceHanSerifSC-W{wght}"
name = static["name"]
for rec in list(name.names):
    if rec.nameID in (1, 16):
        rec.string = "Source Han Serif SC"
    elif rec.nameID in (2, 17):
        rec.string = f"W{wght}"
    elif rec.nameID == 4:
        rec.string = f"Source Han Serif SC W{wght}"
    elif rec.nameID == 6:
        rec.string = ps
    elif rec.nameID == 3:
        rec.string = f"2.003;ADBO;{ps};instance"
static["OS/2"].usWeightClass = wght
cff = static["CFF "].cff
cff.fontNames = [ps]
static.save(out)
print(out, wght, f"{time.time()-t:.0f}s")
