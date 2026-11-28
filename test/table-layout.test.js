"use strict";

// table/layout: a translated table set into the original table's box the way an
// HTML <table> lays out (auto column widths, rowspan / colspan, wrapping), with
// the body text's measurer; bin/rpr-table.js draws it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const Text = require("../src/text/measurer");
const { layoutTable } = require("../src/table/layout");

const ROOT = path.resolve(__dirname, "..");
const table = name => JSON.parse(fs.readFileSync(path.join(ROOT, "data", "fonts", name), "utf8"));
const measurers = {
  regular: Text.createMeasurer({ metrics: table("source-han-serif-sc-regular.json") }),
  bold: Text.createMeasurer({ metrics: table("source-han-serif-sc-bold.json") })
};

function grid(rows, extra = {}) {
  const cells = [];
  rows.forEach((row, r) => row.forEach((text, c) => { if (text !== null) cells.push({ row: r, col: c, text }); }));
  return { id: "t", rect: [50, 100, 450, 300], fontSize: 10, padding: { x: 3, y: 2 }, nRows: rows.length, nCols: rows[0].length, cells, ...extra };
}

function lineOf(laid, cellId) {
  const block = laid.blocks.find(candidate => candidate.id === `t:${cellId}`);
  assert.ok(block, `no block for ${cellId}`);
  return block.lines;
}

test("cells sit in their columns and rows, a rowspan cell spans its rows", () => {
  const t = grid([["Sample", "充电", "放电"], ["原始", "319.6", "268.4"], ["湿法", "311.2", "262.0"]]);
  t.cells[0].rowspan = 2; // "Sample" spans rows 0-1; row 1 has no cell in column 0
  t.cells = t.cells.filter(cell => !(cell.row === 1 && cell.col === 0));
  const laid = layoutTable(t, { measurers });
  assert.equal(laid.fits, true);
  assert.equal(laid.fontSize, 10);
  const [charge] = lineOf(laid, "r0c1");
  const [first] = lineOf(laid, "r1c1");
  const [second] = lineOf(laid, "r2c1");
  assert.ok(first.baseline > charge.baseline && second.baseline > first.baseline);
  // Same column: the same left edge; the rowspan cell did not push row 1 right.
  assert.ok(Math.abs(first.x - charge.x) < 0.01);
  assert.ok(lineOf(laid, "r2c0")[0].x < first.x);
  assert.ok(Math.abs(laid.width - 400) < 0.01, "the table takes the box's width");
});

test("a colspan cell is centred over the columns it spans", () => {
  const t = grid([["第 1 次循环", null], ["充电", "放电"]]);
  Object.assign(t.cells[0], { colspan: 2, align: "center" });
  const laid = layoutTable(t, { measurers });
  const [head] = lineOf(laid, "r0c0");
  const middle = head.x + head.width / 2;
  assert.ok(Math.abs(middle - (50 + laid.width / 2)) < 0.5, `${middle}`);
});

test("long text wraps inside its column, and the size shrinks only when the box is too short", () => {
  const prose = "将颗粒浸泡在前驱体溶液中，干燥并在 450 °C 下退火，形成非晶层。".repeat(3);
  const roomy = layoutTable(grid([["方法", "原理"], ["湿法", prose]]), { measurers });
  assert.equal(roomy.fontSize, 10);
  assert.ok(lineOf(roomy, "r1c1").length > 1, "wrapped");
  const tight = layoutTable(grid([["方法", "原理"], ["湿法", prose]], { rect: [50, 100, 450, 135], minFontSize: 6 }), { measurers });
  assert.ok(tight.fontSize < 10 && tight.height <= 36, `${tight.fontSize} ${tight.height}`);
  const hopeless = layoutTable(grid([["方法", "原理"], ["湿法", prose.repeat(5)]], { rect: [50, 100, 450, 120] }), { measurers });
  assert.equal(hopeless.fits, false);
  assert.equal(hopeless.fontSize, 7);
});

