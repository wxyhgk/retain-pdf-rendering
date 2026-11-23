"use strict";

// A list item (its source starts with a list marker) hangs: lines after the
// first start under the text after the translation's marker, as the source sets
// them. A paragraph that is not a list item keeps its first-line indent.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { fitInput } = require("../src/retain/measured.js");
const { MathStore } = require("../src/output/math-store.js");
const { blockNumber } = require("../src/retain/job-model.js");

const BLOCK = "p015-b0020"; // a four-line body paragraph
const LONG = "很长的一段译文，用来把这一项排成好几行，看第二行从哪里开始，".repeat(3);

function fitted(source, translated) {
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/retain-yield/stacked-exercises.json"), "utf8"));
  const page = input.document.pages.find(candidate => candidate.blocks.some(block => block.block_id === BLOCK));
  const block = page.blocks.find(candidate => candidate.block_id === BLOCK);
  block.text = source;
  const item = input.translations.find(entry => entry.page_idx === page.page_index && entry.block_idx === blockNumber(BLOCK));
  item.source_text = source;
  item.translated_text = translated;
  const maths = new MathStore(fs.mkdtempSync(path.join(os.tmpdir(), "rpr-hang-")), { files: false });
  const out = fitInput(input, { maths });
  return out.fitted.pages.flatMap(each => each.nodes).find(node => node.id === BLOCK);
}

test("retain: a list item's later lines hang under the text after its marker", () => {
  const node = fitted("(a) A solid sphere has radius R and charge Q distributed uniformly through its volume.", `(a) ${LONG}`);
  assert.ok(node.lines.length >= 3, `lines ${node.lines.length}`);
  const [first, second, third] = node.lines;
  const hang = second.x - first.x;
  // "(a) " is about 1.5-2 em
  assert.ok(hang > 0.9 * node.fontSize && hang < 2.6 * node.fontSize, `hang ${hang} at ${node.fontSize}`);
  assert.ok(Math.abs(third.x - second.x) < 1e-6, "every later line hangs the same");
});

test("retain: a paragraph that is not a list item does not hang", () => {
  const node = fitted("A solid sphere has radius R and charge Q distributed uniformly through its volume.", LONG);
  const [, second, third] = node.lines;
  assert.ok(Math.abs(third.x - second.x) < 1e-6);
  assert.ok(second.x - node.lines[0].x <= 1e-6, "later lines start at the left edge");
});
