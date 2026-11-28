"use strict";

// pdfFontWeight: the PDF output can draw the regular text with a static
// instance of Source Han Serif SC's variable font (e.g. 360), measured with
// that instance's own advance table. It never falls back to the nearest face
// or to Regular's widths: the layout would not match the glyphs drawn.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { defaultFontTable } = require("../src/index");
const { findFamily } = require("../src/output/pdf/fonts");

const FONT_PATH = [process.env.RPR_FONT_PATH, path.join(os.homedir(), "Code", "retain-pdf", "resources", "fonts")]
  .find(dir => dir && fs.existsSync(path.join(dir, "SourceHanSerifSC-Regular.otf")));

test("the default weight is Regular's table; another weight needs its own table", () => {
  assert.equal(defaultFontTable(400), defaultFontTable("regular"));
  assert.equal(defaultFontTable(), defaultFontTable("regular"));
  assert.notEqual(defaultFontTable("bold"), defaultFontTable("regular"));
  assert.throws(() => defaultFontTable(123), /source-han-serif-sc-w123\.json/);
});

test("a weight with no face of exactly that weight is an error, not the nearest face", { skip: FONT_PATH ? false : "no Source Han Serif font files" }, () => {
  const found = findFamily([FONT_PATH], "Source Han Serif SC");
  assert.equal(found.regular.postscriptName, "SourceHanSerifSC-Regular");
  assert.equal(findFamily([FONT_PATH], "Source Han Serif SC", { regularWeight: 400 }).regular.postscriptName, "SourceHanSerifSC-Regular");
  assert.throws(() => findFamily([FONT_PATH], "Source Han Serif SC", { regularWeight: 360 }), /no face of weight 360/);
});
