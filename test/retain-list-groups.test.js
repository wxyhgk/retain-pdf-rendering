"use strict";

// retain/list-groups.js: OCR cuts a list into one box per item, and a box of
// smaller text (an example box) into one box per paragraph. Consecutive ones
// become one stream so they are sized together; paragraphs set in a size apart
// from the body's leave the body group (only with sizeRuns / sourceSizeClasses,
// off by default).

const test = require("node:test");
const assert = require("node:assert/strict");
const { groupLists, separateSourceSizes, MARKER } = require("../src/retain/list-groups.js");
const { detachBody } = require("../src/retain/job-model.js");

function stream(id, bbox, text, extra = {}) {
  return {
    pageIndex: 0, bbox, fontSize: 10, lineHeight: 1.25, paragraphGap: 0.16, styleKind: "body_text", debugRole: "body_candidate",
    columnKey: "", items: [{ id, text, translatedText: `译 ${id}`, originalLineCount: 2, indent: 0 }], ...extra
  };
}

function page(streams, absoluteBlocks = []) {
  return { index: 0, width: 600, height: 800, blocks: [], restoration: { streams, absoluteBlocks } };
}

function paintFor(ids) {
  return Object.fromEntries(ids.map((id, index) => [id, { cover: [100, 100 + index * 30, 400, 124 + index * 30], fill: [1, 1, 1], text: [0, 0, 0] }]));
}

const entries = ids => ids.map(id => ({ id, flow: false, bodyLike: true }));

test("list-groups: the marker pattern takes (a), 1., (iv), bullets and dashes, not prose", () => {
  for (const text of ["(a) A sphere", "a) first", "1. One", "(iv) four", "- dash", "• bullet", "(2) two"]) assert.ok(MARKER.test(text), text);
  for (const text of ["A sphere has", "2.3 Section", "e.g. this", "(Uninspired"]) assert.ok(!MARKER.test(text), text);
});

test("list-groups: consecutive list items become one stream over their union", () => {
  const ids = ["p001-b0001", "p001-b0002", "p001-b0003"];
  const p = page([
    stream(ids[0], [100, 100, 400, 124], "(a) A solid sphere"),
    stream(ids[1], [100, 130, 380, 154], "(b) A spherical shell"),
    stream(ids[2], [102, 160, 400, 184], "(c) Adjacent corners.")
  ]);
  const paint = paintFor(ids);
  const groups = groupLists(p, entries(ids), paint, { bodySourceSize: 10 });
  assert.deepEqual(groups, [{ id: ids[0], members: ids }]);
  assert.equal(p.restoration.streams.length, 1);
  const merged = p.restoration.streams[0];
  assert.deepEqual(merged.bbox, [100, 100, 400, 184]);
  assert.deepEqual(merged.items.map(item => item.id), ids);
  assert.equal(merged.groupKind, "list");
  assert.equal(merged.styleKind, "body_text");
  assert.ok(Math.abs(merged.paragraphGap - 0.6) < 1e-9, `gap ${merged.paragraphGap}`); // the source's 6 pt at 10 pt
  assert.deepEqual(paint[ids[0]].cover, [100, 100, 400, 184]);
  assert.equal(paint[ids[1]], undefined);
});

test("list-groups: an item set as a text block (too short for the body group) joins the list", () => {
  const p = page(
    [stream("p001-b0001", [100, 100, 400, 124], "(a) diagonally opposite corners of the cube;")],
    [{ id: "p001-b0002", type: "text", kind: "text", bbox: [100, 130, 250, 142], text: "(b) adjacent corners.", translatedText: "（b）相邻顶点。", fontSize: 10, lineCount: 1 }]
  );
  const groups = groupLists(p, entries(["p001-b0001", "p001-b0002"]), paintFor(["p001-b0001", "p001-b0002"]), { bodySourceSize: 10 });
  assert.equal(groups.length, 1);
  assert.equal(p.restoration.absoluteBlocks.length, 0);
  assert.equal(p.restoration.streams[0].items[1].translatedText, "（b）相邻顶点。");
});

