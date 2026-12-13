/*
 * Draws the cover:  node cover/make-cover.js
 *
 * 1600x2400 - the 2:3 shape every store wants, and large enough that the
 * thumbnail on a phone is still sharp. Written as code rather than exported
 * from a design tool so the title can be changed in one place and the file
 * rebuilt, and so the repository holds something reviewable instead of a
 * binary nobody can diff.
 *
 * Out: cover/cover.jpg
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { createCanvas } = require("@napi-rs/canvas");

const BOOK = require(path.join(__dirname, "..", "book.json"));

const W = 1600;
const H = 2400;

/* the same Xcode-dark values the editor and the book's own pages use */
const BG = "#1f1f24";
const TEXT = "#f2f2f4";
const MUTED = "#8e8e93";
const ACCENT = "#0a84ff";
const PINK = "#fc5fa3";
const SALMON = "#fc6a5d";
const KHAKI = "#d0bf69";
const TEAL = "#67b7a4";

const UI = '"Segoe UI", system-ui, sans-serif';
const MONO = '"Cascadia Mono", Consolas, monospace';

const canvas = createCanvas(W, H);
const ctx = canvas.getContext("2d");

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Wraps to a width and returns the lines, so the caller can centre the block. */
function wrap(text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* ---------------- background ---------------- */

ctx.fillStyle = BG;
ctx.fillRect(0, 0, W, H);

const glow = ctx.createRadialGradient(W * 0.5, H * 0.33, 0, W * 0.5, H * 0.33, H * 0.5);
glow.addColorStop(0, "rgba(10, 132, 255, 0.20)");
glow.addColorStop(1, "rgba(10, 132, 255, 0)");
ctx.fillStyle = glow;
ctx.fillRect(0, 0, W, H);

/* ---------------- the motif ---------------- */

/*
 * Three panes of the same code, stacked back to front: the same program in
 * three places, which is the book's one idea. The lines inside are coloured
 * with the editor's own token colours rather than greys, so the thumbnail
 * reads as source code at any size.
 */
const LINES = [
  [[0, 90, PINK], [100, 150, TEXT], [260, 60, KHAKI]],
  [[0, 70, PINK], [80, 200, TEAL], [290, 110, SALMON]],
  [[30, 180, TEXT], [220, 90, KHAKI]],
  [[0, 110, PINK], [120, 240, TEXT]],
  [[30, 150, TEAL], [190, 170, SALMON], [370, 50, TEXT]],
  [[0, 80, MUTED], [90, 260, MUTED]],
  [[30, 200, TEXT], [240, 120, KHAKI]],
  [[0, 100, PINK], [110, 130, TEAL], [250, 190, SALMON]],
  [[30, 160, TEXT], [200, 80, KHAKI], [290, 140, TEXT]],
  [[0, 60, PINK], [70, 230, TEXT]],
  [[30, 190, TEAL], [230, 100, SALMON]],
  [[0, 120, MUTED], [130, 210, MUTED]],
  [[30, 140, TEXT], [180, 170, KHAKI], [360, 70, TEAL]],
];

function pane(x, y, w, h, alpha, scale) {
  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  roundRect(x, y, w, h, 26);
  ctx.fillStyle = "#17171b";
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  roundRect(x, y, w, h, 26);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
  ctx.lineWidth = 2;
  ctx.stroke();

  /* a title bar, because every editor has one */
  ctx.save();
  roundRect(x, y, w, h, 26);
  ctx.clip();
  ctx.fillStyle = "#2a2a2e";
  ctx.fillRect(x, y, w, 46 * scale);
  ctx.restore();

  /* the code */
  ctx.save();
  roundRect(x, y, w, h, 26);
  ctx.clip();

  const top = y + 80 * scale;
  const step = 34 * scale;

  LINES.forEach((row, i) => {
    const lineY = top + i * step;
    if (lineY > y + h - 20 * scale) return;

    for (const [offset, width, colour] of row) {
      ctx.fillStyle = colour;
      ctx.globalAlpha = alpha * 0.92;
      roundRect(x + (36 + offset) * scale, lineY, width * scale, 11 * scale, 5 * scale);
      ctx.fill();
    }
  });

  ctx.restore();
  ctx.restore();
}

/* back to front: phone, desktop, browser */
pane(1055, 430, 320, 480, 0.5, 0.62);
pane(205, 360, 440, 560, 0.72, 0.78);
pane(455, 520, 700, 560, 1, 0.96);

/* ---------------- type ---------------- */

ctx.textAlign = "center";

/* title */
ctx.fillStyle = TEXT;
ctx.font = "700 150px " + UI;
const titleLines = wrap(BOOK.title, W - 260);
let y = 1420;
for (const line of titleLines) {
  ctx.fillText(line, W / 2, y);
  y += 168;
}

/* a rule, then the subtitle */
y += 24;
ctx.strokeStyle = ACCENT;
ctx.lineWidth = 7;
ctx.beginPath();
ctx.moveTo(W / 2 - 110, y);
ctx.lineTo(W / 2 + 110, y);
ctx.stroke();

y += 90;
ctx.fillStyle = MUTED;
ctx.font = "400 54px " + UI;
for (const line of wrap(BOOK.subtitle, W - 320)) {
  ctx.fillText(line, W / 2, y);
  y += 76;
}

/* the three platforms, spelled out, so the thumbnail says what it is */
y += 70;
ctx.font = "600 46px " + MONO;
ctx.fillStyle = ACCENT;
ctx.fillText("browser   \u00b7   desktop   \u00b7   android", W / 2, y);

/* imprint, anchored to the bottom edge rather than to the flow */
ctx.font = "600 40px " + UI;
ctx.fillStyle = MUTED;
ctx.letterSpacing = "7px";
ctx.fillText(BOOK.imprint.toUpperCase(), W / 2, H - 150);

/* ---------------- out ---------------- */

const out = path.join(__dirname, "cover.jpg");
fs.writeFileSync(out, canvas.toBuffer("image/jpeg", 92));

console.log("  " + W + "x" + H + "  " +
  (fs.statSync(out).size / 1024).toFixed(0) + " KB  ->  cover/cover.jpg");
