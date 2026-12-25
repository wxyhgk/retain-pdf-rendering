"use strict";

// cover-cut: a paragraph's cover leaves out the display formula whose box reaches into it.
// Before, the cover (the whole text box) hid the top of the formula.

const test = require("node:test");
const assert = require("node:assert/strict");
const { cutCover, cutCovers, SEAM_PT } = require("../src/retain/cover-cut.js");
const { coverRects } = require("../src/output/overlay.js");
const { buildLayout } = require("../src/output/pdf/layout.js");

const inside = (rects, x, y) => rects.some(r => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]);
const entersFormula = (rects, f) => rects.some(r => Math.min(r[2], f[2]) - Math.max(r[0], f[0]) > 1e-6 && Math.min(r[3], f[3]) - Math.max(r[1], f[1]) > 1e-6);
// Every point of the cover outside the formulas stays painted.
function assertPaintsRest(rects, cover, formulas) {
  for (let i = 0; i <= 80; i++) {
    for (let k = 0; k <= 80; k++) {
      const x = cover[0] + (cover[2] - cover[0]) * i / 80, y = cover[1] + (cover[3] - cover[1]) * k / 80;
      if (!formulas.some(f => x > f[0] && x < f[2] && y > f[1] && y < f[3])) assert.ok(inside(rects, x, y), `(${x}, ${y}) not painted`);
    }
  }
}

// The reported page: the paragraph ends at 330.9, the formula under it starts at 327.0.
const COVER = [119.565, 246.276, 562.122, 331.286];
const FORMULA = [292.537, 327.034, 390.35, 353.738];

test("a formula reaching into the bottom edge is left out, the text beside it stays covered", () => {
  const rects = cutCover(COVER, [FORMULA]);
  assert.equal(rects.length, 3);
  assert.ok(!entersFormula(rects, FORMULA));
  assertPaintsRest(rects, COVER, [FORMULA]);
  // The strips beside the formula overlap the piece above them: no hairline between them.
  const [above, ...beside] = rects;
  for (const rect of beside) assert.ok(Math.abs(above[3] - rect[1] - SEAM_PT) < 1e-9);
});

test("formulas at the top edge, inside the box and side by side", () => {
  for (const formulas of [
    [[200, 240, 300, 250]],
    [[200, 280, 300, 300]],
    [[150, 325, 250, 350], [300, 322, 400, 350]],
    [[150, 240, 250, 252], [300, 322, 400, 350]]
  ]) {
    const rects = cutCover(COVER, formulas);
    for (const formula of formulas) assert.ok(!entersFormula(rects, formula));
    assertPaintsRest(rects, COVER, formulas);
  }
});

test("a cover away from every formula, or inside a formula's box, is not cut", () => {
  assert.equal(cutCover(COVER, [[292, 331.286, 390, 353]]), null);
  assert.equal(cutCover(COVER, []), null);
  assert.equal(cutCover([300, 330, 320, 340], [FORMULA]), null);
});

test("only kept formulas cut, only on their own page", () => {
  const block = (id, type, bbox) => ({ block_id: id, type, bbox });
  const paint = { a: { cover: COVER, fill: [1, 1, 1] }, b: { cover: COVER, fill: [1, 1, 1] }, c: { cover: COVER, fill: [1, 1, 1] } };
  const cut = cutCovers([
    { blocks: [block("a", "text", COVER), block("f1", "formula", FORMULA)] },
    { blocks: [block("b", "text", COVER), block("f2", "image", FORMULA)] },
    { blocks: [block("c", "text", COVER)] }
  ], paint);
  assert.equal(cut, 1);
  assert.equal(paint.a.covers.length, 3);
  assert.equal(paint.b.covers, undefined);
  assert.equal(paint.c.covers, undefined);
});

test("the layout lists every piece under its block", () => {
  const covers = cutCover(COVER, [FORMULA]);
  const result = { pages: [{ index: 0, width: 595, height: 842, nodes: [{ id: "a", lines: [] }, { id: "b", lines: [] }, { id: "c", lines: [] }] }] };
  const paint = { a: { cover: COVER, covers, fill: [1, 1, 1] }, b: { cover: [10, 10, 20, 20], fill: [1, 1, 1] }, c: { cover: null, fill: [1, 1, 1] } };
  const { layout } = buildLayout(result, paint, { measurers: { regular: {} } });
  assert.deepEqual(layout.pages[0].covers.map(cover => cover.block), ["a", "a", "a", "b"]);
  assert.deepEqual(layout.pages[0].covers.slice(0, 3).map(cover => cover.rect), covers);
  assert.deepEqual(coverRects({ cover: [5, 5, 5, 9] }), []);
});
