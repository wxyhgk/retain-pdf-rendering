"use strict";

// fit-model/widen-policy.js: a one-line item whose translation is longer than
// its box moves its right edge out just enough, within its column.

const test = require("node:test");
const assert = require("node:assert/strict");
const FitModel = require("../src/fit-model.js");
const Text = require("../src/text/measurer");
const { defaultFontTable } = require("../src/index.js");
const W = require("../src/fit-model/widen-policy");

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

test("just enough, within the column, clear of what is beside it", () => {
  const item = box(50, 100, 90, 112);           // a short line: 40 pt
  const above = box(50, 60, 350, 96);
  const below = box(50, 116, 340, 150);
  const neighbours = [above, below];
  // needs 60 pt: widened to 50 + 60 x 1.02
  assert.equal(W.widenedRight({ box: item, need: 60, neighbours, others: neighbours }), 111.2);
  // needs 400 pt: stops at the column's right edge
  assert.equal(W.widenedRight({ box: item, need: 400, neighbours, others: neighbours }), 350);
  // a formula beside it at x = 200: stops 2 pt before it
  const formula = box(200, 98, 260, 114);
  assert.equal(W.widenedRight({ box: item, need: 400, neighbours, others: neighbours.concat(formula) }), 198);
  // fits already, or no neighbour to tell the column: unchanged
  assert.equal(W.widenedRight({ box: item, need: 30, neighbours, others: neighbours }), null);
  assert.equal(W.widenedRight({ box: item, need: 60, neighbours: [], others: [] }), null);
  // the page edge
  assert.equal(W.widenedRight({ box: item, need: 1000, neighbours: [box(50, 60, 700, 96)], others: [], pageWidth: 600 }), 596);
});

test("a neighbour in another column does not set the edge", () => {
  const item = box(50, 100, 90, 112);
  const otherColumn = box(320, 60, 560, 200);
  assert.equal(W.widenedRight({ box: item, need: 60, neighbours: [otherColumn], others: [otherColumn] }), null);
});

test("parameters: overrides and bad values", () => {
  assert.equal(W.resolve({ slack: 0.1 }).slack, 0.1);
  assert.throws(() => W.resolve({ nope: 1 }), /unknown parameter/);
});

// The case that asked for it: paragraph 1, a one-line "and"-like line whose
// translation is longer, paragraph 3. Without widening the line wraps and
// runs into paragraph 3 (or shrinks); with it, it stays one line at its size.
function threeParagraphs() {
  const body = "本研究采用合成数据分析冲击波在水中的传播并比较测量结果与数值模拟之间的差异。";
  const stream = (id, top, bottom, right, translatedText, lines) => ({
    pageIndex: 0, bbox: [50, top, right, bottom], fontSize: 10, lineHeight: 1.25, paragraphGap: 0.16,
    styleKind: "body_text", debugRole: "body_candidate", columnKey: "",
    items: [{ id, text: "x".repeat(lines * 60), translatedText, originalLineCount: lines }]
  });
  const streams = [
    stream("p1", 100, 140, 350, body.repeat(2), 3),
    stream("p2", 145, 158, 110, "因此在后续讨论中", 1),
    stream("p3", 163, 203, 350, body.repeat(2), 3)
  ];
  return {
    pages: [{
      index: 0, width: 600, height: 800,
      blocks: streams.map(entry => ({ id: entry.items[0].id, translatable: true, translatedText: entry.items[0].translatedText })),
      restoration: {
        streams,
        absoluteBlocks: []
      }
    }]
  };
}

function fit(model, fitOptions = {}) {
  const measurer = Text.createMeasurer({ metrics: defaultFontTable() });
  const fitter = FitModel.createModelFitter({ measurer, lineModel: "measurer", typography: "retain" });
  return fitter.fitDocument(model, { mode: "translation", ...fitOptions });
}

test("a one-line item between two paragraphs stays on one line instead of wrapping", () => {
  let widened = [];
  const fitted = fit(threeParagraphs(), { onWiden: list => { widened = list; } });
  const p2 = fitted.pages[0].nodes.find(node => node.id === "p2");
  assert.equal(p2.lines.length, 1, "one line");
  assert.equal(widened.length, 1);
  assert.equal(widened[0].id, "p2");
  assert.ok(widened[0].to > 110 && widened[0].to <= 350, `${widened[0].to}`);
  const legacy = fit(threeParagraphs(), { retainWiden: false }).pages[0].nodes.find(node => node.id === "p2");
  assert.ok(legacy.lines.length > 1 || legacy.fontSize < p2.fontSize, "without it the line wraps or shrinks");
});

test("a one-line heading (no originalLines on title blocks) is widened too", () => {
  const model = threeParagraphs();
  const page = model.pages[0];
  page.restoration.streams.splice(1, 1);
  page.blocks.splice(1, 1, { id: "h", translatable: true, translatedText: "第二节 冲击波的传播与测量" });
  page.restoration.absoluteBlocks.push({ id: "h", type: "title", kind: "text", bbox: [50, 144, 120, 158], fontSize: 11, translatedText: "第二节 冲击波的传播与测量", text: "2 Shock waves" });
  let widened = [];
  fit(model, { onWiden: list => { widened = list; } });
  assert.ok(widened.some(entry => entry.id === "h"), JSON.stringify(widened));
});
