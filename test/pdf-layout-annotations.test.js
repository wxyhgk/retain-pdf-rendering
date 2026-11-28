"use strict";

// The PDF output records on the layout what a browser needs to draw the same
// page: each cluster's face (font), each formula's SVG file (svg) and the
// faces used (layout.fonts, main face first).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { layoutPdf } = require("../src/output/pdf/overlay-pdf");
const { findFallbacks, BUNDLED_FONT_DIRS } = require("../src/output/pdf/fonts");
const { MathStore } = require("../src/output/math-store");
const { formatLayout, validateLayout } = require("../src/output/pdf/layout");

const fallbackDir = BUNDLED_FONT_DIRS[1];

function faces() {
  const fallbacks = findFallbacks([]);
  const regular = fallbacks.find(face => face.font.postscriptName === "LibertinusSerif-Regular");
  const bold = fallbacks.find(face => face.font.postscriptName === "LibertinusSerif-Bold");
  return {
    regular: regular.font, bold: bold.font,
    files: { regular: regular.file, bold: bold.file },
    fallbacks
  };
}

function layout() {
  return {
    schema: "rpr_layout_v1",
    pages: [{
      index: 3, width: 300, height: 200,
      covers: [{ block: "p004-b0001", rect: [10, 10, 290, 60], fill: [1, 1, 1] }],
      blocks: [{
        id: "p004-b0001", fontSize: 10, weight: "regular", color: [0, 0, 0],
        lines: [{
          text: "Ab 1. $x^2$ ⨁", x: 12, baseline: 30, width: 200, justified: false,
          items: [
            { x: 12, t: "A" }, { x: 19, t: "b" }, { x: 26, t: "1.", mode: "dflt" },
            { x: 40, tex: "x^2", display: false, w: 1.1, h: 0.8, d: 0.05 },
            { x: 60, t: "⨁" }
          ]
        }]
      }]
    }]
  };
}

test("the PDF output records each cluster's face, each formula's SVG and the faces used", { skip: !fs.existsSync(fallbackDir) }, () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "rpr-layout-annotations-"));
  const maths = new MathStore(outDir, { pad: false });
  const drawn = layout();
  const written = layoutPdf(drawn, maths, { fonts: faces() });
  assert.ok(written.pdf.length > 0);

  const items = drawn.pages[0].blocks[0].lines[0].items;
  assert.equal(items[0].font, "LibertinusSerif-Regular");
  assert.equal(items[1].font, "LibertinusSerif-Regular");
  assert.equal(items[2].font, "LibertinusSerif-Regular", "a dflt run names its face too");
  // ⨁ is not in Libertinus Serif: the face shaping fell back to is named, not guessed
  assert.equal(items[4].font, "NewCMMath-Regular");
  assert.ok(drawn.fonts.some(face => face.key === items[4].font));

  assert.match(items[3].svg, /^math\/[0-9a-f]{16}\.svg$/);
  const svg = fs.readFileSync(path.join(outDir, items[3].svg), "utf8");
  assert.match(svg, /^<svg/);
  assert.equal(items[3].font, undefined);

  assert.equal(drawn.fonts[0].key, "LibertinusSerif-Regular", "the main face comes first");
  assert.deepEqual(Object.keys(drawn.fonts[0]).sort(), ["family", "file", "key", "mono", "postscript", "weight"]);
  assert.equal(drawn.fonts[0].file, "LibertinusSerif-Regular.otf", "only the file's base name");
  assert.equal(drawn.fonts[0].weight, 400);
  // Every key a cluster uses is listed exactly once
  const used = new Set(items.filter(item => item.font).map(item => item.font));
  assert.deepEqual(new Set(drawn.fonts.map(face => face.key)), used);

  // The annotated file still reads back and redraws (bin/rpr-layout-pdf.js)
  const again = JSON.parse(formatLayout(drawn));
  validateLayout(again);
  assert.ok(layoutPdf(again, maths, { fonts: faces() }).pdf.length > 0);
});

test("without written formula files a formula gets no svg", { skip: !fs.existsSync(fallbackDir) }, () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "rpr-layout-annotations-"));
  const drawn = layout();
  layoutPdf(drawn, new MathStore(outDir, { files: false }), { fonts: faces() });
  assert.equal(drawn.pages[0].blocks[0].lines[0].items[3].svg, undefined);
});
