"use strict";

// retain/continuation-balance.js: one paragraph the source set across several
// boxes, cut back into the boxes at line ends -- never inside a formula.

const test = require("node:test");
const assert = require("node:assert/strict");
const Text = require("../src/text/measurer");
const { defaultFontTable } = require("../src/index.js");
const { balanceGroup } = require("../src/retain/continuation-balance");

const measurer = Text.createMeasurer({ metrics: defaultFontTable() });
const contentFor = text => Text.contentFromText(text, { renderMathBox: () => ({ widthEm: 3, heightEm: 0.9, depthEm: 0.2 }) })
  .map(run => (run.type === "math" ? { ...run, display: false } : run));
const sentence = "本研究采用合成数据分析冲击波在水中的传播，并比较测量结果与数值模拟之间的差异。";
const box = capacity => ({ width: 200, fontSize: 10, capacity, indent: 0 });

test("flow (default): box after box up to its capacity, the rest flows on", () => {
  const text = sentence.repeat(4);
  const out = balanceGroup(text, [box(3), box(10)], { measurer, contentFor });
  assert.equal(out.lines[0], 3, "the first box takes its three lines");
  assert.ok(out.lines[1] > 0);
  assert.equal(out.texts.join(""), text.replace(/\s+/g, ""), "nothing lost or doubled");
});

test("flow: a translation shorter than the first box leaves the next one empty", () => {
  const out = balanceGroup(sentence, [box(8), box(4)], { measurer, contentFor });
  assert.equal(out.texts[1], "");
  assert.equal(out.lines[1], 0);
});

test("a formula is never cut", () => {
  // formulas everywhere: whatever the cut, both sides must keep whole $...$
  const text = Array.from({ length: 12 }, (_, i) => `第${i}项满足$x_{${i}} + y^{2} = z_{${i}}$，`).join("") + "结束。";
  for (const mode of ["flow", "balance"]) {
    const out = balanceGroup(text, [box(2), box(3), box(20)], { measurer, contentFor, params: { mode, step: 0.05, maxFill: 2 } });
    for (const piece of out.texts) {
      const dollars = (piece.match(/\$/g) || []).length;
      assert.equal(dollars % 2, 0, `${mode}: a piece with a cut formula: ${piece}`);
    }
    assert.equal(out.texts.join("").replace(/\s+/g, ""), text.replace(/\s+/g, ""));
  }
});

test("balance: every box about equally full, none emptied", () => {
  const text = sentence.repeat(3);
  const out = balanceGroup(text, [box(10), box(10)], { measurer, contentFor, params: { mode: "balance", step: 0.02, maxFill: 2 } });
  assert.ok(out.texts.every(piece => piece.length > 0));
  assert.ok(Math.abs(out.fills[0] - out.fills[1]) <= 0.15, JSON.stringify(out.fills));
});

test("display formulas and unbalanced dollars keep the host's cut", () => {
  assert.equal(balanceGroup(`${sentence}$$E=mc^2$$${sentence}`, [box(3), box(3)], { measurer, contentFor }), null);
  assert.equal(balanceGroup(`${sentence}$x${sentence}`, [box(3), box(3)], { measurer, contentFor }), null);
  assert.equal(balanceGroup(sentence, [box(3)], { measurer, contentFor }), null);
});

test("a literal dollar stays literal, and a formula that cannot render stays one piece", () => {
  const failing = text => Text.contentFromText(text, { renderMathBox: () => null, failedMath: "box" })
    .map(run => (run.type === "math" ? { ...run, display: false } : run));
  const text = ("价格是 \\$5，" + sentence + "其中$\\badmacro{x}$成立。").repeat(3);
  const out = balanceGroup(text, [box(2), box(20)], { measurer, contentFor: failing });
  const joined = out.texts.join("");
  assert.equal((joined.match(/\\\$/g) || []).length, 3, joined);
  assert.equal((joined.match(/\$\\badmacro\{x\}\$/g) || []).length, 3);
});

test("flow: when the rest overflows the last box, the boxes share the excess", () => {
  const text = sentence.repeat(6);
  const out = balanceGroup(text, [box(4), box(2)], { measurer, contentFor });
  assert.equal(out.mode, "balance");
  assert.ok(out.fills[0] > 1 && out.fills[1] > 1, JSON.stringify(out.fills));
});
