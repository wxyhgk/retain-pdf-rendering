"use strict";

// rpr_fit: captions and footnotes with a source_font_size_pt (retain-pdf measures
// the source PDF's text layer) keep the book's own ratio to the body: source x
// (settled body / source body), the scale headings follow too, and every caption
// of the same source size comes out at the same size. Before, the engine sized
// captions from OCR glyph heights (9 pt captions seeded 8.4-10 pt) and unified
// them by shrinking only, so a book's captions came out at three sizes.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { fitInput } = require("../src/retain/measured.js");
const { MathStore } = require("../src/output/math-store.js");
const { blockNumber } = require("../src/retain/job-model.js");

// a one-line box 11 pt tall and a two-line box 26 pt tall: their OCR seeds differ
const CAPTIONS = { "p015-b0017": "图 1.1 两个电荷", "p015-b0004": "图 1.2 远处的点" };

function captionFit({ captionSource, bodySource }) {
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/retain-yield/stacked-exercises.json"), "utf8"));
  const page = input.document.pages.find(candidate => candidate.blocks.some(block => block.block_id in CAPTIONS));
  const captions = new Set();
  for (const block of page.blocks) {
    if (!(block.block_id in CAPTIONS)) continue;
    block.sub_type = "figure_caption";
    const item = input.translations.find(entry => entry.page_idx === page.page_index && entry.block_idx === blockNumber(block.block_id));
    item.translated_text = CAPTIONS[block.block_id];
    if (captionSource !== undefined) item.source_font_size_pt = captionSource;
    captions.add(item);
  }
  if (bodySource !== undefined) for (const entry of input.translations) if (!captions.has(entry)) entry.source_font_size_pt = bodySource;
  const maths = new MathStore(fs.mkdtempSync(path.join(os.tmpdir(), "rpr-caption-")), { files: false });
  const out = fitInput(input, { maths });
  const nodes = out.fitted.pages.flatMap(fitted => fitted.nodes);
  return { nodes: Object.keys(CAPTIONS).map(id => nodes.find(node => node.id === id)), follow: out.annotationFollow };
}

test("retain: captions follow their source size times the body's scale, all at one size", () => {
  const { nodes, follow } = captionFit({ captionSource: 9, bodySource: 10 });
  assert.ok(follow && follow.caption, "annotation_follow is reported");
  assert.equal(follow.caption.source, 9);
  const target = follow.caption.target;
  assert.ok(Math.abs(target - 9 * follow.caption.scale) < 0.01, JSON.stringify(follow.caption));
  assert.ok(follow.caption.scale > 1, "the body settled above its source size");
  for (const node of nodes) assert.equal(node.fontSize, target, `${node.id} ${node.fontSize}`);
});

test("retain: without source sizes captions keep the per-role unification", () => {
  for (const options of [{ captionSource: 9 }, { bodySource: 10 }, {}]) {
    const { follow } = captionFit(options);
    assert.ok(!follow || !follow.caption, JSON.stringify(options));
  }
});
