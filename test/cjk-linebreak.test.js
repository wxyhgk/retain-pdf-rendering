"use strict";

// Chinese rules beyond Typst (text/linebreak.js, rules "cjk", the default):
// keep ranges, units, bonds and locants together, never start a line with
// ·, and avoid a paragraph's last line of one or two characters.

const test = require("node:test");
const assert = require("node:assert/strict");
const Linebreak = require("../src/text/linebreak");
const Text = require("../src/text/measurer");
const { defaultFontTable } = require("../src/index.js");

const breaksIn = (text, rules) => new Set(Linebreak.breakOpportunities(text, false, rules).filter(bk => !bk.mandatory).map(bk => bk.position));

test("ranges, units, bonds, locants and the interpunct are kept together", () => {
  const cases = [
    ["为10–20之间", "10–".length + 2, "after the range dash"],
    ["单位kJ/mol的", "单位kJ/".length, "after the unit slash"],
    ["着C—H键", "着C".length, "before the bond dash"],
    ["着C—H键", "着C—".length, "after the bond dash"],
    ["1,3-丁二烯", "1,3-".length, "after a locant's hyphen"],
    ["牛顿·玻恩", "牛顿".length, "before the interpunct"],
    ["见图3.23所示", "见图".length, "between a reference word and its number"],
    ["由式(1.22)可得", "由式".length, "between 式 and its number"],
    ["第3章讨论", "第3".length, "between a number and its counter"]
  ];
  for (const [text, position, what] of cases) {
    assert.ok(!breaksIn(text, "cjk").has(position), `no break ${what}: ${text}`);
  }
  // Typst's own rules break at least some of these.
  assert.ok(cases.some(([text, position]) => breaksIn(text, "typst").has(position)));
  // Ordinary Chinese still breaks between characters, and before a Han
  // character after a dash between Han characters.
  assert.ok(breaksIn("中文断行", "cjk").has(2));
  assert.ok(breaksIn("前者—后者", "cjk").size > 0);
});

test("a justified paragraph does not end on a one- or two-character line", () => {
  const measurer = Text.createMeasurer({ metrics: defaultFontTable() });
  const text = "本研究采用合成数据分析冲击波在水中的传播并比较测量结果与数值模拟之间的差异值。";
  const size = 10;
  const content = [{ type: "text", text }];
  // A width that leaves "值。" alone on the last line under Typst's rules.
  const width = (text.length - 2) * size;
  const lastLine = rules => {
    const prepared = measurer.prepare(content, { rules });
    const { lines } = measurer.layout(prepared, { fontSize: size, width, align: "justify", linebreaks: "optimized" });
    return { count: lines.length, last: prepared.text.slice(lines[lines.length - 1].start, lines[lines.length - 1].end) };
  };
  const typst = lastLine("typst");
  const cjk = lastLine("cjk");
  assert.equal(typst.last, "值。");
  assert.equal(cjk.count, typst.count, "no extra line");
  assert.ok([...cjk.last].length >= 3, `last line: ${cjk.last}`);
});

test("greedy breaking (the fit model's) repairs a runt too, keeping the line count", () => {
  const measurer = Text.createMeasurer({ metrics: defaultFontTable() });
  const text = "本研究采用合成数据分析冲击波在水中的传播并比较测量结果与数值模拟之间的差异值。";
  const size = 10;
  const width = (text.length - 2) * size;
  const laid = rules => {
    const prepared = measurer.prepare([{ type: "text", text }], { rules });
    const { lines } = measurer.layout(prepared, { fontSize: size, width, align: "justify" });
    return { count: lines.length, last: prepared.text.slice(lines[lines.length - 1].start, lines[lines.length - 1].end) };
  };
  assert.equal(laid("typst").last, "值。");
  const cjk = laid("cjk");
  assert.equal(cjk.count, laid("typst").count);
  assert.ok([...cjk.last].length >= 3, cjk.last);
});
