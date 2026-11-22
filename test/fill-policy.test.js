"use strict";

// fit-model/fill-policy.js: how the room a shorter translation leaves is
// shared between the book size, the page leading and white (pure functions).

const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../src/fit-model/fill-policy");

test("parameters: defaults, overrides, and bad values are refused", () => {
  assert.deepEqual(P.resolve(), P.DEFAULTS);
  assert.equal(P.resolve({ c: 0.4 }).c, 0.4);
  assert.throws(() => P.resolve({ nope: 1 }), /unknown parameter/);
  assert.throws(() => P.resolve({ c: -1 }), /non-negative/);
  assert.throws(() => P.resolve({ fontMax: 0.9 }), /at least 1/);
});

test("S(x, m) follows small x and never passes the cap", () => {
  assert.ok(Math.abs(P.saturate(0.01, 1) - 0.01) < 1e-5);
  assert.ok(P.saturate(10, 0.2) <= 0.2 && P.saturate(10, 0.2) > 0.199);
  assert.equal(P.saturate(1, 0), 0);
  // monotonic: a larger request never gives less
  assert.ok(P.saturate(0.3, 0.2) > P.saturate(0.2, 0.2));
});

test("target fill follows the length ratio: shorter translations keep more white", () => {
  assert.equal(P.targetFill(1), 1);
  assert.equal(P.targetFill(1.3), 1); // longer than the source: fill
  assert.ok(Math.abs(P.targetFill(0.6) - 0.88) < 1e-9);
  assert.ok(Math.abs(P.targetFill(0.4) - 0.82) < 1e-9);
  assert.ok(Math.abs(P.targetFill(0.6, P.resolve({ c: 0.4 })) - 0.84) < 1e-9);
});

test("weighted median and the pull of a sparse page toward the book", () => {
  assert.equal(P.weightedMedian([0.9, 0.6, 0.5], [1, 10, 1]), 0.6);
  assert.ok(Math.abs(P.shrinkToward(0.9, 1, 0.6, 3) - 0.675) < 1e-9);
  assert.ok(Math.abs(P.shrinkToward(0.9, 30, 0.6, 3) - 0.9) < 0.03);
  assert.equal(P.shrinkToward(NaN, 0, 0.6, 3), 0.6);
});

test("the split: size takes a little, leading the rest, both under their caps", () => {
  const k = 0.88 / 0.72;                       // a computational chemistry textbook
  const scale = P.fontScale(k);
  assert.ok(scale > 1.03 && scale < 1.045, `${scale}`);
  const ratio = P.lineRatioFor(k, scale, 1.24);
  assert.ok(ratio > 1.33 && ratio < 1.42, `${ratio}`);
  // a huge inflation stays under both caps
  assert.ok(P.fontScale(5) < 1.06 && P.lineRatioFor(5, P.fontScale(5), 1.24) < 1.5);
  // no inflation, no change
  assert.equal(P.fontScale(1), 1);
  assert.equal(P.lineRatioFor(1, 1, 1.24), 1.24);
});

test("plan: book size from the book, page leading near the book's", () => {
  const paragraphs = [];
  for (let page = 0; page < 6; page++) {
    for (let i = 0; i < 5; i++) paragraphs.push({ page, rho: 0.6, weight: 100, fill: 0.72 });
  }
  // a page whose translation runs long and fills its boxes: tighter
  for (let i = 0; i < 5; i++) paragraphs.push({ page: 6, rho: 0.95, weight: 100, fill: 0.97 });
  const plan = P.plan(paragraphs, { baseRatio: 1.24 });
  assert.ok(Math.abs(plan.book.rho - 0.6) < 1e-9 && plan.book.fontScale > 1.03);
  const typical = plan.pages[0].lineRatio;
  const dense = plan.pages[6].lineRatio;
  assert.ok(typical > 1.3 && typical <= 1.5, `${typical}`);
  assert.ok(dense < typical && dense >= 1.24, `${dense} < ${typical}`);
  assert.ok(Math.abs(dense - plan.book.lineRatio) <= 0.1 + 1e-9, "a page stays within the book's +- 0.1");
  assert.equal(P.plan([], { baseRatio: 1.24 }), null);
});