test("list-groups: no group across a figure, a far gap, another column, a non-item or a continued paragraph", () => {
  const two = (second, extraBlocks = [], entryOverride = null) => {
    const p = page([stream("a", [100, 100, 400, 124], "(a) one"), second], extraBlocks);
    return groupLists(p, entryOverride || entries(["a", second.items[0].id]), paintFor(["a", second.items[0].id]), { bodySourceSize: 10 }).length;
  };
  assert.equal(two(stream("b", [100, 130, 400, 154], "(b) two")), 1, "control");
  assert.equal(two(stream("b", [100, 130, 400, 154], "(b) two"), [{ id: "fig", type: "image", kind: "image", sourceOnly: true, bbox: [300, 120, 420, 132] }]), 0, "figure between");
  assert.equal(two(stream("b", [100, 160, 400, 184], "(b) two")), 0, "gap of 3.6 em");
  assert.equal(two(stream("b", [130, 130, 400, 154], "(b) two")), 0, "left edge 30 pt off");
  assert.equal(two(stream("b", [100, 130, 400, 154], "The next paragraph")), 0, "not a list item");
  assert.equal(two(stream("b", [100, 130, 400, 154], "(b) two"), [], [{ id: "a", bodyLike: true, flow: false }, { id: "b", bodyLike: true, flow: true }]), 0, "continued across boxes");
});

test("list-groups: paragraphs of one size apart from the body's become one stream, then leave the body group", () => {
  const ids = ["p001-b0001", "p001-b0002", "p001-b0003"];
  const p = page([
    stream(ids[0], [100, 100, 400, 124], "Using gamma", { sourceTextSize: 9 }),
    stream(ids[1], [100, 124, 400, 160], "Now consider", { sourceTextSize: 9.02 }),
    stream(ids[2], [100, 160, 400, 260], "Let's be more explicit", { sourceTextSize: 8.98 }),
    stream("p001-b0004", [100, 280, 400, 380], "What if we have", { sourceTextSize: 10 })
  ]);
  const paint = paintFor([...ids, "p001-b0004"]);
  const groups = groupLists(p, entries([...ids, "p001-b0004"]), paint, { bodySourceSize: 10, sizeRuns: true });
  assert.deepEqual(groups.map(group => group.members), [ids]);
  assert.equal(p.restoration.streams[0].groupKind, "size");
  const model = { pages: [p] };
  const { detached } = separateSourceSizes(model, 10, id => detachBody(model, id));
  assert.deepEqual(detached, [ids[0]]);
  const block = p.restoration.absoluteBlocks.find(candidate => candidate.id === ids[0]);
  assert.ok(block && block.sizeClass, "set apart as a size class");
  assert.equal(block.sourceFontSize, 9);
  assert.deepEqual(block.items.map(item => item.id), ids);
  assert.equal(p.restoration.streams.length, 1, "the 10 pt paragraph stays in the body group");
});

test("list-groups: a list in a size apart from the body's groups as that size, not as a body list", () => {
  const p = page([
    stream("a", [100, 100, 400, 124], "(a) one", { sourceTextSize: 9 }),
    stream("b", [100, 130, 400, 154], "(b) two", { sourceTextSize: 9 })
  ]);
  groupLists(p, entries(["a", "b"]), paintFor(["a", "b"]), { bodySourceSize: 10, sizeRuns: true });
  assert.equal(p.restoration.streams[0].groupKind, "size");
});

// Off by default (2026-11-23): a section set smaller than the body came out half
// apart, half in the body group (continued paragraphs have to stay there).
test("list-groups: without sizeRuns, paragraphs and lists of a size apart from the body's stay as they are", () => {
  const p = page([
    stream("a", [100, 100, 400, 124], "(a) one", { sourceTextSize: 9 }),
    stream("b", [100, 130, 400, 154], "(b) two", { sourceTextSize: 9 }),
    stream("c", [100, 160, 400, 200], "Explicit solvent", { sourceTextSize: 9 })
  ]);
  assert.deepEqual(groupLists(p, entries(["a", "b", "c"]), paintFor(["a", "b", "c"]), { bodySourceSize: 10 }), []);
  assert.equal(p.restoration.streams.length, 3);
});
