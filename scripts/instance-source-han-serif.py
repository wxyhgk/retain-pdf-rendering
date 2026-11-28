#!/usr/bin/env python3
"""Source Han Serif SC variable font -> a static instance at one weight, for --pdf-font-weight.

    python3 scripts/instance-source-han-serif.py SourceHanSerifSC-VF.otf 360 RetainPDFSerifSC-W360.otf
    python3 scripts/instance-source-han-serif.py --rename-only SourceHanSerifSC-W360.otf 360 RetainPDFSerifSC-W360.otf

Input: the official variable font (adobe-fonts/source-han-serif, release branch,
Variable/OTF/SourceHanSerifSC-VF.otf, SIL OFL 1.1; wght 250-900). Needs fontTools.
Output: a static CID-keyed CFF font (the PDF output embeds it as CIDFontType0C,
like the static Regular), OS/2 usWeightClass = the weight. Takes about 5 minutes
and a few GB of memory.

Names: an instance is a Modified Version under the OFL, and Source Han Serif's
license reserves the font name "Source", so the instance is renamed: family
"RetainPDF Serif SC", PostScript name RetainPDFSerifSC-W<N>, file
RetainPDFSerifSC-W<N>.otf (the copyright and license notices are kept as they
are). The PDF output finds it as the light face of Source Han Serif SC
(output/pdf/fonts.js, LIGHT_FAMILIES). `--rename-only` renames an instance made
with the old names. Then build its advance table:

    node scripts/build-advance-table.js RetainPDFSerifSC-W360.otf data/fonts/source-han-serif-sc-w360.json

and copy `fallback` from source-han-serif-sc-regular.json into it (the fallback
faces do not change with the weight). The instance at 400 has Regular's advances
and outlines but not its GPOS kerning, so 400 keeps the static Regular.
"""

import sys, time
from fontTools.ttLib import TTFont

FAMILY = "RetainPDF Serif SC"  # not "Source ..." (OFL Reserved Font Name)


def rename(font, wght):
    ps = f"RetainPDFSerifSC-W{wght}"
    for rec in font["name"].names:
        if rec.nameID in (1, 16):
            rec.string = FAMILY
        elif rec.nameID in (2, 17):
            rec.string = f"W{wght}"
        elif rec.nameID == 4:
            rec.string = f"{FAMILY} W{wght}"
        elif rec.nameID == 6:
            rec.string = ps
        elif rec.nameID == 3:
            rec.string = f"2.003;RetainPDF;{ps}"
    font["OS/2"].usWeightClass = wght
    font["CFF "].cff.fontNames = [ps]
    left = [rec.nameID for rec in font["name"].names if rec.nameID not in (0, 7, 13, 14) and "Source" in rec.toUnicode()]
    if left:
        raise SystemExit(f"name records still saying Source: {left}")


def main():
    args = sys.argv[1:]
    rename_only = args[:1] == ["--rename-only"]
    if rename_only:
        args = args[1:]
    src, wght, out = args[0], int(args[1]), args[2]
    t = time.time()
    if rename_only:
        static = TTFont(src)
    else:
        from fontTools.cffLib.CFF2ToCFF import convertCFF2ToCFF
        from fontTools.varLib import instancer

        font = TTFont(src)
        # CFF2 -> CFF comes out CID-keyed (glyphs cid00001...): use those names from the start so every table agrees
        n = font["maxp"].numGlyphs
        font.setGlyphOrder([".notdef"] + [f"cid{i:05d}" for i in range(1, n)])
        static = instancer.instantiateVariableFont(font, {"wght": wght}, updateFontNames=False)
        convertCFF2ToCFF(static)
    rename(static, wght)
    static.save(out)
    print(out, wght, f"{time.time()-t:.0f}s")


if __name__ == "__main__":
    main()