test("room left in the box goes to the leading first, then the padding, never the size", () => {
  const prose = "将颗粒浸泡在前驱体溶液中，干燥并在 450 °C 下退火，形成非晶层。";
  const rows = [["方法", "原理"], ["湿法", prose], ["干法", prose]];
  const tight = layoutTable(grid(rows, { rect: [50, 100, 250, 400] }), { measurers });
  const filled = layoutTable(grid(rows, { rect: [50, 100, 250, 400], fill: { lineHeightMax: 1.6, paddingYMax: 6 } }), { measurers });
  assert.equal(filled.fontSize, tight.fontSize);
  assert.ok(filled.height > tight.height && filled.height <= 301, `${tight.height} -> ${filled.height}`);
  assert.ok(filled.lineHeight > 1.2 && filled.lineHeight <= 1.6);
  // the leading reached its cap before the padding grew
  if (filled.paddingY > 2) assert.ok(Math.abs(filled.lineHeight - 1.6) < 0.01);
  // a box with no room left: nothing changes
  const full = layoutTable(grid(rows, { rect: [50, 100, 250, 100 + tight.height], fill: { lineHeightMax: 1.6, paddingYMax: 6 } }), { measurers });
  assert.ok(Math.abs(full.height - tight.height) < 1.01 && full.fontSize === tight.fontSize);
});

test("booktabs draws three rules, grid draws every cell edge once", () => {
  const rows = [["a", "b"], ["1", "2"], ["3", "4"]];
  const booktabs = layoutTable(grid(rows, { rules: { kind: "booktabs" } }), { measurers });
  assert.equal(booktabs.covers.length, 3);
  const [top, mid, bottom] = booktabs.covers.map(cover => (cover.rect[1] + cover.rect[3]) / 2);
  assert.ok(Math.abs(top - 100) < 0.01 && mid > top && bottom > mid && Math.abs(bottom - (100 + booktabs.height)) < 0.01);
  const ruled = layoutTable(grid(rows, { rules: { kind: "grid" } }), { measurers });
  // 3 x 2 cells: 4 horizontal edges x 2 columns + 3 vertical edges x 3 rows
  assert.equal(ruled.covers.length, 4 * 2 + 3 * 3);
});

test("bold cells use the bold measurer; formulas become formula items", () => {
  const t = grid([["容量 (mAh g$^{-1}$)", "b"]]);
  t.cells[0].bold = true;
  const contentFor = text => Text.contentFromText(text, { renderMathBox: () => ({ widthEm: 0.8, heightEm: 0.7, depthEm: 0.1 }) });
  const laid = layoutTable(t, { measurers, contentFor });
  const block = laid.blocks.find(candidate => candidate.id === "t:r0c0");
  assert.equal(block.weight, "bold");
  assert.ok(block.lines[0].items.some(item => item.tex === "^{-1}"));
});

// The PDF output needs Source Han Serif files (not in this repo): RPR_FONT_PATH,
// or retain-pdf's resources/fonts next to this checkout.
const FONT_PATH = [process.env.RPR_FONT_PATH, path.join(os.homedir(), "Code", "retain-pdf", "resources", "fonts")]
  .find(dir => dir && fs.existsSync(path.join(dir, "SourceHanSerifSC-Regular.otf")));

test("rpr-table.js writes the overlay, layout and report", { skip: FONT_PATH ? false : "no Source Han Serif font files" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rpr-table-"));
  const input = { schema: "rpr_table_input_v1", pages: [{ index: 3, width: 595, height: 842, tables: [grid([["方法", "原理"], ["湿法", "退火 $x^{2}$"]])] }] };
  fs.writeFileSync(path.join(dir, "in.json"), JSON.stringify(input));
  execFileSync(process.execPath, [path.join(ROOT, "bin", "rpr-table.js"), "--input", path.join(dir, "in.json"), "--out-dir", path.join(dir, "out"), "--font-path", FONT_PATH]);
  const report = JSON.parse(fs.readFileSync(path.join(dir, "out", "report.json"), "utf8"));
  assert.equal(report.schema, "rpr_table_report_v1");
  assert.deepEqual(report.tables.map(entry => [entry.page, entry.id, entry.fits]), [[3, "t", true]]);
  assert.ok(fs.statSync(path.join(dir, "out", "overlay.pdf")).size > 0);
  const layout = JSON.parse(fs.readFileSync(path.join(dir, "out", "layout.json"), "utf8"));
  assert.equal(layout.schema, "rpr_layout_v1");
  assert.equal(layout.pages[0].blocks.length, 4);
  // Annotated for a browser like the body text's layout: faces, fonts used, formula SVGs
  const items = layout.pages[0].blocks.flatMap(block => block.lines.flatMap(line => line.items));
  assert.ok(items.filter(item => item.t).every(item => layout.fonts.some(face => face.key === item.font)));
  const formula = items.find(item => item.tex !== undefined);
  assert.match(formula.svg, /^math\/[0-9a-f]{16}\.svg$/);
  assert.match(fs.readFileSync(path.join(dir, "out", formula.svg), "utf8"), /^<svg/);
});
